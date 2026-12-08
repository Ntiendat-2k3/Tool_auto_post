import { openAsBlob } from 'node:fs'
import type { GraphClient } from '../graph-client'
import { GraphError } from '../graph-error'
import { PublishError } from './publish-error'

/** Đọc file thành Blob; lỗi fs => PublishError prepare. */
export async function readBlob(path: string): Promise<Blob> {
  try {
    return await openAsBlob(path)
  } catch (e) {
    throw new PublishError(
      'prepare',
      new GraphError('other', e instanceof Error ? e.message : String(e)),
    )
  }
}

/** Lấy permalink; lỗi => null, không bao giờ ném. */
export async function lookupPermalink(
  graph: GraphClient,
  objectId: string,
  token: string,
): Promise<string | null> {
  try {
    const r = await graph.get<{ permalink_url?: string }>(
      `/${objectId}`,
      { fields: 'permalink_url' },
      token,
    )
    return r.permalink_url ?? null
  } catch {
    return null
  }
}

export function firstMedia(input: { media: { path: string }[] }): string {
  const m = input.media[0]
  if (!m)
    throw new PublishError(
      'prepare',
      new GraphError('other', 'Thiếu file media'),
    )
  return m.path
}

export const videoPermalink = (videoId: string) =>
  `https://www.facebook.com/${videoId}`
