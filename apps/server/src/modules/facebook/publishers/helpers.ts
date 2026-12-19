import { openAsBlob } from 'node:fs'
import { basename, extname } from 'node:path'
import type { GraphClient } from '../graph-client'
import { GraphError } from '../graph-error'
import { PublishError } from './publish-error'

const MIME: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.mov': 'video/quicktime',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
}

/**
 * Đọc file thành File có tên và kiểu MIME; lỗi fs => PublishError prepare.
 * Facebook nhận diện định dạng qua tên file trong multipart: Blob trần bị gửi
 * với tên "blob" và bị từ chối "format that we don't support".
 */
export async function readBlob(path: string): Promise<File> {
  try {
    const type = MIME[extname(path).toLowerCase()] ?? 'application/octet-stream'
    const blob = await openAsBlob(path, { type })
    return new File([blob], basename(path), { type })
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
