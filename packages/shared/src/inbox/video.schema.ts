import { z } from 'zod'
import { TARGET_STATUSES } from '../posts/post.enums'

export const VIDEO_PAGE_SIZE = 20
export const VIDEO_SOURCES = ['gemini', 'filename', 'legacy'] as const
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
  folder: z.preprocess(emptyToUndefined, z.string().optional()),
  status: z.preprocess(emptyToUndefined, z.enum(VIDEO_STATUSES).optional()),
  source: z.preprocess(emptyToUndefined, z.enum(VIDEO_SOURCES).optional()),
})
export type VideoFilters = z.infer<typeof videoFiltersSchema>

export const videoCardSchema = z.object({
  id: z.string(),
  mediaId: z.string().nullable(),
  available: z.boolean(),
  filename: z.string(),
  folder: z.string(),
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
  folders: z.array(z.string()),
  counts: z.object({
    analyzing: count,
    filename: count,
    failed: count,
  }),
})
export type VideoList = z.infer<typeof videoListSchema>
