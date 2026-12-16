import type { CommentDraftItem } from '@tap/shared'
import type { TargetCommentsRepository } from './target-comments.repository'

export function filterNonEmptyComments(
  comments?: CommentDraftItem[],
): CommentDraftItem[] {
  return (comments ?? []).filter(
    (c) => c.text.trim() !== '' || Boolean(c.mediaId),
  )
}

export async function syncTargetComments(
  targetComments: Pick<TargetCommentsRepository, 'replacePending'> | undefined,
  targetId: string,
  normalizedComments: CommentDraftItem[] | undefined,
  legacyRenderedComment: string | null | undefined,
): Promise<void> {
  if (!targetComments) return
  if (normalizedComments !== undefined) {
    await targetComments.replacePending(
      targetId,
      normalizedComments.map((c) => ({
        text: c.text,
        mediaId: c.mediaId ?? null,
      })),
    )
    return
  }
  if (legacyRenderedComment !== undefined) {
    await targetComments.replacePending(
      targetId,
      legacyRenderedComment && legacyRenderedComment.trim() !== ''
        ? [{ text: legacyRenderedComment, mediaId: null }]
        : [],
    )
  }
}
