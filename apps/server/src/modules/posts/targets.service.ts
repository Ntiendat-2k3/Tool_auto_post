import {
  backfillCommentsBody,
  type CommentDraftItem,
  type LinkFormatRule,
  MAX_CONTENT_LENGTH,
  type PageDto,
  type PoolKind,
  type RenderedCommentItem,
  renderSpintax,
  type ScheduleRule,
  type TargetDto,
  type TargetStatus,
  type UpdateTarget,
} from '@tap/shared'
import { describeError } from '../../lib/describe-error'
import { HttpError } from '../../lib/http-error'
import { parse } from '../../lib/route-input'
import {
  type CommentResolverPools,
  isCommentResolverPools,
  resolvePageComments,
  toMediaUrl,
} from '../pools/comment-resolver'
import {
  hasUnescapedLinkPlaceholder,
  type PeekedPoolItem,
} from '../pools/pools.service'
import { loadPacing, type PacingSource } from '../scheduling/pacing'
import { planSchedule, ScheduleError } from '../scheduling/plan-schedule'
import { clearShiftNote } from '../scheduling/shift-note'
import type { FbScheduleSync } from './fb-schedule-sync'
import type { PostLookup } from './posts.repository'
import {
  filterNonEmptyComments,
  syncTargetComments,
} from './sync-target-comments'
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
  /** Giãn cách toàn hệ thống và độ lệch giờ; thiếu thì tắt. */
  pacing?: PacingSource
  /** Đồng bộ với bài đã hẹn trên Facebook (chế độ `facebook`). */
  fbSync?: FbScheduleSync
  targetComments?: TargetCommentsRepository
  pools?: Partial<CommentResolverPools> & {
    peekMany?(
      pageIds: string[],
      kind: PoolKind,
      opts?: { raw?: boolean },
    ): Promise<Record<string, PeekedPoolItem | null>>
  }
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

  function hasAlreadyComments(
    row: TargetRow,
    existingRows: Array<{ status: string }>,
  ): boolean {
    const hasActiveComments = existingRows.some(
      (c) => c.status === 'posted' || c.status === 'pending',
    )
    const hasLegacyComment =
      existingRows.length === 0 &&
      Boolean(row.renderedComment?.trim()) &&
      !row.commentWarning
    return hasActiveComments || hasLegacyComment
  }

  async function peekManualLinks(
    pageId: string,
    comments: CommentDraftItem[],
  ): Promise<{
    linkByIndex: Map<number, string | undefined>
    poolItemIds: string[]
  }> {
    const linkByIndex = new Map<number, string | undefined>()
    const poolItemIds: string[] = []
    if (!deps.pools) return { linkByIndex, poolItemIds }
    const needIndices = comments
      .map((c, idx) => (hasUnescapedLinkPlaceholder(c.text) ? idx : -1))
      .filter((idx) => idx !== -1)
    if (needIndices.length === 0) return { linkByIndex, poolItemIds }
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
        const item = peeked[linkIdx]
        if (item) {
          linkByIndex.set(commentIdx, item.text)
          poolItemIds.push(item.id)
        }
      })
    } else if (deps.pools.peekMany) {
      const peeked = await deps.pools.peekMany([pageId], 'link')
      const item = peeked[pageId]
      if (item) {
        poolItemIds.push(item.id)
        for (const commentIdx of needIndices) {
          linkByIndex.set(commentIdx, item.text)
        }
      }
    }
    return { linkByIndex, poolItemIds }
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
      targetId?: string
      pageId?: string
      status?: TargetStatus
      limit?: number
    }) {
      return (await targets.list(filter)).map(toDto)
    },

    async removeFromQueue(targetIds: string[]) {
      const ids = [...new Set(targetIds)]
      const removed = await targets.removeFromQueue(ids)
      return { removed: removed.length, skipped: ids.length - removed.length }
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
          ? filterNonEmptyComments(patch.comments)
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
      await syncTargetComments(
        deps.targetComments,
        id,
        normalizedComments,
        patch.renderedComment,
      )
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
          `Trang "${row.pageName}" chưa có quy tắc hẹn lịch. Hãy đặt quy tắc cho trang hoặc mặc định chung trước.`,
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
          slotsByPage: {},
          rulesByPage: { [row.pageId]: rule },
          lastByPage: { [row.pageId]: last },
          busyByPage: { [row.pageId]: busy },
          rng,
          pacing: await loadPacing(deps.pacing, now()),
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

    /** Bỏ duyệt: bài đang chờ đăng về lại nháp; job đã hẹn tự bỏ qua vì chỉ nhận bài queued. */
    async unschedule(id: string): Promise<TargetDto> {
      return toDto(await write(id, ['queued'], { status: 'draft' }))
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
        const { linkByIndex } = link
          ? { linkByIndex: new Map<number, string | undefined>() }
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

      // Bước A (ngoài transaction): đọc dữ liệu cần thiết, peek/resolve comment và kiểm tra độ dài.
      const initialRows = targets.getMany
        ? await targets.getMany(uniqueIds)
        : (await Promise.all(uniqueIds.map((id) => targets.get(id)))).filter(
            (x): x is TargetRow => x !== null,
          )
      const initialById = new Map(initialRows.map((r) => [r.id, r]))
      const preExistingByTarget = deps.targetComments
        ? await deps.targetComments.listForTargets(initialRows.map((r) => r.id))
        : {}

      type PlannedBackfill = {
        items: Array<{ text: string; mediaId: string | null }>
        poolItemIds: string[]
      }
      const preSkippedReasons: Record<string, string> = {}
      const plannedByTargetId = new Map<string, PlannedBackfill>()

      for (const id of uniqueIds) {
        const row = initialById.get(id)
        if (!row) {
          preSkippedReasons[id] = 'not_found'
          continue
        }
        if (row.status !== 'published') {
          preSkippedReasons[row.id] = 'not_published'
          continue
        }
        if (!row.fbPostId) {
          preSkippedReasons[row.id] = 'missing_fb_post_id'
          continue
        }
        const existingRows = preExistingByTarget[row.id] ?? row.comments ?? []
        if (parsed.onlyIfEmpty && hasAlreadyComments(row, existingRows)) {
          preSkippedReasons[row.id] = 'already_has_comments'
          continue
        }

        const post = await posts.get(row.postId)
        if (parsed.mode === 'use_page_config') {
          if (!commentResolver) {
            throw bad('Hệ thống chưa cấu hình resolver cho kho comment')
          }
          const cfg = await deps.pools?.getEffectiveCommentConfig?.(row.pageId)
          if (
            cfg &&
            (cfg.mode === 'filename' ||
              cfg.mode === 'sequential' ||
              cfg.imageMode === 'stt') &&
            !post?.sourceFilename
          ) {
            preSkippedReasons[row.id] = 'missing_source_filename'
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
              consume: false,
              rng,
            },
          )
          if (resolved.skippedReason) {
            preSkippedReasons[row.id] = resolved.skippedReason
            continue
          }
          if (resolved.comments.length === 0) {
            preSkippedReasons[row.id] = 'no_comments'
            continue
          }
          for (const c of resolved.comments) {
            if (c.text.length > MAX_CONTENT_LENGTH) {
              throw bad(`Bình luận vượt quá ${MAX_CONTENT_LENGTH} ký tự`)
            }
          }
          plannedByTargetId.set(row.id, {
            items: resolved.comments.map((c) => ({
              text: c.text,
              mediaId: c.mediaId,
            })),
            poolItemIds: resolved.poolItemIds,
          })
        } else {
          const presetLink = post?.linkUrl?.trim() || undefined
          const { linkByIndex, poolItemIds } =
            !presetLink && deps.pools
              ? await peekManualLinks(row.pageId, manualComments)
              : {
                  linkByIndex: new Map<number, string | undefined>(),
                  poolItemIds: [] as string[],
                }
          const items = manualComments
            .map((c, idx) => {
              const text = renderSpintax(c.text, rng, {
                now: current,
                caption: row.renderedContent ?? '',
                link: presetLink ?? linkByIndex.get(idx),
              })
              if (text.length > MAX_CONTENT_LENGTH) {
                throw bad(`Bình luận vượt quá ${MAX_CONTENT_LENGTH} ký tự`)
              }
              return { text, mediaId: c.mediaId ?? null }
            })
            .filter((c) => c.text.trim() !== '' || Boolean(c.mediaId))
          if (items.length === 0) {
            preSkippedReasons[row.id] = 'no_comments'
            continue
          }
          plannedByTargetId.set(row.id, { items, poolItemIds })
        }
      }

      const plannedIds = [...plannedByTargetId.keys()]
      if (plannedIds.length === 0) {
        if (!deps.targetComments && !targets.withTransaction) {
          throw bad('Hệ thống chưa cấu hình lưu trữ bình luận')
        }
        return {
          queued: 0,
          skipped: uniqueIds.length,
          skippedReasons: preSkippedReasons,
          targetIds: [],
        }
      }

      const runInTx = targets.withTransaction
        ? targets.withTransaction.bind(targets)
        : async <T>(
            fn: (repos: {
              targets: TargetsRepository
              targetComments?: TargetCommentsRepository
            }) => Promise<T>,
          ) => fn({ targets, targetComments: deps.targetComments })

      // Bước B (transaction ngắn gọn): khóa target FOR UPDATE, kiểm tra lại điều kiện & chèn pending rows.
      const txResult = await runInTx(
        async ({ targets: txTargets, targetComments: txTargetComments }) => {
          if (!txTargetComments) {
            throw bad('Hệ thống chưa cấu hình lưu trữ bình luận')
          }
          const lockedRows = txTargets.lockTargetsForUpdate
            ? await txTargets.lockTargetsForUpdate(plannedIds)
            : txTargets.getMany
              ? await txTargets.getMany(plannedIds)
              : (
                  await Promise.all(plannedIds.map((id) => txTargets.get(id)))
                ).filter((x): x is TargetRow => x !== null)
          const byId = new Map(lockedRows.map((r) => [r.id, r]))
          const existingByTarget = await txTargetComments.listForTargets(
            lockedRows.map((r) => r.id),
          )

          const skippedReasons: Record<string, string> = {}
          const queuedTargetIds: string[] = []
          const consumedPoolItemIds: string[] = []
          let skipped = 0

          for (const id of uniqueIds) {
            const preReason = preSkippedReasons[id]
            if (preReason) {
              skipped++
              skippedReasons[id] = preReason
              continue
            }
            const planned = plannedByTargetId.get(id)
            const row = byId.get(id)
            if (!planned || !row) {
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
            if (parsed.onlyIfEmpty && hasAlreadyComments(row, existingRows)) {
              skipped++
              skippedReasons[row.id] = 'already_has_comments'
              continue
            }

            const startOrder =
              (await txTargetComments.maxOrderIndex(row.id)) + 1
            await txTargetComments.insertMany(
              planned.items.map((item, idx) => ({
                targetId: row.id,
                orderIndex: startOrder + idx,
                text: item.text,
                mediaId: item.mediaId,
                status: 'pending' as const,
              })),
            )
            queuedTargetIds.push(row.id)
            consumedPoolItemIds.push(...planned.poolItemIds)
          }

          return {
            queuedTargetIds,
            skipped,
            skippedReasons,
            consumedPoolItemIds,
          }
        },
      )

      // Bước C (sau commit): tiêu thụ item kho và đẩy job giãn cách 3s.
      if (txResult.consumedPoolItemIds.length > 0 && deps.pools?.consume) {
        try {
          await deps.pools.consume(txResult.consumedPoolItemIds)
        } catch (err) {
          console.error('[targets] tiêu thụ kho lỗi:', describeError(err))
        }
      }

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
