import type { GraphClient } from '../graph-client'
import { GraphError } from '../graph-error'
import { readBlob } from './helpers'
import { UPLOAD_TIMEOUT_MS } from './types'

export type PostCommentInput = string | { message?: string; mediaPath?: string }

export async function postComment(
  graph: GraphClient,
  objectId: string,
  pageToken: string,
  input: PostCommentInput,
): Promise<{ id: string }> {
  const message = typeof input === 'string' ? input : (input.message ?? '')
  const rawPath = typeof input === 'string' ? undefined : input.mediaPath
  const mediaPath = rawPath && rawPath.trim().length > 0 ? rawPath : undefined

  if (!mediaPath && !message.trim()) {
    throw new GraphError(
      'other',
      'Bình luận cần có nội dung chữ hoặc ảnh đính kèm',
    )
  }

  if (!mediaPath) {
    const res = await graph.post<{ id?: string }>(
      `/${objectId}/comments`,
      { message },
      pageToken,
    )
    return { id: res?.id ?? '' }
  }

  const body = new FormData()
  body.set('source', await readBlob(mediaPath))
  if (message.trim().length > 0) {
    body.set('message', message)
  }
  const res = await graph.post<{ id?: string }>(
    `/${objectId}/comments`,
    body,
    pageToken,
    { timeoutMs: UPLOAD_TIMEOUT_MS },
  )
  return { id: res?.id ?? '' }
}
