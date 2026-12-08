import type { PostKind } from '@tap/shared'
import type { GraphClient } from '../graph-client'
import {
  firstMedia,
  lookupPermalink,
  readBlob,
  videoPermalink,
} from './helpers'
import { inPhase, PublishError } from './publish-error'
import { publishReel } from './publish-reel'
import { type PublishInput, UPLOAD_TIMEOUT_MS } from './types'

/**
 * Các loại bài hẹn giờ được trên Facebook và khoảng hẹn tối đa (ngày).
 *
 * PHỎNG ĐOÁN THEO TÀI LIỆU META, CHƯA KIỂM CHỨNG THẬT (không có kết quả spike):
 * - text/link: POST /{page}/feed với published=false + scheduled_publish_time
 *   (10 phút..30 ngày) — Pages API "Posts".
 * - photos: ảnh upload published=false + temporary=true ("If the photo is used in a
 *   scheduled post, temporary=true must be used"), rồi /{page}/feed với attached_media +
 *   published=false + scheduled_publish_time + unpublished_content_type=SCHEDULED — Page Photos.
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

/**
 * Giờ hẹn không còn trong khoảng Facebook nhận (đã sát giờ sau khi upload lâu, hoặc
 * Facebook từ chối giờ hẹn). Chưa có bài hẹn nào trên Facebook: target đăng kiểu `tool`.
 */
export class ScheduleWindowError extends Error {
  constructor(message = 'Giờ hẹn không còn trong khoảng Facebook cho phép') {
    super(message)
    this.name = 'ScheduleWindowError'
  }
}

const unix = (d: Date) => String(Math.floor(d.getTime() / 1000))

/** Facebook từ chối giờ hẹn (vd. "scheduled publish time is invalid"). */
function isScheduleTimeRejection(e: unknown): e is PublishError {
  if (!(e instanceof PublishError) || e.phase !== 'final') return false
  const c = e.cause
  return (
    c.kind === 'other' && /schedul/i.test(`${c.fbMessage ?? ''} ${c.message}`)
  )
}

/** Xoá (best effort) ảnh đã upload khi không tạo được bài. */
async function discardPhotos(graph: GraphClient, ids: string[], token: string) {
  for (const id of ids) await graph.delete(`/${id}`, token).catch(() => {})
}

/** Đẩy bài lên Facebook ở trạng thái hẹn giờ; Facebook tự đăng lúc `at`. */
export async function scheduleOnFb(
  graph: GraphClient,
  input: PublishInput & { at: Date },
  opts: { now?: () => number } = {},
): Promise<{ fbPostId: string; permalink: string | null }> {
  if (FB_SCHEDULE_MAX_DAYS[input.kind] === undefined)
    throw new UnsupportedScheduleError(input.kind)
  const now = opts.now ?? Date.now
  const { pageId, pageToken, at } = input
  const when = unix(at)
  /** Kiểm tra lại ngay trước lời gọi hẹn giờ (upload có thể đã mất nhiều phút). */
  const assertLead = () => {
    if (at.getTime() - now() <= FB_SCHEDULE_MIN_LEAD_MS)
      throw new ScheduleWindowError()
  }
  const final = async <T>(fn: () => Promise<T>): Promise<T> => {
    assertLead()
    try {
      return await inPhase('final', fn)
    } catch (e) {
      if (isScheduleTimeRejection(e))
        throw new ScheduleWindowError(
          `Facebook từ chối giờ hẹn: ${e.cause.fbMessage ?? e.message}`,
        )
      throw e
    }
  }

  if (input.kind === 'video') {
    const form = new FormData()
    form.set('source', await readBlob(firstMedia(input)))
    form.set('description', input.content)
    form.set('published', 'false')
    form.set('scheduled_publish_time', when)
    const r = await final(() =>
      graph.post<{ id: string }>(`/${pageId}/videos`, form, pageToken, {
        host: 'graph-video',
        timeoutMs: UPLOAD_TIMEOUT_MS,
      }),
    )
    return { fbPostId: r.id, permalink: videoPermalink(r.id) }
  }

  if (input.kind === 'reel') {
    try {
      const r = await publishReel(graph, input, {
        scheduledPublishTime: Number(when),
        beforeFinish: assertLead,
      })
      return { fbPostId: r.fbPostId, permalink: r.permalink }
    } catch (e) {
      if (isScheduleTimeRejection(e))
        throw new ScheduleWindowError(
          `Facebook từ chối giờ hẹn: ${e.cause.fbMessage ?? e.message}`,
        )
      throw e
    }
  }

  const body: Record<string, string> = {
    message: input.content,
    published: 'false',
    scheduled_publish_time: when,
  }
  if (input.kind === 'link' && input.linkUrl) body.link = input.linkUrl
  const photoIds: string[] = []
  if (input.kind === 'photos') {
    // Ảnh là đính kèm tạm, KHÔNG hẹn giờ riêng: chỉ bài /feed mang giờ hẹn, nên ảnh
    // sót lại khi lỗi không tự lên trang.
    body.unpublished_content_type = 'SCHEDULED'
    try {
      for (const m of input.media) {
        const id = await inPhase('prepare', async () => {
          const form = new FormData()
          form.set('source', await readBlob(m.path))
          form.set('published', 'false')
          form.set('temporary', 'true')
          const r = await graph.post<{ id: string }>(
            `/${pageId}/photos`,
            form,
            pageToken,
            { timeoutMs: UPLOAD_TIMEOUT_MS },
          )
          return r.id
        })
        photoIds.push(id)
      }
    } catch (e) {
      await discardPhotos(graph, photoIds, pageToken)
      throw e
    }
    photoIds.forEach((id, i) => {
      body[`attached_media[${i}]`] = JSON.stringify({ media_fbid: id })
    })
  }
  let id: string
  try {
    ;({ id } = await final(() =>
      graph.post<{ id: string }>(`/${pageId}/feed`, body, pageToken),
    ))
  } catch (e) {
    // Hết khung giờ hoặc Facebook từ chối giờ hẹn: chưa có bài nào, dọn ảnh tạm.
    if (e instanceof ScheduleWindowError)
      await discardPhotos(graph, photoIds, pageToken)
    throw e
  }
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
