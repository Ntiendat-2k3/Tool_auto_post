import type { GraphClient } from '../graph-client'
import { firstMedia, readBlob, videoPermalink } from './helpers'
import { inPhase } from './publish-error'
import {
  type PublishInput,
  type PublishResult,
  UPLOAD_TIMEOUT_MS,
} from './types'

export async function publishVideo(
  graph: GraphClient,
  input: PublishInput,
): Promise<PublishResult> {
  const form = new FormData()
  form.set('source', await readBlob(firstMedia(input)))
  form.set('description', input.content)
  const r = await inPhase('final', () =>
    graph.post<{ id: string }>(
      `/${input.pageId}/videos`,
      form,
      input.pageToken,
      {
        host: 'graph-video',
        timeoutMs: UPLOAD_TIMEOUT_MS,
      },
    ),
  )
  return {
    fbPostId: r.id,
    permalink: videoPermalink(r.id),
    commentObjectId: r.id,
  }
}
