import type { Mp4Info } from './mp4-info'

export type MediaPurpose = 'image' | 'video' | 'reel'

export const MB = 1024 * 1024
export const GB = 1024 * MB

const RULES: Record<
  MediaPurpose,
  { mimes: string[]; maxSize: number; label: string }
> = {
  image: {
    mimes: ['image/jpeg', 'image/png', 'image/webp'],
    maxSize: 10 * MB,
    label: 'ảnh jpg/png/webp tối đa 10 MB',
  },
  video: {
    mimes: ['video/mp4', 'video/quicktime'],
    maxSize: GB,
    label: 'video mp4/mov tối đa 1 GB',
  },
  reel: {
    mimes: ['video/mp4'],
    maxSize: GB,
    label: 'Reels mp4 tối đa 1 GB',
  },
}

const EXT_BY_MIME: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
}

export function isPurpose(v: unknown): v is MediaPurpose {
  return v === 'image' || v === 'video' || v === 'reel'
}

export function maxSizeFor(purpose: MediaPurpose): number {
  return RULES[purpose].maxSize
}

export function extForMime(mime: string): string {
  return EXT_BY_MIME[mime] ?? 'bin'
}

export function kindFor(purpose: MediaPurpose): 'image' | 'video' {
  return purpose === 'image' ? 'image' : 'video'
}

export type MediaCheck = { ok: boolean; error?: string; warnings: string[] }

export function checkMedia(
  input: { mime: string; size: number; info: Mp4Info | null },
  purpose: MediaPurpose,
): MediaCheck {
  const rule = RULES[purpose]
  if (!rule.mimes.includes(input.mime)) {
    return {
      ok: false,
      error: `Định dạng ${input.mime || 'không rõ'} không được hỗ trợ (${rule.label})`,
      warnings: [],
    }
  }
  if (input.size > rule.maxSize) {
    return { ok: false, error: `File quá lớn (${rule.label})`, warnings: [] }
  }
  const warnings: string[] = []
  if (purpose !== 'image') {
    if (!input.info) {
      warnings.push(
        'Không đọc được thông tin video, bỏ qua kiểm tra kích thước và thời lượng',
      )
    } else if (purpose === 'reel') {
      const { durationSec, width, height } = input.info
      if (durationSec < 3 || durationSec > 90) {
        return {
          ok: false,
          error: 'Reels phải dài từ 3 đến 90 giây',
          warnings: [],
        }
      }
      const target = 16 / 9
      if (width <= 0 || Math.abs(height / width - target) / target > 0.01) {
        return {
          ok: false,
          error: 'Reels phải là video dọc 9:16',
          warnings: [],
        }
      }
    }
  }
  return { ok: true, warnings }
}
