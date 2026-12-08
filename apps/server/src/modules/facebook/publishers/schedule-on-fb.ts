import type { PostKind } from '@tap/shared'
import type { GraphClient } from '../graph-client'
import {
  firstMedia,
  lookupPermalink,
  readBlob,
  videoPermalink,
} from './helpers'
import { inPhase } from './publish-error'
import { publishReel } from './publish-reel'
import { type PublishInput, UPLOAD_TIMEOUT_MS } from './types'

/**
 * Các loại bài hẹn giờ được trên Facebook và khoảng hẹn tối đa (ngày).
 *
 * PHỎNG ĐOÁN THEO TÀI LIỆU META, CHƯA KIỂM CHỨNG THẬT (không có kết quả spike):
 * - text/link: POST /{page}/feed với published=false + scheduled_publish_time
 *   (10 phút..30 ngày) — Pages API "Posts".
 * - photos: ảnh upload published=false + scheduled_publish_time +
 *   unpublished_content_type=SCHEDULED, rồi /{page}/feed với attached_media — Page Photos.
 * - video: POST /{page}/videos với published=false + scheduled_publish_time — Page Videos.
 * - reel: bước finish của /{page}/video_reels với video_state=SCHEDULED +
 *   scheduled_publish_time, tối đa 29 ngày — Reels Publishing API.
 * Loại không có trong bảng ⇒ `UnsupportedScheduleError`, target đăng theo kiểu `tool`.
 */
export const FB_SCHEDULE_MAX_DAYS: Partial<Record<PostKind, number>> = {
  text: 30,
  link: 30,
  photos: 30,
  video: 30,
  reel: 29,
}

/** Facebook chỉ nhận giờ hẹn cách hiện tại hơn 10 phút. */
export const FB_SCHEDULE_MIN_LEAD_MS = 10 * 60_000

/** Comment đầu bài đăng sau giờ Facebook tự đăng 2 phút; kiểm tra đã lên sau 5 phút. */
export const FB_COMMENT_DELAY_MS = 2 * 60_000
export const FB_CONFIRM_DELAY_MS = 5 * 60_000

export class UnsupportedScheduleError extends Error {
  constructor(kind: PostKind) {
    super(`Facebook không hẹn giờ được loại bài "${kind}"`)
    this.name = 'UnsupportedScheduleError'
  }
}

const unix = (d: Date) => String(Math.floor(d.getTime() / 1000))

/** Đẩy bài lên Facebook ở trạng thái hẹn giờ; Facebook tự đăng lúc `at`. */
export async function scheduleOnFb(
  graph: GraphClient,
  input: PublishInput & { at: Date },
): Promise<{ fbPostId: string; permalink: string | null }> {
  if (FB_SCHEDULE_MAX_DAYS[input.kind] === undefined)
    throw new UnsupportedScheduleError(input.kind)
  const { pageId, pageToken, at } = input
  const when = unix(at)

  if (input.kind === 'video') {
    const form = new FormData()
    form.set('source', await readBlob(firstMedia(input)))
    form.set('description', input.content)
    form.set('published', 'false')
    form.set('scheduled_publish_time', when)
    const r = await inPhase('final', () =>
      graph.post<{ id: string }>(`/${pageId}/videos`, form, pageToken, {
        host: 'graph-video',
        timeoutMs: UPLOAD_TIMEOUT_MS,
      }),
    )
    return { fbPostId: r.id, permalink: videoPermalink(r.id) }
  }

  if (input.kind === 'reel') {
    const r = await publishReel(graph, input, {
      scheduledPublishTime: Number(when),
    })
    return { fbPostId: r.fbPostId, permalink: r.permalink }
  }

  const body: Record<string, string> = {
    message: input.content,
    published: 'false',
    scheduled_publish_time: when,
  }
  if (input.kind === 'link' && input.linkUrl) body.link = input.linkUrl
  if (input.kind === 'photos') {
    const ids: string[] = []
    for (const m of input.media) {
      const id = await inPhase('prepare', async () => {
        const form = new FormData()
        form.set('source', await readBlob(m.path))
        form.set('published', 'false')
        form.set('scheduled_publish_time', when)
        form.set('unpublished_content_type', 'SCHEDULED')
        const r = await graph.post<{ id: string }>(
          `/${pageId}/photos`,
          form,
          pageToken,
          { timeoutMs: UPLOAD_TIMEOUT_MS },
        )
        return r.id
      })
      ids.push(id)
    }
    ids.forEach((id, i) => {
      body[`attached_media[${i}]`] = JSON.stringify({ media_fbid: id })
    })
  }
  const { id } = await inPhase('final', () =>
    graph.post<{ id: string }>(`/${pageId}/feed`, body, pageToken),
  )
  return {
    fbPostId: id,
    permalink: await lookupPermalink(graph, id, pageToken),
  }
}

/** Loại bài mà fb id là video (sửa bằng `description` thay vì `message`). */
const isVideoKind = (kind?: PostKind) => kind === 'video' || kind === 'reel'

/** Sửa bài đã hẹn: POST /{id} với nội dung và/hoặc giờ hẹn mới. */
export async function updateScheduled(
  graph: GraphClient,
  fbPostId: string,
  token: string,
  patch: { message?: string; at?: Date; kind?: PostKind },
): Promise<void> {
  const body: Record<string, string> = {}
  if (patch.message !== undefined)
    body[isVideoKind(patch.kind) ? 'description' : 'message'] = patch.message
  if (patch.at) body.scheduled_publish_time = unix(patch.at)
  if (Object.keys(body).length === 0) return
  await graph.post(`/${fbPostId}`, body, token)
}

/** Xoá bài đã hẹn: DELETE /{id}. */
export async function deleteScheduled(
  graph: GraphClient,
  fbPostId: string,
  token: string,
): Promise<void> {
  await graph.delete(`/${fbPostId}`, token)
}
