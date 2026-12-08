import type { GraphClient } from '../graph-client'

export async function postComment(
  graph: GraphClient,
  objectId: string,
  pageToken: string,
  message: string,
): Promise<void> {
  await graph.post(`/${objectId}/comments`, { message }, pageToken)
}
