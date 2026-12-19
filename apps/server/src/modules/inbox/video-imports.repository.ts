import { randomUUID } from 'node:crypto'
import { and, desc, eq, gt, inArray, isNull, lte, sql } from 'drizzle-orm'
import type { createDb } from '../../db/client'
import { media, videoImports } from '../../db/schema'
import type { MediaInsert } from '../media/media.repository'

export type { MediaInsert }

type Db = ReturnType<typeof createDb>['db']
type VideoImport = typeof videoImports.$inferSelect
export type Claim = VideoImport & { postId: string | null }
export type ImportInput = Pick<
  VideoImport,
  | 'sha256'
  | 'filename'
  | 'folder'
  | 'sourcePath'
  | 'path'
  | 'kind'
  | 'pageId'
  | 'groupId'
>
type Patch = Partial<
  Pick<Claim, 'stage' | 'caption' | 'captionSource' | 'reason'>
>

export interface VideoImportStore {
  lookup(id: string): Promise<Claim | null>
  claim(input: ImportInput): Promise<Claim | null>
  attachMedia(id: string, lease: string, row: MediaInsert): Promise<string>
  resumeExpired(): Promise<Claim | null>
  renew(id: string, lease: string): Promise<boolean>
  update(id: string, lease: string, patch: Patch): Promise<void>
  /** Ghi caption mới cho video đã nhập xong; false nếu video đang xử lý hoặc đã xóa. */
  setCaption(
    id: string,
    caption: string,
    source: 'gemini' | 'manual',
  ): Promise<boolean>
  /** Caption đã viết cho những lần nhập trước của cùng video, mới nhất trước. */
  previousCaptions?(sha256: string, limit: number): Promise<string[]>
}

const active = inArray(videoImports.stage, ['moving', 'analyzing', 'ready'])
const expires = sql`clock_timestamp() + interval '2 minutes'`
const newLease = () => ({ lease: randomUUID(), leaseExpiresAt: expires })

function owned(id: string, lease: string) {
  return and(
    eq(videoImports.id, id),
    eq(videoImports.lease, lease),
    gt(videoImports.leaseExpiresAt, sql`clock_timestamp()`),
    active,
  )
}

export function createVideoImportsRepository(db: Db): VideoImportStore {
  return {
    async previousCaptions(sha256, limit) {
      const rows = await db
        .select({ caption: videoImports.caption })
        .from(videoImports)
        .where(
          and(
            eq(videoImports.sha256, sha256),
            inArray(videoImports.captionSource, ['gemini', 'manual']),
          ),
        )
        .orderBy(desc(videoImports.createdAt))
        .limit(limit)
      return rows.flatMap((r) => (r.caption ? [r.caption] : []))
    },
    async lookup(id) {
      const [row] = await db
        .select({ item: videoImports, postId: media.postId })
        .from(videoImports)
        .leftJoin(media, eq(videoImports.mediaId, media.id))
        .where(eq(videoImports.id, id))
      return row ? { ...row.item, postId: row.postId } : null
    },

    async claim(input) {
      // Mỗi lần thả có một ID và media mới. Chỉ chặn hai worker
      // cùng chuyển một đường dẫn nguồn trong cùng thời điểm.
      const [item] = await db
        .insert(videoImports)
        .values({
          ...input,
          originalFilename: input.filename,
          originalFolder: input.folder,
          stage: 'moving',
          ...newLease(),
        })
        .onConflictDoNothing()
        .returning()
      return item ? { ...item, postId: null } : null
    },

    async attachMedia(id, lease, row) {
      return db.transaction(async (tx) => {
        const [file] = await tx
          .insert(media)
          .values({ ...row, source: 'inbox' })
          .returning({ id: media.id })
        if (!file) throw new Error('Không lưu được media')
        const [attached] = await tx
          .update(videoImports)
          .set({ mediaId: file.id, stage: 'analyzing' })
          .where(
            and(
              owned(id, lease),
              eq(videoImports.stage, 'moving'),
              eq(videoImports.path, row.path),
              eq(videoImports.sha256, row.sha256 ?? ''),
            ),
          )
          .returning({ id: videoImports.id })
        if (!attached) throw new Error('Không còn quyền gắn video này')
        return file.id
      })
    },

    async resumeExpired() {
      return db.transaction(async (tx) => {
        const [expired] = await tx
          .select({ id: videoImports.id })
          .from(videoImports)
          .where(
            and(
              active,
              lte(videoImports.leaseExpiresAt, sql`clock_timestamp()`),
            ),
          )
          .orderBy(videoImports.leaseExpiresAt, videoImports.id)
          .limit(1)
          .for('update', { skipLocked: true })
        if (!expired) return null
        const [item] = await tx
          .update(videoImports)
          .set(newLease())
          .where(eq(videoImports.id, expired.id))
          .returning()
        if (!item) return null
        const [file] = item.mediaId
          ? await tx
              .select({ postId: media.postId })
              .from(media)
              .where(eq(media.id, item.mediaId))
          : []
        return { ...item, postId: file?.postId ?? null }
      })
    },

    async renew(id, lease) {
      const rows = await db
        .update(videoImports)
        .set({ leaseExpiresAt: expires })
        .where(owned(id, lease))
        .returning({ id: videoImports.id })
      return rows.length === 1
    },

    async update(id, lease, patch) {
      const requiredStage =
        patch.stage === 'ready'
          ? 'analyzing'
          : patch.stage === 'stored' || patch.stage === 'linked'
            ? 'ready'
            : undefined
      if (patch.stage === 'moving' || patch.stage === 'analyzing')
        throw new Error('Không thể quay lại bước chuyển video')
      const [updated] = await db
        .update(videoImports)
        .set(patch)
        .where(
          and(
            owned(id, lease),
            requiredStage && eq(videoImports.stage, requiredStage),
          ),
        )
        .returning({ id: videoImports.id })
      if (!updated) throw new Error('Không còn quyền cập nhật video này')
    },
    async setCaption(id, caption, source) {
      const rows = await db
        .update(videoImports)
        .set({ caption, captionSource: source, reason: null })
        .where(
          and(
            eq(videoImports.id, id),
            isNull(videoImports.removedAt),
            inArray(videoImports.stage, ['stored', 'linked']),
          ),
        )
        .returning({ id: videoImports.id })
      return rows.length > 0
    },
  }
}
