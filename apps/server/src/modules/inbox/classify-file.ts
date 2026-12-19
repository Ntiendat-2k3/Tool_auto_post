import { extname } from 'node:path'
import type { Mp4Info } from '../media/mp4-info'

export type InboxKind = 'reel' | 'video'

const MIME_BY_EXT: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.mov': 'video/quicktime',
}

export function mimeFromPath(path: string): string {
  return MIME_BY_EXT[extname(path).toLowerCase()] ?? ''
}

export function classifyFile(
  path: string,
  mime: string,
  info: Mp4Info | null,
): InboxKind | null {
  const m = mimeFromPath(path)
  if (
    !m ||
    (mime && mime !== m) ||
    !info ||
    info.width <= 0 ||
    info.height <= 0
  )
    return null
  if (m === 'video/quicktime') return 'video'
  if (m !== 'video/mp4') return null

  const target = 16 / 9
  const vertical = Math.abs(info.height / info.width - target) / target <= 0.01
  if (vertical && info.durationSec >= 3 && info.durationSec <= 90) return 'reel'
  return 'video'
}
