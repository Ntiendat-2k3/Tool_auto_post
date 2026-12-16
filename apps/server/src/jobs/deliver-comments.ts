import { stat } from 'node:fs/promises'
import type { TargetStatus } from '@tap/shared'
import type { GraphClient } from '../modules/facebook/graph-client'
import {
  classifyGraphError,
  GraphError,
  type GraphErrorKind,
} from '../modules/facebook/graph-error'
import { PublishError } from '../modules/facebook/publishers'
import type { PostCommentInput } from '../modules/facebook/publishers/post-comment'
import type { PublishRepository } from '../modules/posts/publish.repository'
import type {
  TargetCommentRow,
  TargetCommentsRepository,
} from '../modules/posts/target-comments.repository'

export const DEFAULT_COMMENT_GAP_MS = 1500

const ABORT_ERROR_KINDS = new Set<GraphErrorKind>([
  'rate_limit',
  'token',
  'permission',
])

const DEFAULT_TARGET_STATUSES: TargetStatus[] = ['published', 'scheduled_on_fb']

const defaultSleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms))

export type DeliverCommentsDeps = {
  graph: GraphClient
  postComment: (
    graph: GraphClient,
    objectId: string,
    pageToken: string,
    input: PostCommentInput,
  ) => Promise<{ id: string }>
  targetComments?: Pick<
    TargetCommentsRepository,
    'listForTarget' | 'claimAndMark'
  >
  targets?: Pick<PublishRepository, 'update'>
  targetStatuses?: TargetStatus[]
  resolveMediaPath?: (relative: string) => string
  sleep?: (ms: number) => Promise<void>
  commentGapMs?: number
  now?: () => Date
  log?: (msg: string) => void
  statFile?: (path: string) => Promise<{ isFile(): boolean }>
}

export type DeliverCommentsInput = {
  targetId: string
  pageId: string
  fbPostId: string
  pageToken: string
  legacyRenderedComment: string | null
}

export type DeliverCommentsResult = {
  posted: number
  failed: number
  total: number
  commentWarning: string | null
  aborted: boolean
}

function toGraphError(err: unknown): GraphError {
  if (err instanceof GraphError) return err
  if (err instanceof PublishError) return err.cause
  if (
    err &&
    typeof err === 'object' &&
    ('status' in err || 'body' in err || 'networkError' in err)
  ) {
    return classifyGraphError(
      err as { status?: number; body?: unknown; networkError?: unknown },
    )
  }
  return new GraphError(
    'other',
    err instanceof Error ? err.message : String(err),
  )
}

async function resolveCommentMedia(
  row: TargetCommentRow,
  resolveMediaPath: (relative: string) => string,
  statFile: (path: string) => Promise<{ isFile(): boolean }>,
): Promise<{ mediaPath?: string; missing: boolean }> {
  if (!row.mediaId) return { missing: false }
  if (!row.mediaPath || row.mediaPath.split(/[/\\]/).includes('..')) {
    return { missing: true }
  }
  const absPath = resolveMediaPath(row.mediaPath)
  try {
    const info = await statFile(absPath)
    if (!info.isFile()) return { missing: true }
    return { mediaPath: absPath, missing: false }
  } catch {
    return { missing: true }
  }
}

export async function deliverTargetComments(
  deps: DeliverCommentsDeps,
  input: DeliverCommentsInput,
): Promise<DeliverCommentsResult> {
  const targetStatuses = deps.targetStatuses ?? DEFAULT_TARGET_STATUSES
  const resolveMediaPath = deps.resolveMediaPath ?? ((p: string) => p)
  const sleep = deps.sleep ?? defaultSleep
  const commentGapMs = deps.commentGapMs ?? DEFAULT_COMMENT_GAP_MS
  const now = deps.now ?? (() => new Date())
  const statFile = deps.statFile ?? stat

  const allRows = deps.targetComments
    ? await deps.targetComments.listForTarget(input.targetId)
    : []

  // Tương thích ngược v1: chỉ fallback khi chưa có dòng nào trong post_target_comments.
  if (!deps.targetComments || allRows.length === 0) {
    const legacy = input.legacyRenderedComment
    if (!legacy || legacy.trim() === '') {
      return {
        posted: 0,
        failed: 0,
        total: 0,
        commentWarning: null,
        aborted: false,
      }
    }
    try {
      await deps.postComment(
        deps.graph,
        input.fbPostId,
        input.pageToken,
        legacy,
      )
      return {
        posted: 1,
        failed: 0,
        total: 1,
        commentWarning: null,
        aborted: false,
      }
    } catch (err) {
      const graphErr = toGraphError(err)
      const detail = graphErr.fbMessage ?? graphErr.message
      const commentWarning = `Đã đăng 0/1 comment; 1 lỗi: ${detail}`
      if (deps.targets) {
        await deps.targets.update(input.targetId, targetStatuses, {
          commentWarning,
        })
      }
      deps.log?.(
        `target ${input.targetId} (trang ${input.pageId}) comment lỗi: ${detail}`,
      )
      return {
        posted: 0,
        failed: 1,
        total: 1,
        commentWarning,
        aborted: ABORT_ERROR_KINDS.has(graphErr.kind),
      }
    }
  }

  const targetComments = deps.targetComments
  const sorted = [...allRows].sort((a, b) => a.orderIndex - b.orderIndex)
  const activeRows = sorted.filter((r) => r.status !== 'cancelled')
  const todo = sorted.filter(
    (r) => r.status === 'pending' || r.status === 'failed',
  )
  if (todo.length === 0) {
    return {
      posted: 0,
      failed: 0,
      total: activeRows.length,
      commentWarning: null,
      aborted: false,
    }
  }

  const prePosted = activeRows.filter((r) => r.status === 'posted').length
  const hadWarningOrFailBefore = todo.some(
    (r) => r.status === 'failed' || r.errorMessage !== null,
  )

  let newlyPosted = 0
  let failedCount = 0
  const errorDetails: string[] = []
  const warnings: string[] = []
  let aborted = false
  let hasCalledApi = false

  for (const row of todo) {
    const mediaCheck = await resolveCommentMedia(
      row,
      resolveMediaPath,
      statFile,
    )
    let mediaPath = mediaCheck.mediaPath
    let missingImageWarning: string | null = null

    if (mediaCheck.missing) {
      if (row.text.trim() === '') {
        const claimed = await targetComments.claimAndMark(
          row.id,
          ['pending', 'failed'],
          {
            status: 'failed',
            postedAt: null,
            errorCode: 'missing_media',
            errorMessage: 'Thiếu file ảnh bình luận trên ổ đĩa',
          },
        )
        if (!claimed) continue
        failedCount++
        errorDetails.push('Thiếu file ảnh bình luận')
        deps.log?.(
          `target ${input.targetId} (trang ${input.pageId}) comment #${row.orderIndex} thiếu ảnh`,
        )
        continue
      }
      mediaPath = undefined
      missingImageWarning = 'Thiếu ảnh đính kèm, đã đăng phần chữ'
    }

    if (!mediaPath && !row.text.trim()) {
      const claimed = await targetComments.claimAndMark(
        row.id,
        ['pending', 'failed'],
        {
          status: 'failed',
          postedAt: null,
          errorCode: 'empty_comment',
          errorMessage: 'Bình luận rỗng',
        },
      )
      if (!claimed) continue
      failedCount++
      errorDetails.push('Bình luận rỗng')
      continue
    }

    // Chiếm trước khi gọi Graph API để job chạy song song không bao giờ đăng trùng.
    const claimed = await targetComments.claimAndMark(
      row.id,
      ['pending', 'failed'],
      {
        status: 'posted',
        postedAt: now(),
        errorCode: null,
        errorMessage: null,
      },
    )
    if (!claimed) continue

    if (hasCalledApi && commentGapMs > 0) {
      await sleep(commentGapMs)
    }
    hasCalledApi = true

    const payload: PostCommentInput = mediaPath
      ? { message: row.text, mediaPath }
      : row.text

    try {
      const res = await deps.postComment(
        deps.graph,
        input.fbPostId,
        input.pageToken,
        payload,
      )
      await targetComments.claimAndMark(row.id, ['posted'], {
        fbCommentId: res?.id || null,
        postedAt: now(),
        errorCode: missingImageWarning ? 'missing_media' : null,
        errorMessage: missingImageWarning,
      })
      newlyPosted++
      if (missingImageWarning) warnings.push(missingImageWarning)
    } catch (err) {
      const graphErr = toGraphError(err)
      const errorCode = String(graphErr.code ?? graphErr.kind)
      const errorMessage = graphErr.fbMessage ?? graphErr.message
      await targetComments.claimAndMark(row.id, ['posted'], {
        status: 'failed',
        postedAt: null,
        errorCode,
        errorMessage,
      })
      failedCount++
      errorDetails.push(errorMessage)
      deps.log?.(
        `target ${input.targetId} (trang ${input.pageId}) comment #${row.orderIndex} lỗi: ${errorMessage}`,
      )
      if (ABORT_ERROR_KINDS.has(graphErr.kind)) {
        aborted = true
        break
      }
    }
  }

  const totalPosted = prePosted + newlyPosted
  const totalActive = activeRows.length
  let commentWarning: string | null = null
  if (failedCount > 0) {
    commentWarning = `Đã đăng ${totalPosted}/${totalActive} comment; ${failedCount} lỗi: ${errorDetails.join('; ')}`
  } else if (warnings.length > 0) {
    commentWarning = warnings.join('; ')
  }

  if (deps.targets && (commentWarning !== null || hadWarningOrFailBefore)) {
    await deps.targets.update(input.targetId, targetStatuses, {
      commentWarning,
    })
  }

  return {
    posted: newlyPosted,
    failed: failedCount,
    total: totalActive,
    commentWarning,
    aborted,
  }
}
