import { z } from 'zod'
import {
  COMMENT_STATUSES,
  MAX_CONTENT_LENGTH,
  POST_KINDS,
  TARGET_STATUSES,
} from './post.enums'

const scheduleSchema = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('now') }),
  z.object({ mode: z.literal('at'), at: z.iso.datetime() }),
  z.object({ mode: z.literal('slots') }),
])

export const commentDraftItemSchema = z.object({
  text: z.string().max(8000),
  mediaId: z.string().uuid().nullable().optional(),
})
export type CommentDraftItem = z.infer<typeof commentDraftItemSchema>

export const renderedCommentItemSchema = z.object({
  text: z.string().max(8000),
  mediaId: z.string().uuid().nullable().optional(),
  mediaUrl: z.string().nullable().optional(),
})
export type RenderedCommentItem = z.infer<typeof renderedCommentItemSchema>

export const postDraftSchema = z
  .object({
    kind: z.enum(POST_KINDS),
    content: z.string(),
    linkUrl: z.string().optional(),
    firstComment: z.string().nullable().optional(),
    comments: z.array(commentDraftItemSchema).max(20).optional(),
    mediaIds: z.array(z.string()),
    /** Mỗi trang một chủ đề riêng: mỗi bài chỉ đăng lên đúng một trang. */
    pageIds: z.array(z.string()).length(1, 'Mỗi bài chỉ đăng lên một trang'),
    schedule: scheduleSchema,
  })
  .superRefine((p, ctx) => {
    const fail = (path: string, message: string) =>
      ctx.addIssue({ code: 'custom', path: [path], message })
    // Bài text/link có thể để trống nội dung/linkUrl để lấy từ kho; service kiểm sau khi điền.
    if (
      p.kind === 'photos' &&
      (p.mediaIds.length < 1 || p.mediaIds.length > 10)
    ) {
      fail('mediaIds', 'Bài ảnh cần 1-10 ảnh')
    }
    if ((p.kind === 'video' || p.kind === 'reel') && p.mediaIds.length !== 1) {
      fail('mediaIds', 'Bài video/reel cần đúng 1 media')
    }
  })
export type PostDraft = z.infer<typeof postDraftSchema>

export const plannedTargetSchema = z.object({
  pageId: z.string(),
  scheduledAt: z.iso.datetime(),
  renderedContent: z.string().max(MAX_CONTENT_LENGTH),
  renderedComment: z.string().nullable(),
  renderedComments: z.array(renderedCommentItemSchema).optional(),
  /** Id các mục kho đã dùng điền target này; create tăng used_round cho chúng. */
  poolItemIds: z.array(z.string()).optional(),
  /** Link lấy từ kho (bài link không nhập linkUrl); cùng giá trị ở mọi target. */
  linkUrl: z.string().optional(),
})
export type PlannedTarget = z.infer<typeof plannedTargetSchema>

// Không dùng .extend vì postDraftSchema đã có refine; ghép bằng intersection.
export const createPostSchema = postDraftSchema.and(
  z.object({ targets: z.array(plannedTargetSchema) }),
)
export type CreatePost = z.infer<typeof createPostSchema>

export const targetCommentDto = z.object({
  id: z.string(),
  targetId: z.string(),
  orderIndex: z.number().int(),
  text: z.string(),
  mediaId: z.string().nullable(),
  mediaUrl: z.string().nullable(),
  status: z.enum(COMMENT_STATUSES),
  fbCommentId: z.string().nullable(),
  postedAt: z.iso.datetime().nullable(),
  errorCode: z.string().nullable(),
  errorMessage: z.string().nullable(),
})
export type TargetCommentDto = z.infer<typeof targetCommentDto>

export const targetDto = z.object({
  id: z.string(),
  postId: z.string(),
  pageId: z.string(),
  pageName: z.string(),
  kind: z.enum(POST_KINDS),
  scheduledAt: z.iso.datetime(),
  originalScheduledAt: z.iso.datetime(),
  status: z.enum(TARGET_STATUSES),
  attempts: z.number().int(),
  renderedContent: z.string(),
  renderedComment: z.string().nullable(),
  comments: z.array(targetCommentDto).optional(),
  fbPostId: z.string().nullable(),
  permalink: z.string().nullable(),
  errorCode: z.string().nullable(),
  errorMessage: z.string().nullable(),
  commentWarning: z.string().nullable(),
  publishedAt: z.iso.datetime().nullable(),
  /** Ghi chú hệ thống, vd `fb_schedule_unsupported` (Facebook không cho hẹn loại bài này). */
  note: z.string().nullable(),
  /** Tên tài khoản Facebook đã đăng (hoặc hẹn) bài, nếu biết. */
  publishedByName: z.string().nullable().optional(),
})
export type TargetDto = z.infer<typeof targetDto>

export const updateTargetSchema = z.object({
  scheduledAt: z.iso.datetime().optional(),
  renderedContent: z.string().max(MAX_CONTENT_LENGTH).optional(),
  renderedComment: z.string().nullable().optional(),
  comments: z.array(commentDraftItemSchema).max(20).optional(),
})
export type UpdateTarget = z.infer<typeof updateTargetSchema>

export const backfillCommentsBody = z
  .object({
    targetIds: z.array(z.string().min(1)).min(1).max(200),
    mode: z.enum(['use_page_config', 'manual']).default('use_page_config'),
    onlyIfEmpty: z.boolean().default(true),
    comments: z.array(commentDraftItemSchema).max(20).optional(),
  })
  .superRefine((body, ctx) => {
    if (body.mode !== 'manual') return
    if (!body.comments || body.comments.length === 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['comments'],
        message: 'Cần ít nhất 1 comment khi chọn nhập thủ công',
      })
      return
    }
    body.comments.forEach((item, index) => {
      if (item.text.trim() === '' && !item.mediaId) {
        ctx.addIssue({
          code: 'custom',
          path: ['comments', index],
          message: 'Mỗi comment cần có nội dung chữ hoặc ảnh đính kèm',
        })
      }
    })
  })
export type BackfillCommentsBody = z.infer<typeof backfillCommentsBody>
