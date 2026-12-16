export const POST_KINDS = ['text', 'link', 'photos', 'video', 'reel'] as const
export type PostKind = (typeof POST_KINDS)[number]

// `draft` và `scheduled_on_fb` chưa được Kế hoạch B tạo ra, để dành cho Kế hoạch C.
export const TARGET_STATUSES = [
  'draft',
  'queued',
  'scheduled_on_fb',
  'publishing',
  'published',
  'failed',
  'missed',
  'cancelled',
] as const
export type TargetStatus = (typeof TARGET_STATUSES)[number]

export const COMMENT_STATUSES = [
  'pending',
  'posted',
  'failed',
  'cancelled',
] as const
export type CommentStatus = (typeof COMMENT_STATUSES)[number]

export const MAX_CONTENT_LENGTH = 63206
