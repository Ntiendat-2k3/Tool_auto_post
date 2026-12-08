import {
  type CreatePost,
  MAX_CONTENT_LENGTH,
  type PageDto,
  type PlannedTarget,
  type PostDraft,
  renderSpintax,
  type ScheduleRule,
} from '@tap/shared'
import { describeError } from '../../lib/describe-error'
import { HttpError } from '../../lib/http-error'
import { planSchedule, ScheduleError } from '../scheduling/plan-schedule'
import type { SettingsService } from '../settings/settings.service'
import type { PostsRepository } from './posts.repository'

const PAST_GRACE_MS = 5 * 60_000

const bad = (message: string) => new HttpError(400, 'invalid_input', message)

export function createPostsService(deps: {
  posts: PostsRepository
  pages: { list(): Promise<PageDto[]> }
  rules: { getEffectiveRule(pageId: string): Promise<ScheduleRule | null> }
  settings: Pick<SettingsService, 'getSchedulingParams'>
  enqueue: (targetId: string, at: Date) => Promise<void>
  now?: () => Date
  rng?: () => number
}) {
  const { posts, pages, rules, settings, enqueue } = deps
  const now = deps.now ?? (() => new Date())
  const rng = deps.rng ?? Math.random

  async function requireActivePages(pageIds: string[]) {
    const all = new Map((await pages.list()).map((p) => [p.id, p]))
    for (const id of pageIds) {
      const p = all.get(id)
      if (!p) throw bad(`Không tìm thấy trang ${id}`)
      if (p.status !== 'active')
        throw bad(`Trang "${p.name}" không ở trạng thái hoạt động`)
    }
    return all
  }

  function checkLength(text: string, pageName?: string) {
    if (text.length > MAX_CONTENT_LENGTH) {
      throw bad(
        `Nội dung${pageName ? ` cho trang "${pageName}"` : ''} vượt quá ${MAX_CONTENT_LENGTH} ký tự`,
      )
    }
  }

  async function checkMedia(draft: PostDraft) {
    if (new Set(draft.mediaIds).size !== draft.mediaIds.length)
      throw bad('Media bị lặp')
    const found = new Map(
      (await posts.getMedia(draft.mediaIds)).map((m) => [m.id, m]),
    )
    if (draft.kind === 'text' || draft.kind === 'link') {
      if (draft.mediaIds.length > 0)
        throw bad('Bài văn bản/link không có media')
      return
    }
    const want = draft.kind === 'photos' ? 'image' : 'video'
    for (const id of draft.mediaIds) {
      const m = found.get(id)
      if (!m) throw bad(`Không tìm thấy media ${id}`)
      if (m.postId !== null) throw bad('Media đã được dùng cho bài khác')
      if (m.kind !== want) throw bad('Loại media không khớp loại bài')
    }
  }

  return {
    async preview(draft: PostDraft): Promise<PlannedTarget[]> {
      const all = await requireActivePages(draft.pageIds)
      const params = await settings.getSchedulingParams()
      // Chế độ 'slots' của web = theo quy tắc hiệu lực của từng trang.
      const rulesByPage: Record<string, ScheduleRule> = {}
      if (draft.schedule.mode === 'slots') {
        for (const id of draft.pageIds) {
          const rule = await rules.getEffectiveRule(id)
          if (rule) rulesByPage[id] = rule
        }
      }
      const busyByPage = await posts.busyByPage(draft.pageIds)
      // Mốc 'bài trước' = target queued/publishing muộn nhất của trang.
      const lastByPage: Record<string, Date | null> = {}
      for (const id of draft.pageIds) {
        const times = busyByPage[id] ?? []
        lastByPage[id] = times.length
          ? new Date(Math.max(...times.map((t) => t.getTime())))
          : null
      }
      let planned: ReturnType<typeof planSchedule>
      try {
        planned = planSchedule({
          mode: draft.schedule.mode === 'slots' ? 'rule' : draft.schedule.mode,
          pageIds: draft.pageIds,
          at:
            draft.schedule.mode === 'at'
              ? new Date(draft.schedule.at)
              : undefined,
          now: now(),
          spacing: {
            minMinutes: params.spacingMinMinutes,
            maxMinutes: params.spacingMaxMinutes,
          },
          slotsByPage: {},
          rulesByPage,
          lastByPage,
          busyByPage,
          rng,
        })
      } catch (e) {
        if (e instanceof ScheduleError) {
          if (e.code === 'no_rule') {
            const name = all.get(e.pageId ?? '')?.name ?? e.pageId
            throw bad(
              `Trang "${name}" chưa có quy tắc hẹn lịch (của trang, nhóm hoặc mặc định chung)`,
            )
          }
          if (e.code === 'no_slots') {
            const name = all.get(e.pageId ?? '')?.name ?? e.pageId
            throw bad(
              `Trang "${name}" chưa có khung giờ phù hợp trong 14 ngày tới`,
            )
          }
          throw bad(
            e.code === 'at_in_past'
              ? 'Giờ đăng đã ở quá khứ'
              : 'Thiếu giờ đăng',
          )
        }
        throw e
      }
      return planned.map((p) => {
        const renderedContent = renderSpintax(draft.content, rng)
        checkLength(renderedContent, all.get(p.pageId)?.name)
        const renderedComment = draft.firstComment
          ? renderSpintax(draft.firstComment, rng)
          : null
        if (renderedComment) checkLength(renderedComment)
        return {
          pageId: p.pageId,
          scheduledAt: p.scheduledAt.toISOString(),
          renderedContent,
          renderedComment,
        }
      })
    },

    async create(
      input: CreatePost,
    ): Promise<{ postId: string; targetIds: string[] }> {
      const all = await requireActivePages(input.pageIds)
      const wanted = new Set(input.pageIds)
      const seen = new Set<string>()
      for (const t of input.targets) {
        if (!wanted.has(t.pageId))
          throw bad(`Target không thuộc danh sách trang: ${t.pageId}`)
        if (seen.has(t.pageId))
          throw bad(`Trang ${t.pageId} bị lặp trong targets`)
        seen.add(t.pageId)
      }
      if (seen.size !== wanted.size)
        throw bad('Mỗi trang phải có đúng một target')
      await checkMedia(input)

      const current = now()
      const targets = input.targets.map((t) => {
        checkLength(t.renderedContent, all.get(t.pageId)?.name)
        if (t.renderedComment) checkLength(t.renderedComment)
        let at = new Date(t.scheduledAt)
        if (at.getTime() < current.getTime() - PAST_GRACE_MS)
          throw bad('Giờ đăng đã ở quá khứ')
        if (at.getTime() < current.getTime()) at = current
        return {
          pageId: t.pageId,
          scheduledAt: at,
          renderedContent: t.renderedContent,
          renderedComment: t.renderedComment,
        }
      })

      const result = await posts.createWithTargets({
        post: {
          kind: input.kind,
          content: input.content,
          linkUrl: input.linkUrl ?? null,
          firstComment: input.firstComment ?? null,
        },
        mediaIds: input.mediaIds,
        targets,
      })
      // Enqueue sau commit; lỗi enqueue không được làm create thất bại (client
      // sẽ tạo lại ⇒ đăng đôi). Sweep của worker enqueue lại target queued đến hạn.
      for (const t of result.targets) {
        try {
          await enqueue(t.id, t.scheduledAt)
        } catch (err) {
          console.error(
            `[posts] enqueue target ${t.id} lỗi, sweep sẽ xử lý:`,
            describeError(err),
          )
        }
      }
      return {
        postId: result.postId,
        targetIds: result.targets.map((t) => t.id),
      }
    },
  }
}

export type PostsService = ReturnType<typeof createPostsService>
