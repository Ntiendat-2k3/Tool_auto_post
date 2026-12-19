import { stat } from 'node:fs/promises'
import { type FSWatcher, watch } from 'chokidar'
import { describeError } from '../lib/describe-error'
import type { InboxService } from '../modules/inbox/inbox.service'
import { isVideo } from '../modules/inbox/video-library'

const PARKED_DIR = /[\\/]_(trung|loi|bo_qua)([\\/]|$)/

export const INBOX_SCAN_INTERVAL_MS = 5 * 60_000
/** File phải không đổi trong ngần này thời gian mới được nhập (khớp awaitWriteFinish). */
export const INBOX_STABLE_MS = 5_000

/**
 * Theo dõi thư mục nhập bằng chokidar và quét lại toàn bộ mỗi 5 phút để dự phòng.
 * Mọi file đi qua một hàng đợi nên được nhập tuần tự, từng file một.
 */
export function startInboxWatcher(deps: {
  service: InboxService
  log: (msg: string) => void
  now?: () => number
}) {
  const { service, log } = deps
  const now = deps.now ?? Date.now
  let watcher: FSWatcher | undefined
  let watchedDir: string | undefined
  let chain: Promise<unknown> = Promise.resolve()
  let stopped = false

  const queued = new Set<string>()
  const enqueue = (file: string) => {
    if (!isVideo(file) || queued.has(file)) return
    queued.add(file)
    chain = chain
      .then(async () => {
        // Khi AI đang xử lý, người dùng có thể thả tiếp file cùng tên.
        queued.delete(file)
        if ((await stat(file).catch(() => null))?.isFile())
          await service.ingest(file)
      })
      .catch((err) =>
        console.error('[inbox] nhập file lỗi:', describeError(err)),
      )
  }

  async function ensureWatching() {
    const dir = await service.inboxRoot()
    if (watchedDir === dir) return
    await watcher?.close()
    watchedDir = dir
    watcher = watch(dir, {
      // Thư mục chứa file đã chuyển đi không phải thư mục trang/nhóm.
      ignored: (p, info) =>
        PARKED_DIR.test(p) ||
        p.endsWith('.inbox-part') ||
        (info?.isFile() === true && !isVideo(p)),
      ignoreInitial: true,
      followSymlinks: false,
      awaitWriteFinish: { stabilityThreshold: INBOX_STABLE_MS },
    })
    watcher.on('add', enqueue)
    watcher.on('change', enqueue)
    watcher.on('error', (err) =>
      console.error('[inbox] theo dõi lỗi:', describeError(err)),
    )
  }

  async function scan() {
    if (stopped) return
    try {
      await service.syncFolders()
      await ensureWatching()
      chain = chain
        .then(() => service.resume())
        .catch((err) =>
          console.error('[inbox] khôi phục lỗi:', describeError(err)),
        )
      for (const file of await service.pendingFiles()) {
        // File đang được chép dở (mới ghi gần đây) thì để lần sau / chokidar lo.
        const s = await stat(file).catch(() => null)
        if (s && now() - s.mtimeMs >= INBOX_STABLE_MS) enqueue(file)
      }
    } catch (err) {
      console.error('[inbox] quét lỗi:', describeError(err))
    }
  }

  void scan()
  const timer = setInterval(() => void scan(), INBOX_SCAN_INTERVAL_MS)
  log('theo dõi thư mục nhập')
  return {
    async stop() {
      stopped = true
      clearInterval(timer)
      await watcher?.close()
      await chain
    },
  }
}
