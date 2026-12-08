import {
  type CreatePost,
  MAX_CONTENT_LENGTH,
  type PageDto,
  type PlannedTarget,
  type PoolKind,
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
  /** peek: xem mục sẽ bốc (không tiêu thụ); pick: bốc và tiêu thụ. */
  pools: {
    peek(pageId: string, kind: PoolKind): Promise<string | null>
    pick(pageId: string, kind: PoolKind): Promise<string | null>
  }
  settings: Pick<SettingsService, 'getSchedulingParams'>
  enqueue: (targetId: string, at: Date) => Promise<void>
  now?: () => Date
  rng?: () => number
}) {
  const { posts, pages, rules, pools, settings, enqueue } = deps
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

  /** Bài text/link phải có nội dung/link sau khi đã điền từ kho. */
  function requireFilled(
    kind: PostDraft['kind'],
    content: string,
    link: string,
  ) {
    if (kind === 'text' && content.trim() === '')
      throw bad('Bài văn bản cần nội dung (hoặc gán kho caption cho trang)')
    if (kind === 'link' && link.trim() === '')
      throw bad('Bài link cần linkUrl (hoặc gán kho link cho trang)')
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
      // Preview chỉ xem (peek) mục kho sẽ bốc, không tăng used_round; create bốc lại và tiêu thụ.
      const fillContent = draft.content.trim() === ''
      const fillComment = !draft.firstComment
      let link = draft.linkUrl ?? ''
      if (draft.kind === 'link' && !link && draft.pageIds[0])
        link = (await pools.peek(draft.pageIds[0], 'link')) ?? ''
      const out: PlannedTarget[] = []
      for (const p of planned) {
        const content = fillContent
          ? ((await pools.peek(p.pageId, 'caption')) ?? '')
          : draft.content
        requireFilled(draft.kind, content, link)
        const renderedContent = renderSpintax(content, rng)
        checkLength(renderedContent, all.get(p.pageId)?.name)
        const comment = fillComment
          ? await pools.peek(p.pageId, 'comment')
          : draft.firstComment
        const renderedComment = comment ? renderSpintax(comment, rng) : null
        if (renderedComment) checkLength(renderedComment)
        out.push({
          pageId: p.pageId,
          scheduledAt: p.scheduledAt.toISOString(),
          renderedContent,
          renderedComment,
        })
      }
      return out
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
      // Ô trống thì bốc từ kho và tiêu thụ ngay; mục lưu có thể khác bản xem trước
      // (preview chỉ xem). Kho rỗng/không có ⇒ giữ nguyên giá trị client gửi.
      let linkUrl = input.linkUrl ?? ''
      if (input.kind === 'link' && !linkUrl && input.pageIds[0])
        linkUrl = (await pools.pick(input.pageIds[0], 'link')) ?? ''
      const fillContent = input.content.trim() === ''
      const fillComment = !input.firstComment
      const filled: typeof input.targets = []
      for (const t of input.targets) {
        const content =
          (fillContent && (await pools.pick(t.pageId, 'caption'))) ||
          t.renderedContent
        const comment =
          (fillComment && (await pools.pick(t.pageId, 'comment'))) ||
          t.renderedComment
        requireFilled(input.kind, content, linkUrl)
        filled.push({
          ...t,
          renderedContent: content,
          renderedComment: comment,
        })
      }
      const targets = filled.map((t) => {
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
          linkUrl: linkUrl || null,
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
