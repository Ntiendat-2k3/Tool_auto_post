import { stat, unlink } from 'node:fs/promises'
import { resolve } from 'node:path'
import { and, eq, isNotNull } from 'drizzle-orm'
import type { createDb } from '../../db/client'
import { media, postTargets } from '../../db/schema'

const DAY_MS = 24 * 60 * 60_000
const DONE = new Set(['published', 'cancelled'])

/** Một media còn file, kèm trạng thái mọi target của bài chứa nó. */
export type CleanupCandidate = {
  mediaId: string
  path: string
  statuses: string[]
  /** Lần đăng cuối = published_at lớn nhất trong các target của bài. */
  lastPublishedAt: Date | null
  /** updated_at lớn nhất của các target; làm mốc tuổi khi bài chỉ có target đã huỷ. */
  lastUpdatedAt?: Date | null
}

export type CleanupRepo = {
  candidates(): Promise<CleanupCandidate[]>
  markDeleted(mediaId: string, at: Date): Promise<void>
}

/**
 * Media mà mọi target đều đã published/cancelled (ít nhất một published)
 * và lần đăng cuối cũ hơn `days` ngày. Target `scheduled_on_fb` chưa tính là xong.
 */
export async function findCleanable(
  repo: Pick<CleanupRepo, 'candidates'>,
  now: Date,
  days: number,
): Promise<{ mediaId: string; path: string }[]> {
  const cutoff = now.getTime() - days * DAY_MS
  return (await repo.candidates())
    .filter(
      (c) =>
        c.statuses.length > 0 &&
        c.statuses.every((s) => DONE.has(s)) &&
        (c.lastPublishedAt ?? c.lastUpdatedAt ?? null) !== null &&
        ((c.lastPublishedAt ?? c.lastUpdatedAt) as Date).getTime() <= cutoff,
    )
    .map((c) => ({ mediaId: c.mediaId, path: c.path }))
}

/**
 * Xoá file, đặt path = null và deleted_at. File đã mất khỏi ổ vẫn cập nhật DB.
 * Giữ nguyên sha256 để thư mục nhập vẫn nhận ra file đã đăng khi bị thả lại.
 */
export async function cleanupMedia(
  deps: {
    repo: Pick<CleanupRepo, 'markDeleted'>
    mediaDir: string
    now: Date
    log?: (msg: string) => void
  },
  items: { mediaId: string; path: string }[],
): Promise<{ deleted: number; freedBytes: number }> {
  let deleted = 0
  let freedBytes = 0
  for (const it of items) {
    const abs = resolve(deps.mediaDir, it.path)
    try {
      const size = (await stat(abs)).size
      await unlink(abs)
      freedBytes += size
    } catch (e) {
      // Không còn trên ổ thì coi như đã xoá; lỗi khác (đang bị khoá...) thì bỏ qua, lần sau thử lại.
      const code = (e as NodeJS.ErrnoException).code
      if (code !== 'ENOENT') {
        deps.log?.(
          `không xoá được ${abs} (${code ?? 'lỗi lạ'}), thử lại lần sau`,
        )
        continue
      }
    }
    await deps.repo.markDeleted(it.mediaId, deps.now)
    deleted++
  }
  return { deleted, freedBytes }
}

export function createCleanupRepo(
  db: ReturnType<typeof createDb>['db'],
): CleanupRepo {
  return {
    async candidates() {
      const rows = await db
        .select({
          mediaId: media.id,
          path: media.path,
          status: postTargets.status,
          publishedAt: postTargets.publishedAt,
          updatedAt: postTargets.updatedAt,
        })
        .from(media)
        .leftJoin(postTargets, eq(postTargets.postId, media.postId))
        .where(and(isNotNull(media.path), isNotNull(media.postId)))
      const byId = new Map<string, CleanupCandidate>()
      for (const r of rows) {
        let c = byId.get(r.mediaId)
        if (!c) {
          c = {
            mediaId: r.mediaId,
            path: r.path as string,
            statuses: [],
            lastPublishedAt: null,
            lastUpdatedAt: null,
          }
          byId.set(r.mediaId, c)
        }
        if (r.status) c.statuses.push(r.status)
        if (r.updatedAt && (!c.lastUpdatedAt || r.updatedAt > c.lastUpdatedAt))
          c.lastUpdatedAt = r.updatedAt
        if (
          r.publishedAt &&
          (!c.lastPublishedAt || r.publishedAt > c.lastPublishedAt)
        )
          c.lastPublishedAt = r.publishedAt
      }
      return [...byId.values()]
    },
    async markDeleted(mediaId, at) {
      await db
        .update(media)
        .set({ path: null, deletedAt: at })
        .where(eq(media.id, mediaId))
    },
  }
}

/** Dọn theo cài đặt (auto) hoặc dọn ngay, bỏ qua số ngày (force). */
export function createMediaCleanup(deps: {
  repo: CleanupRepo
  mediaDir: string
  settings: {
    get(): Promise<{ autoCleanup: boolean; cleanupAfterDays: number }>
  }
  now?: () => Date
  log?: (msg: string) => void
}) {
  const now = deps.now ?? (() => new Date())
  async function run(days: number) {
    const at = now()
    const items = await findCleanable(deps.repo, at, days)
    return cleanupMedia(
      { repo: deps.repo, mediaDir: deps.mediaDir, now: at, log: deps.log },
      items,
    )
  }
  return {
    /** Job hằng ngày: chỉ chạy khi bật autoCleanup. */
    async runScheduled() {
      const s = await deps.settings.get()
      if (!s.autoCleanup) return null
      return run(s.cleanupAfterDays)
    },
    /** Nút "Dọn ngay": bỏ qua số ngày, không cần bật autoCleanup. */
    runNow: () => run(0),
  }
}
export type MediaCleanup = ReturnType<typeof createMediaCleanup>
