import { describeError } from '../lib/describe-error'
import type { RaiseAlert } from '../modules/alerts/raise-alert'
import type { GraphClient } from '../modules/facebook/graph-client'
import { FB_CONFIRM_DELAY_MS } from '../modules/facebook/publishers'
import type { PublishRepository } from '../modules/posts/publish.repository'

const SKEW_MS = 30_000
const RECHECK_MS = 10 * 60_000
/** Số lần kiểm tra lại tối đa (sau lần đầu) trước khi tạo cảnh báo. */
export const MAX_CONFIRM_RECHECKS = 6
export const FB_PUBLISH_UNCONFIRMED = 'fb_publish_unconfirmed'

/** Node Video trả permalink_url tương đối (vd. "/reel/123"): đổi thành link đầy đủ. */
function absoluteLink(url: string): string {
  return url.startsWith('/') ? `https://www.facebook.com${url}` : url
}

type PostState = {
  is_published?: boolean
  published?: boolean
  permalink_url?: string
}

/**
 * Kiểm tra bài hẹn trên Facebook đã lên chưa. Đã lên ⇒ `published`
 * (published_at = scheduled_at). Chưa ⇒ thử lại sau 10 phút, hết lượt thì cảnh báo.
 */
export function createConfirmFbPublishedHandler(deps: {
  targets: Pick<PublishRepository, 'getTarget' | 'update'>
  pages: { getPageToken(id: string): Promise<string> }
  graph: GraphClient
  confirmAgain: (targetId: string, at: Date, attempt: number) => Promise<void>
  raiseAlert: RaiseAlert
  now: () => Date
  log: (msg: string) => void
}) {
  const { targets, graph, now, log } = deps

  return async function handle(job: {
    targetId: string
    attempt?: number
  }): Promise<void> {
    const attempt = job.attempt ?? 1
    const t = await targets.getTarget(job.targetId)
    if (t?.status !== 'scheduled_on_fb' || !t.fbPostId) return
    const t0 = now()
    // Giờ đăng đã đổi về sau: job mới sẽ lo.
    if (t.scheduledAt.getTime() + FB_CONFIRM_DELAY_MS > t0.getTime() + SKEW_MS)
      return

    // Node Post có `is_published`; node Video (video/reel) có `published`.
    const isVideo = t.kind === 'video' || t.kind === 'reel'
    let state: PostState = {}
    try {
      const token = await deps.pages.getPageToken(t.pageId)
      state = await graph.get<PostState>(
        `/${t.fbPostId}`,
        {
          fields: isVideo
            ? 'published,permalink_url'
            : 'is_published,permalink_url',
        },
        token,
      )
    } catch (err) {
      log(`target ${t.id} kiểm tra đã lên lỗi: ${describeError(err)}`)
    }

    if (state.is_published === true || state.published === true) {
      await targets.update(t.id, ['scheduled_on_fb'], {
        status: 'published',
        publishedAt: t.scheduledAt,
        ...(state.permalink_url
          ? { permalink: absoluteLink(state.permalink_url) }
          : {}),
      })
      log(`target ${t.id} (trang ${t.pageId}) Facebook đã đăng`)
      return
    }
    if (attempt <= MAX_CONFIRM_RECHECKS) {
      await deps.confirmAgain(
        t.id,
        new Date(t0.getTime() + RECHECK_MS),
        attempt + 1,
      )
      return
    }
    await deps.raiseAlert({
      code: FB_PUBLISH_UNCONFIRMED,
      scope: t.id,
      severity: 'minor',
      message: 'Bài hẹn trên Facebook chưa xác nhận đã lên sau giờ đăng',
      fixHint: 'Mở trang Facebook kiểm tra bài đã hẹn',
    })
    log(`target ${t.id} chưa xác nhận đã lên, tạo cảnh báo`)
  }
}
