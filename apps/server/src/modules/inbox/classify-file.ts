import { extname } from 'node:path'
import type { Mp4Info } from '../media/mp4-info'

export type InboxKind = 'reel' | 'video' | 'photos'

const MIME_BY_EXT: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.mov': 'video/quicktime',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
}

export function mimeFromPath(path: string): string {
  return MIME_BY_EXT[extname(path).toLowerCase()] ?? ''
}

/**
 * mp4 dọc 9:16 dài 3-90 giây là reel; mp4/mov khác là video; jpg/png/webp là photos;
 * còn lại null (bị bỏ qua).
 */
export function classifyFile(
  path: string,
  mime: string,
  info: Mp4Info | null,
): InboxKind | null {
  const m = mime || mimeFromPath(path)
  if (m === 'image/jpeg' || m === 'image/png' || m === 'image/webp')
    return 'photos'
  if (m === 'video/quicktime') return 'video'
  if (m !== 'video/mp4') return null
  if (info && info.width > 0) {
    const target = 16 / 9
    const vertical =
      Math.abs(info.height / info.width - target) / target <= 0.01
    if (vertical && info.durationSec >= 3 && info.durationSec <= 90)
      return 'reel'
  }
  return 'video'
}
