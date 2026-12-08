import type { PostKind } from '@tap/shared'

export type PublishInput = {
  pageId: string
  pageToken: string
  kind: PostKind
  content: string
  linkUrl?: string
  media: { path: string; mime: string }[]
}

export type PublishResult = {
  fbPostId: string
  permalink: string | null
  commentObjectId: string
}

/** Upload FormData lớn: 60 phút (< 2 giờ hết hạn job pg-boss). */
export const UPLOAD_TIMEOUT_MS = 60 * 60_000

export type PublishOpts = {
  sleep?: (ms: number) => Promise<void>
  now?: () => number
  /** Reel hẹn giờ trên Facebook: Unix giây. Bỏ trống = đăng ngay. */
  scheduledPublishTime?: number
  /** Gọi ngay trước bước finish (ném lỗi để dừng, vd. giờ hẹn đã quá sát). */
  beforeFinish?: () => void
}
