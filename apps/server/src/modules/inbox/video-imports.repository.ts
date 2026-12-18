import { randomUUID } from 'node:crypto'
import { and, eq, exists, gt, inArray, isNull, lte, sql } from 'drizzle-orm'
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
  lookup(sha256: string): Promise<Claim | null>
  claim(input: ImportInput): Promise<Claim | null>
  attachMedia(id: string, lease: string, row: MediaInsert): Promise<string>
  resumeExpired(): Promise<Claim | null>
  renew(id: string, lease: string): Promise<boolean>
  update(id: string, lease: string, patch: Patch): Promise<void>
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
    async lookup(sha256) {
      const [row] = await db
        .select({ item: videoImports, postId: media.postId })
        .from(videoImports)
        .leftJoin(media, eq(videoImports.mediaId, media.id))
        .where(eq(videoImports.sha256, sha256))
      return row ? { ...row.item, postId: row.postId } : null
    },

    async claim(input) {
      const { sha256, filename, folder, pageId, groupId, sourcePath, kind } =
        input
      if (pageId) {
        const [promoted] = await db
          .update(videoImports)
          .set({
            filename,
            folder,
            pageId,
            groupId,
            sourcePath,
            kind,
            stage: 'ready',
            ...newLease(),
          })
          .where(
            and(
              eq(videoImports.sha256, sha256),
              eq(videoImports.stage, 'stored'),
              exists(
                db
                  .select({ id: media.id })
                  .from(media)
                  .where(
                    and(
                      eq(media.id, videoImports.mediaId),
                      eq(media.sha256, sha256),
                      eq(media.path, videoImports.path),
                      isNull(media.deletedAt),
                      isNull(media.postId),
                    ),
                  ),
              ),
            ),
          )
          .returning()
        if (promoted) return { ...promoted, postId: null }
      }

      // Bài cũ chỉ lưu SHA trên media, kể cả sau khi đã dọn file.
      const [legacy] = await db
        .select({ id: media.id })
        .from(media)
        .where(eq(media.sha256, sha256))
        .limit(1)
      if (legacy) return null

      const [item] = await db
        .insert(videoImports)
        .values({
          ...input,
          originalFilename: filename,
          originalFolder: folder,
          stage: 'moving',
          ...newLease(),
        })
        .onConflictDoNothing({ target: videoImports.sha256 })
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
  }
}
