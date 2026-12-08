import type { GraphClient } from '../graph-client'
import { firstMedia, lookupPermalink, readBlob } from './helpers'
import { inPhase } from './publish-error'
import {
  type PublishInput,
  type PublishResult,
  UPLOAD_TIMEOUT_MS,
} from './types'

export async function publishPhotos(
  graph: GraphClient,
  input: PublishInput,
): Promise<PublishResult> {
  const { pageId, pageToken, media } = input
  let fbPostId: string

  if (media.length === 1) {
    const form = new FormData()
    form.set('source', await readBlob(firstMedia(input)))
    // Tài liệu Meta: `message` của /photos đã deprecated, dùng `caption`.
    form.set('caption', input.content)
    const r = await inPhase('final', () =>
      graph.post<{ id: string; post_id?: string }>(
        `/${pageId}/photos`,
        form,
        pageToken,
        { timeoutMs: UPLOAD_TIMEOUT_MS },
      ),
    )
    fbPostId = r.post_id ?? r.id
  } else {
    const ids: string[] = []
    for (const m of media) {
      const id = await inPhase('prepare', async () => {
        const form = new FormData()
        form.set('source', await readBlob(m.path))
        form.set('published', 'false')
        const r = await graph.post<{ id: string }>(
          `/${pageId}/photos`,
          form,
          pageToken,
          { timeoutMs: UPLOAD_TIMEOUT_MS },
        )
        return r.id
      })
      ids.push(id)
    }
    const body: Record<string, string> = { message: input.content }
    ids.forEach((id, i) => {
      body[`attached_media[${i}]`] = JSON.stringify({ media_fbid: id })
    })
    const r = await inPhase('final', () =>
      graph.post<{ id: string }>(`/${pageId}/feed`, body, pageToken),
    )
    fbPostId = r.id
  }

  return {
    fbPostId,
    permalink: await lookupPermalink(graph, fbPostId, pageToken),
    commentObjectId: fbPostId,
  }
}
