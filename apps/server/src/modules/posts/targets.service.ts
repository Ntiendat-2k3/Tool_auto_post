import {
  backfillCommentsBody,
  type CommentDraftItem,
  type LinkFormatRule,
  MAX_CONTENT_LENGTH,
  type PageDto,
  type RenderedCommentItem,
  renderSpintax,
  type ScheduleRule,
  type TargetDto,
  type TargetStatus,
  type UpdateTarget,
} from '@tap/shared'
import { HttpError } from '../../lib/http-error'
import { parse } from '../../lib/route-input'
import {
  type CommentResolverPools,
  isCommentResolverPools,
  resolvePageComments,
  toMediaUrl,
} from '../pools/comment-resolver'
import { hasUnescapedLinkPlaceholder } from '../pools/pools.service'
import { planSchedule, ScheduleError } from '../scheduling/plan-schedule'
import { clearShiftNote } from '../scheduling/shift-note'
import type { FbScheduleSync } from './fb-schedule-sync'
import type { PostLookup } from './posts.repository'
import type { TargetCommentsRepository } from './target-comments.repository'
import type {
  TargetPatch,
  TargetRow,
  TargetsRepository,
} from './targets.repository'

const EDITABLE: TargetStatus[] = ['queued', 'failed', 'missed']
const RETRYABLE: TargetStatus[] = ['failed', 'missed']
/** Bài nháp sửa nội dung và huỷ được; giờ đăng thì phải qua "Xếp lịch". */
const DRAFT_OK: TargetStatus[] = [...EDITABLE, 'draft']
const DAY_MS = 24 * 60 * 60_000

const bad = (message: string) => new HttpError(400, 'invalid_input', message)

function toDto(r: TargetRow): TargetDto {
  return {
    ...r,
    scheduledAt: r.scheduledAt.toISOString(),
    originalScheduledAt: r.originalScheduledAt.toISOString(),
    renderedContent: r.renderedContent ?? '',
    publishedAt: r.publishedAt?.toISOString() ?? null,
  }
}

export type BackfillCommentsResult = {
  queued: number
  skipped: number
  skippedReasons: Record<string, string>
  targetIds: string[]
}

export function createTargetsService(deps: {
  targets: TargetsRepository
  posts: PostLookup
  pages: { list(): Promise<PageDto[]> }
  enqueue: (targetId: string, at: Date) => Promise<void>
  enqueueBackfill?: (targetId: string, at: Date) => Promise<void>
  /** Quy tắc hiệu lực (trang → nhóm → mặc định chung), dùng cho "Xếp lịch" bài nháp. */
  rules: { getEffectiveRule(pageId: string): Promise<ScheduleRule | null> }
  /** Giờ của các target queued/publishing theo trang (posts.repository). */
  busyByPage(pageIds: string[]): Promise<Record<string, Date[]>>
  /** Đồng bộ với bài đã hẹn trên Facebook (chế độ `facebook`). */
  fbSync?: FbScheduleSync
  targetComments?: TargetCommentsRepository
  pools?: Partial<CommentResolverPools>
  linkFormat?: { getRules(): Promise<LinkFormatRule[]> }
  resolvePageComments?: typeof resolvePageComments
  now?: () => Date
  rng?: () => number
}) {
  const { targets, posts, pages, enqueue, fbSync } = deps

  /** Enqueue lúc `at`; trang chế độ `facebook` thì gửi thêm job ngay để đẩy lịch. */
  async function enqueueAt(row: TargetRow, at: Date) {
    await enqueue(row.id, at)
    await fbSync?.pushIfFacebook(row.pageId, row.id)
  }
  const now = deps.now ?? (() => new Date())
  const rng = deps.rng ?? Math.random

  async function validateCommentMedia(mediaIds: string[]): Promise<void> {
    const uniqueIds = [...new Set(mediaIds)]
    if (uniqueIds.length === 0 || !posts.getMedia) return
    const found = new Map(
      (await posts.getMedia(uniqueIds)).map((m) => [m.id, m]),
    )
    for (const id of uniqueIds) {
      const m = found.get(id)
      if (!m) throw bad(`Không tìm thấy media ${id}`)
      if (m.deletedAt != null) throw bad('Media comment đã bị xóa')
      if (m.postId !== null)
        throw bad('Media comment đã được gắn cho bài đăng khác')
      if (m.kind !== 'image') throw bad('Ảnh comment phải là định dạng ảnh')
    }
  }

  async function syncTargetComments(
    targetId: string,
    normalizedComments: CommentDraftItem[] | undefined,
    legacyRenderedComment: string | null | undefined,
  ): Promise<void> {
    if (!deps.targetComments) return
    if (normalizedComments !== undefined) {
      await deps.targetComments.replacePending(
        targetId,
        normalizedComments.map((c) => ({
          text: c.text,
          mediaId: c.mediaId ?? null,
        })),
      )
      return
    }
    if (legacyRenderedComment !== undefined) {
      await deps.targetComments.replacePending(
        targetId,
        legacyRenderedComment && legacyRenderedComment.trim() !== ''
          ? [{ text: legacyRenderedComment, mediaId: null }]
          : [],
      )
    }
  }

  async function peekManualLinks(
    pageId: string,
    comments: CommentDraftItem[],
  ): Promise<Map<number, string | undefined>> {
    const out = new Map<number, string | undefined>()
    if (!deps.pools) return out
    const needIndices = comments
      .map((c, idx) => (hasUnescapedLinkPlaceholder(c.text) ? idx : -1))
      .filter((idx) => idx !== -1)
    if (needIndices.length === 0) return out
    const linkPool = deps.pools.getEffectivePool
      ? await deps.pools.getEffectivePool(pageId, 'link')
      : null
    if (linkPool && deps.pools.peekManyFromPool) {
      const peeked = await deps.pools.peekManyFromPool(
        linkPool.id,
        needIndices.length,
        rng,
      )
      needIndices.forEach((commentIdx, linkIdx) => {
        if (peeked[linkIdx]) out.set(commentIdx, peeked[linkIdx].text)
      })
    }
    return out
  }

  async function pickManualLinks(
    pools: Partial<CommentResolverPools>,
    pageId: string,
    comments: CommentDraftItem[],
  ): Promise<Map<number, string | undefined>> {
    const out = new Map<number, string | undefined>()
    const needIndices = comments
      .map((c, idx) => (hasUnescapedLinkPlaceholder(c.text) ? idx : -1))
      .filter((idx) => idx !== -1)
    if (needIndices.length === 0) return out
    const linkPool = pools.getEffectivePool
      ? await pools.getEffectivePool(pageId, 'link')
      : null
    for (const idx of needIndices) {
      let picked: string | null = null
      if (linkPool && pools.pickFromPool) {
        picked = await pools.pickFromPool(linkPool.id)
      } else if (linkPool && pools.pickManyFromPool) {
        picked = (await pools.pickManyFromPool(linkPool.id, 1))[0]?.text ?? null
      } else if (pools.pick) {
        picked = await pools.pick(pageId, 'link')
      }
      if (picked !== null) out.set(idx, picked)
    }
    return out
  }

  async function load(id: string): Promise<TargetRow> {
    const row = await targets.get(id)
    if (!row) throw new HttpError(404, 'not_found', 'Không tìm thấy bài đăng')
    return row
  }

  /** Ghi có điều kiện; 0 dòng ⇒ 404 nếu id không tồn tại, ngược lại 409. */
  async function write(
    id: string,
    statuses: TargetStatus[],
    patch: TargetPatch,
  ): Promise<TargetRow> {
    if (!(await targets.updateIf(id, statuses, patch))) {
      await load(id)
      throw new HttpError(
        409,
        'conflict',
        'Trạng thái bài đăng không cho phép thao tác này',
      )
    }
    return load(id)
  }

  return {
    async list(filter: {
      pageId?: string
      status?: TargetStatus
      groupId?: string
      limit?: number
    }) {
      return (await targets.list(filter)).map(toDto)
    },

    async cancel(id: string): Promise<TargetDto> {
      const row = await load(id)
      if (row.status === 'scheduled_on_fb' && fbSync) {
        await fbSync.cancel(row)
        await deps.targetComments?.cancelPending(id)
        return toDto(await load(id))
      }
      await write(id, DRAFT_OK, { status: 'cancelled' })
      await deps.targetComments?.cancelPending(id)
      return toDto(await load(id))
    },

    async retry(id: string, at?: Date): Promise<TargetDto> {
      const current = now()
      if (at && at.getTime() < current.getTime())
        throw bad('Giờ đăng đã ở quá khứ')
      const when = at ?? current
      const prev = await load(id)
      const row = await write(id, RETRYABLE, {
        status: 'queued',
        attempts: 0,
        scheduledAt: when,
        originalScheduledAt: when,
        errorCode: null,
        errorMessage: null,
        // Giờ mới do người dùng đặt: đếm lại số lần dời từ đầu.
        note: clearShiftNote(prev.note),
      })
      await enqueueAt(row, when)
      return toDto(row)
    },

    async update(id: string, patch: UpdateTarget): Promise<TargetDto> {
      const row = await load(id)
      const onFb = row.status === 'scheduled_on_fb' && fbSync !== undefined
      if (!onFb && !DRAFT_OK.includes(row.status)) {
        throw new HttpError(
          409,
          'conflict',
          'Trạng thái bài đăng không cho phép thao tác này',
        )
      }
      if (row.status === 'draft' && patch.scheduledAt !== undefined)
        throw bad('Bài nháp chưa có lịch, hãy dùng "Xếp lịch"')
      if (
        patch.renderedContent !== undefined &&
        patch.renderedContent.length > MAX_CONTENT_LENGTH
      )
        throw bad(`Nội dung vượt quá ${MAX_CONTENT_LENGTH} ký tự`)
      if ((patch.renderedComment?.length ?? 0) > MAX_CONTENT_LENGTH)
        throw bad(`Bình luận vượt quá ${MAX_CONTENT_LENGTH} ký tự`)
      const normalizedComments =
        patch.comments !== undefined
          ? patch.comments.filter(
              (c) => c.text.trim() !== '' || Boolean(c.mediaId),
            )
          : undefined
      if (normalizedComments !== undefined) {
        for (const c of normalizedComments) {
          if (c.text.length > MAX_CONTENT_LENGTH)
            throw bad(`Bình luận vượt quá ${MAX_CONTENT_LENGTH} ký tự`)
        }
        await validateCommentMedia(
          normalizedComments
            .map((c) => c.mediaId)
            .filter((x): x is string => Boolean(x)),
        )
      }
      if (onFb) {
        const at =
          patch.scheduledAt !== undefined
            ? new Date(patch.scheduledAt)
            : undefined
        if (at && at.getTime() < now().getTime())
          throw bad('Giờ đăng đã ở quá khứ')
        await fbSync.update(row, {
          renderedContent: patch.renderedContent,
          renderedComment: patch.renderedComment,
          comments: normalizedComments,
          scheduledAt: at,
        })
        return toDto(await load(id))
      }
      const set: TargetPatch = {}
      if (patch.renderedContent !== undefined)
        set.renderedContent = patch.renderedContent
      if (normalizedComments !== undefined) {
        set.renderedComment = normalizedComments[0]?.text ?? null
      } else if (patch.renderedComment !== undefined) {
        set.renderedComment = patch.renderedComment
      }
      let at: Date | undefined
      if (patch.scheduledAt !== undefined) {
        at = new Date(patch.scheduledAt)
        if (at.getTime() < now().getTime()) throw bad('Giờ đăng đã ở quá khứ')
        set.scheduledAt = at
        set.originalScheduledAt = at
        set.note = clearShiftNote(row.note)
        if (row.status !== 'queued') {
          set.status = 'queued'
          set.attempts = 0
          set.errorCode = null
          set.errorMessage = null
        }
      }
      const updated = await write(id, [row.status], set)
      await syncTargetComments(id, normalizedComments, patch.renderedComment)
      if (at) await enqueueAt(updated, at)
      return toDto(deps.targetComments ? await load(id) : updated)
    },

    /**
     * Xếp lịch bài nháp theo quy tắc hiệu lực của trang, tính giờ giống lúc tạo
     * bài với chế độ 'rule' rồi đưa về queued và enqueue. Không phải nháp ⇒ 409.
     */
    async schedule(id: string): Promise<TargetDto> {
      const row = await load(id)
      if (row.status !== 'draft')
        throw new HttpError(409, 'conflict', 'Chỉ xếp lịch được bài nháp')
      const rule = await deps.rules.getEffectiveRule(row.pageId)
      if (!rule)
        throw bad(
          `Trang "${row.pageName}" chưa có quy tắc hẹn lịch. Hãy đặt quy tắc cho trang, nhóm hoặc mặc định chung trước.`,
        )
      const busy = (await deps.busyByPage([row.pageId]))[row.pageId] ?? []
      const last = busy.length
        ? new Date(Math.max(...busy.map((d) => d.getTime())))
        : null
      let planned: { scheduledAt: Date } | undefined
      try {
        ;[planned] = planSchedule({
          mode: 'rule',
          pageIds: [row.pageId],
          now: now(),
          spacing: { minMinutes: 0, maxMinutes: 0 },
          slotsByPage: {},
          rulesByPage: { [row.pageId]: rule },
          lastByPage: { [row.pageId]: last },
          busyByPage: { [row.pageId]: busy },
          rng,
        })
      } catch (e) {
        if (e instanceof ScheduleError && e.code === 'no_slots')
          throw bad(
            `Trang "${row.pageName}" chưa có khung giờ phù hợp trong 14 ngày tới`,
          )
        throw e
      }
      if (!planned) throw bad('Không tính được giờ đăng')
      const updated = await write(id, ['draft'], {
        status: 'queued',
        scheduledAt: planned.scheduledAt,
        originalScheduledAt: planned.scheduledAt,
      })
      await enqueueAt(updated, planned.scheduledAt)
      return toDto(updated)
    },

    async freshVariant(id: string): Promise<{
      renderedContent: string
      renderedComment: string | null
      renderedComments: RenderedCommentItem[]
    }> {
      const row = await load(id)
      const post = await posts.get(row.postId)
      if (!post) throw new HttpError(404, 'not_found', 'Không tìm thấy bài gốc')
      const current = now()
      const link = post.linkUrl ?? undefined
      const renderedContent = renderSpintax(post.content, rng, {
        now: current,
        link,
      })
      const caption = renderedContent || row.renderedContent || ''

      if (post.comments && post.comments.length > 0) {
        const linkByIndex = link
          ? new Map<number, string | undefined>()
          : await peekManualLinks(row.pageId, post.comments)
        const renderedComments: RenderedCommentItem[] = post.comments.map(
          (c, idx) => ({
            text: renderSpintax(c.text, rng, {
              now: current,
              caption,
              link: link ?? linkByIndex.get(idx),
            }),
            mediaId: c.mediaId ?? null,
            mediaUrl: toMediaUrl(c.mediaId ?? null),
          }),
        )
        return {
          renderedContent,
          renderedComment: renderedComments[0]?.text ?? null,
          renderedComments,
        }
      }

      if (post.firstComment) {
        const renderedComment = renderSpintax(post.firstComment, rng, {
          now: current,
          caption,
          link,
        })
        return {
          renderedContent,
          renderedComment,
          renderedComments: [
            { text: renderedComment, mediaId: null, mediaUrl: null },
          ],
        }
      }

      const commentResolver =
        deps.resolvePageComments ??
        (isCommentResolverPools(deps.pools) ? resolvePageComments : null)
      if (commentResolver && deps.pools) {
        const linkRules = await deps.linkFormat?.getRules()
        const resolved = await commentResolver(
          { pools: deps.pools as CommentResolverPools },
          row.pageId,
          {
            baseCaption: caption,
            sourceFilename: post.sourceFilename ?? null,
            linkUrl: post.linkUrl ?? null,
            linkRules,
            now: current,
            consume: false,
            rng,
          },
        )
        return {
          renderedContent,
          renderedComment: resolved.comments[0]?.text ?? null,
          renderedComments: resolved.comments,
        }
      }

      return {
        renderedContent,
        renderedComment: null,
        renderedComments: [],
      }
    },

    async backfillComments(input: unknown): Promise<BackfillCommentsResult> {
      const parsed = parse(backfillCommentsBody, input)
      const uniqueIds = [...new Set(parsed.targetIds)]
      const manualComments =
        parsed.mode === 'manual' ? (parsed.comments ?? []) : []

      if (parsed.mode === 'manual') {
        for (const c of manualComments) {
          if (c.text.length > MAX_CONTENT_LENGTH)
            throw bad(`Bình luận vượt quá ${MAX_CONTENT_LENGTH} ký tự`)
        }
        await validateCommentMedia(
          manualComments
            .map((c) => c.mediaId)
            .filter((x): x is string => Boolean(x)),
        )
      }

      const commentResolver =
        deps.resolvePageComments ??
        (isCommentResolverPools(deps.pools) ? resolvePageComments : null)
      if (
        parsed.mode === 'use_page_config' &&
        (!deps.pools || !commentResolver)
      ) {
        throw bad('Hệ thống chưa cấu hình resolver cho kho comment')
      }

      const current = now()
      const linkRules =
        parsed.mode === 'use_page_config'
          ? await deps.linkFormat?.getRules()
          : undefined

      const runInTx = targets.withTransaction
        ? targets.withTransaction.bind(targets)
        : async <T>(
            fn: (repos: {
              targets: TargetsRepository
              targetComments?: TargetCommentsRepository
            }) => Promise<T>,
          ) => fn({ targets, targetComments: deps.targetComments })

      const txResult = await runInTx(
        async ({ targets: txTargets, targetComments: txTargetComments }) => {
          if (!txTargetComments) {
            throw bad('Hệ thống chưa cấu hình lưu trữ bình luận')
          }
          const loadedRows = txTargets.getMany
            ? await txTargets.getMany(uniqueIds)
            : (
                await Promise.all(uniqueIds.map((id) => txTargets.get(id)))
              ).filter((x): x is TargetRow => x !== null)
          const byId = new Map(loadedRows.map((r) => [r.id, r]))
          const existingByTarget = await txTargetComments.listForTargets(
            loadedRows.map((r) => r.id),
          )

          const skippedReasons: Record<string, string> = {}
          const queuedTargetIds: string[] = []
          let skipped = 0

          for (const id of uniqueIds) {
            const row = byId.get(id)
            if (!row) {
              skipped++
              skippedReasons[id] = 'not_found'
              continue
            }
            if (row.status !== 'published') {
              skipped++
              skippedReasons[row.id] = 'not_published'
              continue
            }
            if (!row.fbPostId) {
              skipped++
              skippedReasons[row.id] = 'missing_fb_post_id'
              continue
            }

            const existingRows = existingByTarget[row.id] ?? row.comments ?? []
            const hasActiveComments = existingRows.some(
              (c) => c.status === 'posted' || c.status === 'pending',
            )
            const hasLegacyComment =
              existingRows.length === 0 &&
              Boolean(row.renderedComment?.trim()) &&
              !row.commentWarning
            if (parsed.onlyIfEmpty && (hasActiveComments || hasLegacyComment)) {
              skipped++
              skippedReasons[row.id] = 'already_has_comments'
              continue
            }

            const post = await posts.get(row.postId)
            let items: Array<{ text: string; mediaId: string | null }> = []

            if (parsed.mode === 'use_page_config') {
              if (!commentResolver) {
                throw bad('Hệ thống chưa cấu hình resolver cho kho comment')
              }
              const cfg = await deps.pools?.getEffectiveCommentConfig?.(
                row.pageId,
              )
              if (
                cfg &&
                (cfg.mode === 'filename' ||
                  cfg.mode === 'sequential' ||
                  cfg.imageMode === 'stt') &&
                !post?.sourceFilename
              ) {
                skipped++
                skippedReasons[row.id] = 'missing_source_filename'
                continue
              }
              const resolved = await commentResolver(
                { pools: deps.pools as CommentResolverPools },
                row.pageId,
                {
                  baseCaption: row.renderedContent ?? '',
                  sourceFilename: post?.sourceFilename ?? null,
                  linkUrl: post?.linkUrl ?? null,
                  linkRules,
                  now: current,
                  consume: true,
                  rng,
                },
              )
              if (resolved.skippedReason) {
                skipped++
                skippedReasons[row.id] = resolved.skippedReason
                continue
              }
              if (resolved.comments.length === 0) {
                skipped++
                skippedReasons[row.id] = 'no_comments'
                continue
              }
              items = resolved.comments.map((c) => ({
                text: c.text,
                mediaId: c.mediaId,
              }))
            } else {
              const presetLink = post?.linkUrl?.trim() || undefined
              const resolvedLinks =
                !presetLink && deps.pools
                  ? await pickManualLinks(
                      deps.pools,
                      row.pageId,
                      manualComments,
                    )
                  : new Map<number, string | undefined>()
              items = manualComments
                .map((c, idx) => {
                  const text = renderSpintax(c.text, rng, {
                    now: current,
                    caption: row.renderedContent ?? '',
                    link: presetLink ?? resolvedLinks.get(idx),
                  })
                  if (text.length > MAX_CONTENT_LENGTH) {
                    throw bad(`Bình luận vượt quá ${MAX_CONTENT_LENGTH} ký tự`)
                  }
                  return { text, mediaId: c.mediaId ?? null }
                })
                .filter((c) => c.text.trim() !== '' || Boolean(c.mediaId))
              if (items.length === 0) {
                skipped++
                skippedReasons[row.id] = 'no_comments'
                continue
              }
            }

            const startOrder =
              (await txTargetComments.maxOrderIndex(row.id)) + 1
            await txTargetComments.insertMany(
              items.map((item, idx) => ({
                targetId: row.id,
                orderIndex: startOrder + idx,
                text: item.text,
                mediaId: item.mediaId,
                status: 'pending' as const,
              })),
            )
            queuedTargetIds.push(row.id)
          }

          return { queuedTargetIds, skipped, skippedReasons }
        },
      )

      const baseMs = current.getTime()
      for (const [i, targetId] of txResult.queuedTargetIds.entries()) {
        if (deps.enqueueBackfill) {
          await deps.enqueueBackfill(targetId, new Date(baseMs + i * 3_000))
        }
      }

      return {
        queued: txResult.queuedTargetIds.length,
        skipped: txResult.skipped,
        skippedReasons: txResult.skippedReasons,
        targetIds: txResult.queuedTargetIds,
      }
    },

    async dashboard() {
      const from = now()
      const [upcoming, recent, failedCount, allPages] = await Promise.all([
        targets.upcoming(from, new Date(from.getTime() + DAY_MS)),
        targets.recentPublished(10),
        targets.failedCount(),
        pages.list(),
      ])
      return {
        upcoming24h: upcoming.map(toDto),
        recentPublished: recent.map(toDto),
        failedCount,
        invalidPages: allPages.filter((p) => p.status === 'token_invalid'),
      }
    },
  }
}

export type TargetsService = ReturnType<typeof createTargetsService>
