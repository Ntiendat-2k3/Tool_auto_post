import type { GraphClient } from '../graph-client'
import { GraphError } from '../graph-error'
export async function fetchPageAbout(
  graph: Pick<GraphClient, 'get'>,
  fbPageId: string,
  pageToken: string,
): Promise<string | null> {
  try {
    const res = await graph.get<{ about?: string }>(
      `/${fbPageId}`,
      { fields: 'about' },
      pageToken,
    )
    return typeof res.about === 'string' ? res.about : ''
  } catch (error) {
    if (error instanceof GraphError && error.kind === 'permission') return null
    throw error
  }
}
export async function updatePageAbout(
  graph: Pick<GraphClient, 'post'>,
  fbPageId: string,
  pageToken: string,
  about: string,
) {
  const result = await graph.post<{ success: boolean } | boolean>(
    `/${fbPageId}`,
    { about },
    pageToken,
  )
  if (result !== true && (result === false || result.success !== true))
    throw new GraphError('other', 'Không thể cập nhật tiểu sử')
}
