import { stat, unlink } from 'node:fs/promises'
import { isAbsolute, relative, resolve, sep } from 'node:path'
import { and, eq, isNotNull, isNull, lt, notExists } from 'drizzle-orm'
import type { createDb } from '../../db/client'
import {
  media,
  poolItems,
  postTargetComments,
  postTargets,
  videoImports,
} from '../../db/schema'

const DAY_MS = 24 * 60 * 60_000
const MIN_ORPHAN_AGE_MS = 24 * 60 * 60_000
const DONE = new Set(['published', 'cancelled'])

/** Giải đường dẫn tương đối an toàn trong `mediaDir`; trả null nếu vượt ra ngoài. */
export function resolveContainedPath(
  mediaDir: string,
  relPath: string,
): string | null {
  const root = resolve(mediaDir)
  const abs = resolve(root, relPath)
  const rel = relative(root, abs)
  if (!rel || rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) {
    return null
  }
  return abs
}

/** Chỉ dọn media rời khi không còn bài, video nhập, ảnh kho hay bình luận tham chiếu. */
export function unreferencedMediaCondition(
  db: ReturnType<typeof createDb>['db'],
) {
  return and(
    isNull(media.postId),
    notExists(
      db
        .select({ id: videoImports.id })
        .from(videoImports)
        .where(eq(videoImports.mediaId, media.id)),
    ),
    notExists(
      db
        .select({ id: poolItems.id })
        .from(poolItems)
        .where(eq(poolItems.mediaId, media.id)),
    ),
    notExists(
      db
        .select({ id: postTargetComments.id })
        .from(postTargetComments)
        .where(eq(postTargetComments.mediaId, media.id)),
    ),
  )
}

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
  orphanCandidates?(before: Date): Promise<{ mediaId: string; path: string }[]>
  purgeMediaRecord?(mediaId: string): Promise<void>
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
    const abs = resolveContainedPath(deps.mediaDir, it.path)
    if (!abs) {
      deps.log?.(`bỏ qua đường dẫn ngoài thư mục media: ${it.path}`)
      continue
    }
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
    async orphanCandidates(before) {
      const rows = await db
        .select({
          mediaId: media.id,
          path: media.path,
        })
        .from(media)
        .where(
          and(
            isNotNull(media.path),
            isNull(media.deletedAt),
            lt(media.createdAt, before),
            unreferencedMediaCondition(db),
          ),
        )
      return rows.map((r) => ({ mediaId: r.mediaId, path: r.path as string }))
    },
    async purgeMediaRecord(mediaId) {
      await db
        .delete(media)
        .where(and(eq(media.id, mediaId), unreferencedMediaCondition(db)))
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
    const postRes = await cleanupMedia(
      { repo: deps.repo, mediaDir: deps.mediaDir, now: at, log: deps.log },
      items,
    )
    if (!deps.repo.orphanCandidates) return postRes

    // Luôn giữ sàn tối thiểu 24h cho ảnh mồ côi để "Dọn ngay" không xoá nhầm ảnh mới upload.
    const orphanBefore = new Date(
      at.getTime() - Math.max(days * DAY_MS, MIN_ORPHAN_AGE_MS),
    )
    const orphans = await deps.repo.orphanCandidates(orphanBefore)
    const orphanRes = await cleanupMedia(
      {
        repo: {
          markDeleted: async (id, deletedAt) => {
            if (deps.repo.purgeMediaRecord) {
              await deps.repo.purgeMediaRecord(id)
            } else {
              await deps.repo.markDeleted(id, deletedAt)
            }
          },
        },
        mediaDir: deps.mediaDir,
        now: at,
        log: deps.log,
      },
      orphans,
    )
    return {
      deleted: postRes.deleted + orphanRes.deleted,
      freedBytes: postRes.freedBytes + orphanRes.freedBytes,
    }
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
