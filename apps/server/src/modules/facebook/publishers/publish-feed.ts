import type { GraphClient } from '../graph-client'
import { lookupPermalink } from './helpers'
import { inPhase } from './publish-error'
import type { PublishInput, PublishResult } from './types'

export async function publishFeed(
  graph: GraphClient,
  input: PublishInput,
): Promise<PublishResult> {
  const body: Record<string, string> = { message: input.content }
  if (input.kind === 'link' && input.linkUrl) body.link = input.linkUrl
  const { id } = await inPhase('final', () =>
    graph.post<{ id: string }>(`/${input.pageId}/feed`, body, input.pageToken),
  )
  return {
    fbPostId: id,
    permalink: await lookupPermalink(graph, id, input.pageToken),
    commentObjectId: id,
  }
}
