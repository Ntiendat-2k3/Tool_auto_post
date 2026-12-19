import {
  type CreatePost,
  type PlannedTarget,
  type PostDraft,
  plannedTargetSchema,
  type VideoCaptionInput,
  videoCaptionResponse,
} from '@tap/shared'
import { z } from 'zod'
import { http } from '../../shared/lib/http'

export function generateVideoCaption(input: VideoCaptionInput) {
  return http('/api/caption-ai/video', {
    method: 'POST',
    json: input,
    schema: videoCaptionResponse,
  })
}
export type MediaPurpose = 'image' | 'video' | 'reel'

export const mediaUploadSchema = z.object({
  id: z.string(),
  kind: z.string(),
  width: z.number().nullable().optional(),
  height: z.number().nullable().optional(),
  durationSec: z.number().nullable().optional(),
  warnings: z.array(z.string()),
})
export type MediaUpload = z.infer<typeof mediaUploadSchema>

export function uploadMedia(
  file: File,
  purpose: MediaPurpose,
): Promise<MediaUpload> {
  const body = new FormData()
  body.append('file', file)
  return http(`/api/media?purpose=${purpose}`, {
    method: 'POST',
    body,
    schema: mediaUploadSchema,
  })
}

export function uploadCommentImage(file: File): Promise<MediaUpload> {
  return uploadMedia(file, 'image')
}

export function previewPost(draft: PostDraft): Promise<PlannedTarget[]> {
  return http('/api/posts/preview', {
    method: 'POST',
    json: draft,
    schema: z.array(plannedTargetSchema),
  })
}

export function createPost(
  body: CreatePost,
): Promise<{ postId: string; targetIds: string[] }> {
  return http('/api/posts', {
    method: 'POST',
    json: body,
    schema: z.object({ postId: z.string(), targetIds: z.array(z.string()) }),
  })
}
