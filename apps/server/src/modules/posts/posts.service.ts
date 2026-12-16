import {
  type CommentDraftItem,
  type CreatePost,
  MAX_CONTENT_LENGTH,
  type PageDto,
  type PlannedTarget,
  type PoolKind,
  type PostDraft,
  type RenderedCommentItem,
  renderSpintax,
  type ScheduleRule,
} from '@tap/shared'
import { describeError } from '../../lib/describe-error'
import { HttpError } from '../../lib/http-error'
import {
  type CommentResolverPools,
  resolvePageComments,
} from '../pools/comment-resolver'
import {
  hasUnescapedLinkPlaceholder,
  type PeekedPoolItem,
} from '../pools/pools.service'
import { planSchedule, ScheduleError } from '../scheduling/plan-schedule'
import type { SettingsService } from '../settings/settings.service'
import type { PostsRepository } from './posts.repository'

const PAST_GRACE_MS = 5 * 60_000

const bad = (message: string) => new HttpError(400, 'invalid_input', message)

function toMediaUrl(mediaId: string | null | undefined): string | null {
  return mediaId ? `/api/media/${mediaId}/file` : null
}

function isCommentResolverPools(pools: unknown): pools is CommentResolverPools {
  const p = pools as Partial<CommentResolverPools> | null | undefined
  return (
    typeof p?.getEffectiveCommentConfig === 'function' &&
    typeof p?.getEffectivePool === 'function' &&
    typeof p?.getItemBySeq === 'function' &&
    typeof p?.pickManyFromPool === 'function' &&
    typeof p?.peekManyFromPool === 'function'
  )
}

function filterDraftComments(
  comments?: CommentDraftItem[],
): CommentDraftItem[] {
  return (comments ?? []).filter(
    (c) => c.text.trim() !== '' || Boolean(c.mediaId),
  )
}

export function createPostsService(deps: {
  posts: PostsRepository
  pages: { list(): Promise<PageDto[]> }
  rules: { getEffectiveRule(pageId: string): Promise<ScheduleRule | null> }
  /** peekMany: xem mục sẽ bốc cho các trang (không ghi DB); consume: tăng used_round. */
  pools: {
    peekMany(
      pageIds: string[],
      kind: PoolKind,
      opts?: { raw?: boolean },
    ): Promise<Record<string, PeekedPoolItem | null>>
    peekFromPools?(
      poolIdsByPage: Record<string, string>,
    ): Promise<Record<string, { id: string; text: string } | null>>
    consume(itemIds: string[]): Promise<void>
  } & Partial<CommentResolverPools>
  resolvePageComments?: typeof resolvePageComments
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

  async function checkMedia(draft: PostDraft, targets?: PlannedTarget[]) {
    if (new Set(draft.mediaIds).size !== draft.mediaIds.length)
      throw bad('Media bị lặp')
    if (
      (draft.kind === 'text' || draft.kind === 'link') &&
      draft.mediaIds.length > 0
    ) {
      throw bad('Bài văn bản/link không có media')
    }

    const commentMediaIds = [
      ...new Set([
        ...(draft.comments ?? [])
          .map((c) => c.mediaId)
          .filter((id): id is string => Boolean(id)),
        ...(targets ?? []).flatMap((t) =>
          (t.renderedComments ?? [])
            .map((c) => c.mediaId)
            .filter((id): id is string => Boolean(id)),
        ),
      ]),
    ]

    const allIds = [...new Set([...draft.mediaIds, ...commentMediaIds])]
    if (allIds.length === 0) return

    const found = new Map((await posts.getMedia(allIds)).map((m) => [m.id, m]))

    if (draft.kind !== 'text' && draft.kind !== 'link') {
      const want = draft.kind === 'photos' ? 'image' : 'video'
      for (const id of draft.mediaIds) {
        const m = found.get(id)
        if (!m) throw bad(`Không tìm thấy media ${id}`)
        if (m.deletedAt != null) throw bad('Media đã bị xóa')
        if (m.postId !== null) throw bad('Media đã được dùng cho bài khác')
        if (m.kind !== want) throw bad('Loại media không khớp loại bài')
      }
    }

    for (const id of commentMediaIds) {
      const m = found.get(id)
      if (!m) throw bad(`Không tìm thấy media ${id}`)
      if (m.deletedAt != null) throw bad('Media comment đã bị xóa')
      if (m.postId !== null)
        throw bad('Media comment đã được gắn cho bài đăng khác')
      if (m.kind !== 'image') throw bad('Ảnh comment phải là định dạng ảnh')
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
      const manualComments = filterDraftComments(draft.comments)
      if (
        draft.mediaIds.length > 0 ||
        manualComments.some((c) => Boolean(c.mediaId))
      ) {
        await checkMedia(draft)
      }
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
      // Mốc 'bài trước' = target queued/publishing/scheduled_on_fb muộn nhất của trang.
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
      // Preview chỉ xem mục kho sẽ bốc (mô phỏng xoay vòng trong bộ nhớ, không ghi DB);
      // create dùng đúng chữ đã xem và tăng used_round theo poolItemIds.
      const current = now()
      const pageIds = planned.map((p) => p.pageId)
      const captions =
        draft.content.trim() === ''
          ? await pools.peekMany(pageIds, 'caption', { raw: true })
          : {}
      let link = draft.linkUrl ?? ''
      let linkItemId: string | null = null
      if (draft.kind === 'link' && !link) {
        // Trang đầu tiên (theo pageIds) có kho link hiệu lực.
        const links = await pools.peekMany(draft.pageIds, 'link')
        const first = draft.pageIds.map((id) => links[id]).find((x) => x)
        if (first) {
          link = first.text
          linkItemId = first.id
        }
      }
      const renderedContents = new Map<string, string>()
      const commentCaptions = new Map<string, string>()
      for (const p of planned) {
        const cap = captions[p.pageId]
        const renderedContent = cap
          ? cap.text
          : renderSpintax(draft.content, rng, {
              now: current,
              link: link || undefined,
            })
        requireFilled(draft.kind, renderedContent, link)
        checkLength(renderedContent, all.get(p.pageId)?.name)
        renderedContents.set(p.pageId, renderedContent)
        commentCaptions.set(
          p.pageId,
          cap ? (cap.baseText ?? cap.text) : renderedContent,
        )
      }

      const commentResolver =
        deps.resolvePageComments ??
        (isCommentResolverPools(pools) ? resolvePageComments : null)
      const useLegacyAutoComments =
        manualComments.length === 0 && !draft.firstComment && !commentResolver

      const legacyComments = useLegacyAutoComments
        ? await pools.peekMany(pageIds, 'comment', { raw: true })
        : {}
      const rawComments = new Map<string, string | null>()
      const linkedCommentLinkPools: Record<string, string> = {}
      const fallbackCommentLinkPageIds: string[] = []
      if (
        manualComments.length === 0 &&
        (draft.firstComment || useLegacyAutoComments)
      ) {
        for (const p of planned) {
          const com = legacyComments[p.pageId]
          const rawComment = draft.firstComment || com?.text || null
          rawComments.set(p.pageId, rawComment)
          if (
            rawComment !== null &&
            !link &&
            hasUnescapedLinkPlaceholder(rawComment)
          ) {
            if (com?.linkedLinkPoolId && pools.peekFromPools) {
              linkedCommentLinkPools[p.pageId] = com.linkedLinkPoolId
            } else {
              fallbackCommentLinkPageIds.push(p.pageId)
            }
          }
        }
      }
      const linkedCommentLinks =
        Object.keys(linkedCommentLinkPools).length > 0 && pools.peekFromPools
          ? await pools.peekFromPools(linkedCommentLinkPools)
          : {}
      const fallbackCommentLinks =
        fallbackCommentLinkPageIds.length > 0
          ? await pools.peekMany(fallbackCommentLinkPageIds, 'link')
          : {}

      const out: PlannedTarget[] = []
      for (const [idx, p] of planned.entries()) {
        const cap = captions[p.pageId]
        const renderedContent = renderedContents.get(p.pageId) ?? ''
        const commentCaption = commentCaptions.get(p.pageId) ?? ''
        const extraPoolItemIds: string[] = []
        let renderedComments: RenderedCommentItem[] = []

        if (manualComments.length > 0) {
          const linkByIndex = new Map<number, string | undefined>()
          if (!link) {
            const needLinkIndices = manualComments
              .map((c, i) => (hasUnescapedLinkPlaceholder(c.text) ? i : -1))
              .filter((i) => i !== -1)
            if (needLinkIndices.length > 0) {
              const linkPool = pools.getEffectivePool
                ? await pools.getEffectivePool(p.pageId, 'link')
                : null
              if (linkPool && pools.peekManyFromPool) {
                const peekedLinks = await pools.peekManyFromPool(
                  linkPool.id,
                  needLinkIndices.length,
                  rng,
                )
                needLinkIndices.forEach((commentIdx, linkIdx) => {
                  const item = peekedLinks[linkIdx]
                  if (item) {
                    extraPoolItemIds.push(item.id)
                    linkByIndex.set(commentIdx, item.text)
                  }
                })
              } else {
                const fallbackLinks = await pools.peekMany([p.pageId], 'link')
                const item = fallbackLinks[p.pageId]
                if (item) {
                  extraPoolItemIds.push(item.id)
                  for (const commentIdx of needLinkIndices) {
                    linkByIndex.set(commentIdx, item.text)
                  }
                }
              }
            }
          }
          renderedComments = manualComments.map((c, commentIdx) => {
            const text = renderSpintax(c.text, rng, {
              now: current,
              caption: commentCaption,
              link: link || linkByIndex.get(commentIdx),
            })
            checkLength(text)
            const mediaId = c.mediaId ?? null
            return {
              text,
              mediaId,
              mediaUrl: toMediaUrl(mediaId),
            }
          })
        } else if (draft.firstComment || useLegacyAutoComments) {
          const com = legacyComments[p.pageId]
          const rawComment = rawComments.get(p.pageId) ?? null
          const commentLinkItem =
            linkedCommentLinks[p.pageId] ??
            fallbackCommentLinks[p.pageId] ??
            null
          const resolvedCommentLink = link
            ? link
            : (commentLinkItem?.text ?? undefined)
          const renderedComment =
            rawComment === null
              ? null
              : renderSpintax(rawComment, rng, {
                  now: current,
                  caption: commentCaption,
                  link: resolvedCommentLink,
                })
          if (renderedComment) checkLength(renderedComment)
          if (com?.id) extraPoolItemIds.push(com.id)
          if (commentLinkItem?.id) extraPoolItemIds.push(commentLinkItem.id)
          if (renderedComment !== null) {
            renderedComments = [
              { text: renderedComment, mediaId: null, mediaUrl: null },
            ]
          }
        } else if (commentResolver) {
          const resolved = await commentResolver(
            { pools: pools as CommentResolverPools },
            p.pageId,
            {
              baseCaption: commentCaption,
              linkUrl: link || null,
              now: current,
              consume: false,
              rng,
            },
          )
          for (const c of resolved.comments) {
            checkLength(c.text)
          }
          renderedComments = resolved.comments
          extraPoolItemIds.push(...resolved.poolItemIds)
        }

        const renderedComment =
          renderedComments.length > 0
            ? (renderedComments[0]?.text ?? null)
            : null
        const poolItemIds = [
          cap?.id,
          cap?.linkItemId,
          idx === 0 ? linkItemId : null,
          ...extraPoolItemIds,
        ].filter((x): x is string => !!x)
        out.push({
          pageId: p.pageId,
          scheduledAt: p.scheduledAt.toISOString(),
          renderedContent,
          renderedComment,
          ...(renderedComments.length > 0 ? { renderedComments } : {}),
          ...(poolItemIds.length > 0 ? { poolItemIds } : {}),
          ...(draft.kind === 'link' && link && !draft.linkUrl
            ? { linkUrl: link }
            : {}),
        })
      }
      return out
    },

    /** `opts.draft`: lưu target ở trạng thái `draft`, không enqueue (thư mục nhập, trang chưa có quy tắc). */
    async create(
      input: CreatePost & { sourceFilename?: string | null },
      opts: { draft?: boolean; sourceFilename?: string | null } = {},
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
      await checkMedia(input, input.targets)

      const current = now()
      const filteredComments = filterDraftComments(input.comments)
      for (const c of filteredComments) checkLength(c.text)

      // Dùng đúng chữ client gửi (đã xem ở preview); chỉ kiểm tra, không bốc lại.
      const linkUrl = input.linkUrl || input.targets[0]?.linkUrl || ''
      for (const t of input.targets)
        requireFilled(input.kind, t.renderedContent, linkUrl)
      const targets = input.targets.map((t) => {
        checkLength(t.renderedContent, all.get(t.pageId)?.name)
        if (t.renderedComment) checkLength(t.renderedComment)
        const renderedComments =
          t.renderedComments && t.renderedComments.length > 0
            ? t.renderedComments
            : undefined
        if (renderedComments) {
          for (const c of renderedComments) checkLength(c.text)
        }
        let at = new Date(t.scheduledAt)
        if (at.getTime() < current.getTime() - PAST_GRACE_MS)
          throw bad('Giờ đăng đã ở quá khứ')
        if (at.getTime() < current.getTime()) at = current
        return {
          pageId: t.pageId,
          scheduledAt: at,
          renderedContent: t.renderedContent,
          renderedComment: renderedComments
            ? (renderedComments[0]?.text ?? t.renderedComment ?? null)
            : t.renderedComment,
          ...(renderedComments ? { renderedComments } : {}),
          ...(opts.draft ? { status: 'draft' as const } : {}),
        }
      })

      const result = await posts.createWithTargets({
        post: {
          kind: input.kind,
          content: input.content,
          linkUrl: linkUrl || null,
          firstComment: input.firstComment ?? null,
          comments: filteredComments.length > 0 ? filteredComments : null,
          sourceFilename: input.sourceFilename ?? opts.sourceFilename ?? null,
        },
        mediaIds: input.mediaIds,
        targets,
      })
      // Tiêu thụ kho sau commit; lỗi ở đây không được làm create thất bại.
      try {
        await pools.consume(input.targets.flatMap((t) => t.poolItemIds ?? []))
      } catch (err) {
        console.error('[posts] tiêu thụ kho lỗi:', describeError(err))
      }
      // Enqueue sau commit; lỗi enqueue không được làm create thất bại (client
      // sẽ tạo lại ⇒ đăng đôi). Sweep của worker enqueue lại target queued đến hạn.
      for (const t of opts.draft ? [] : result.targets) {
        try {
          await enqueue(t.id, t.scheduledAt)
          // Trang chế độ `facebook`: gửi thêm job ngay để kịp đẩy lịch lên Facebook.
          if (all.get(t.pageId)?.publishMode === 'facebook')
            await enqueue(t.id, current)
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
