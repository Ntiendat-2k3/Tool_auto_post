import { z } from 'zod'
import { TARGET_STATUSES } from '../posts/post.enums'

export const VIDEO_PAGE_SIZE = 20
export const VIDEO_SOURCES = ['gemini', 'filename', 'manual', 'legacy'] as const
/** Nhóm trạng thái dùng cho các tab trong Kho nội dung. */
export const VIDEO_GROUPS = [
  'processing',
  'needs_caption',
  'draft',
  'scheduled',
  'published',
  'failed',
] as const
export type VideoGroup = (typeof VIDEO_GROUPS)[number]
export const VIDEO_STATUSES = [
  ...TARGET_STATUSES,
  'moving',
  'analyzing',
  'ready',
  'stored',
  'import_failed',
] as const

const emptyToUndefined = (v: unknown) => (v === '' ? undefined : v)
export const videoFiltersSchema = z.object({
  id: z.uuid().optional(),
  page: z.coerce.number().int().positive().max(100_000_000).default(1),
  q: z
    .string()
    .trim()
    .transform((v) => v || undefined)
    .optional(),
  pageId: z.preprocess(emptyToUndefined, z.string().max(100).optional()),
  group: z.preprocess(emptyToUndefined, z.enum(VIDEO_GROUPS).optional()),
})
export type VideoFilters = z.infer<typeof videoFiltersSchema>

export const videoCardSchema = z.object({
  id: z.string(),
  mediaId: z.string().nullable(),
  available: z.boolean(),
  filename: z.string(),
  folder: z.string(),
  pageId: z.string().nullable(),
  pageName: z.string().nullable(),
  caption: z.string().nullable(),
  captionSource: z.enum(VIDEO_SOURCES).nullable(),
  reason: z.string().nullable(),
  status: z.enum(VIDEO_STATUSES),
  targetId: z.string().nullable(),
  renderedContent: z.string().nullable(),
  scheduledAt: z.iso.datetime().nullable(),
  durationSec: z.number().nullable(),
  createdAt: z.iso.datetime(),
})
export type VideoCard = z.infer<typeof videoCardSchema>

const count = z.number().int().nonnegative()
export const videoListSchema = z.object({
  items: z.array(videoCardSchema).max(VIDEO_PAGE_SIZE),
  total: count,
  pages: z.array(z.object({ id: z.string(), name: z.string() })),
  /** Số video theo tab, tính trên tìm kiếm và trang nhận đang lọc. */
  counts: z.object({
    all: count,
    processing: count,
    needs_caption: count,
    draft: count,
    scheduled: count,
    published: count,
    failed: count,
  }),
})
export type VideoList = z.infer<typeof videoListSchema>

export const updateVideoCaptionSchema = z.object({
  text: z.string().trim().min(1).max(2200),
})
/** Kết quả sau khi ghi caption mới vào video và bài nháp của nó. */
export const videoCaptionResultSchema = z.object({
  caption: z.string(),
  scheduledAt: z.iso.datetime().nullable(),
  note: z.string().nullable(),
})
export type VideoCaptionResult = z.infer<typeof videoCaptionResultSchema>
