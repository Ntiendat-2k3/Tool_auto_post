import type { MediaCleanup } from '../modules/media/cleanup'

/** Cron 04:30 hằng ngày (múi giờ Asia/Ho_Chi_Minh). */
export const MEDIA_CLEANUP_CRON = '30 4 * * *'

export async function mediaCleanup(deps: {
  cleanup: Pick<MediaCleanup, 'runScheduled'>
  log: (msg: string) => void
}) {
  const r = await deps.cleanup.runScheduled()
  if (r && r.deleted > 0)
    deps.log(`đã dọn ${r.deleted} file, giải phóng ${r.freedBytes} byte`)
  return r
}
