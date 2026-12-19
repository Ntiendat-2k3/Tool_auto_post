import { createHash, randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { videoListSchema } from '@tap/shared'
import { eq } from 'drizzle-orm'
import { afterAll, describe, expect, it } from 'vitest'
import { createDb } from '../../db/client'
import { media, pages, posts, postTargets, videoImports } from '../../db/schema'
import {
  createVideoListRepository,
  removeLibraryVideos,
} from './video-list.repository'

const envFile = resolve(import.meta.dirname, '../../../../../.env')
if (!process.env.DATABASE_URL && existsSync(envFile))
  process.loadEnvFile(envFile)
const ctx = createDb(process.env.DATABASE_URL ?? '')
const up =
  process.env.DATABASE_URL &&
  (await ctx.ping().then(
    () => true,
    () => false,
  ))
afterAll(() => ctx.pool.end())

type Db = typeof ctx.db
class Rollback extends Error {}
async function inTx(fn: (db: Db) => Promise<void>) {
  try {
    await ctx.db.transaction(async (tx) => {
      await fn(tx as unknown as Db)
      throw new Rollback()
    })
  } catch (err) {
    if (!(err instanceof Rollback)) throw err
  }
}

const now = new Date('2026-12-18T03:00:00Z')
const prefix = randomUUID()
function entry(filename: string): typeof videoImports.$inferInsert {
  return {
    filename,
    folder: '',
    originalFilename: filename,
    originalFolder: '',
    sha256: createHash('sha256').update(randomUUID()).digest('hex'),
    kind: 'video',
    stage: 'moving',
    sourcePath: `private-source/${randomUUID()}/${filename}`,
    path: 'private-path',
    lease: randomUUID(),
    leaseExpiresAt: now,
    createdAt: now,
  }
}

describe.skipIf(!up)('Kho video (Postgres, luôn rollback)', () => {
  it('gỡ video cũ khỏi kho nhưng giữ file và bài liên kết, không đụng tới upload thủ công', () =>
    inTx(async (db) => {
      const list = createVideoListRepository(db)
      const [post] = await db
        .insert(posts)
        .values({ kind: 'video', content: prefix })
        .returning()
      if (!post) throw Error('Thiếu bài mẫu')
      const file = {
        postId: post.id,
        path: 'keep.mp4',
        size: 200,
        mime: 'video/mp4',
        kind: 'video',
      } as const
      const [legacy, manual] = await db
        .insert(media)
        .values([
          { ...file, source: 'inbox' },
          { ...file, source: 'upload' },
        ])
        .returning()
      if (!legacy || !manual) throw Error('Thiếu media mẫu')
      expect((await list({ id: legacy.id, page: 1 })).total).toBe(1)
      expect(await removeLibraryVideos(db, [legacy.id, manual.id])).toEqual({
        removed: 1,
        skipped: 1,
      })
      expect((await list({ id: legacy.id, page: 1 })).total).toBe(0)
      expect(
        (await db.select().from(media).where(eq(media.id, legacy.id)))[0],
      ).toMatchObject({ path: 'keep.mp4', postId: post.id, deletedAt: null })
    }))

  it('xóa đúng video đã chọn, giữ video đang nhập và các file đang sử dụng', () =>
    inTx(async (db) => {
      const list = createVideoListRepository(db)
      const [saved, busy] = await db
        .insert(videoImports)
        .values([
          { ...entry(`${prefix}-stored.mp4`), stage: 'stored' },
          { ...entry(`${prefix}-busy.mp4`), stage: 'analyzing' },
        ])
        .returning()
      if (!saved || !busy) throw Error('Không có dữ liệu mẫu')
      expect(
        await removeLibraryVideos(db, [saved.id, busy.id, saved.id]),
      ).toEqual({ removed: 1, skipped: 1 })
      expect((await list({ id: saved.id, page: 1 })).total).toBe(0)
      expect(
        (await list({ q: prefix, page: 1 })).items.map((x) => x.id),
      ).toEqual([busy.id])
      expect(await removeLibraryVideos(db, [saved.id])).toEqual({
        removed: 0,
        skipped: 1,
      })
    }))

  it('phân trang 20 + 5 theo thời gian và ID, đếm toàn bộ kết quả kể cả trang rỗng', () =>
    inTx(async (db) => {
      const list = createVideoListRepository(db)
      const ids = Array.from({ length: 25 }, () => randomUUID()).sort()
      const sameContent = createHash('sha256').update(prefix).digest('hex')
      await db.insert(videoImports).values(
        ids.map((id, i) => ({
          ...entry(`${prefix}_trùng.mp4`),
          sha256: sameContent,
          id,
          createdAt: i === 0 ? new Date(now.getTime() + 1) : now,
        })),
      )
      const first = await list({ page: 1, q: prefix })
      const next = await list({ page: 2, q: prefix })
      expect(first.items).toHaveLength(20)
      expect(next.items).toHaveLength(5)
      const detail = await list({ page: 1, id: next.items[0]?.id })
      expect(detail.total).toBe(1)
      expect(detail.items).toEqual([next.items[0]])
      expect(await list({ page: 1, id: randomUUID() })).toMatchObject({
        total: 0,
        items: [],
      })
      expect([...first.items, ...next.items].map((x) => x.id)).toEqual([
        ids[0],
        ...ids.slice(1).reverse(),
      ])
      expect(first.items[0]).toMatchObject({
        folder: 'Thư mục gốc',
        available: false,
        mediaId: null,
        status: 'moving',
      })
      expect(await list({ page: 3, q: prefix })).toMatchObject({
        items: [],
        total: 25,
        counts: { all: 25, processing: 25, failed: 0, needs_caption: 0 },
      })
    }))

  it('giữ một mục sau tạo bài, đọc trạng thái thật, không lộ đường dẫn, token hay lỗi thô', () =>
    inTx(async (db) => {
      const list = createVideoListRepository(db)
      const pageId = randomUUID()
      const postId = randomUUID()
      const mediaId = randomUUID()
      const targetId = randomUUID()
      const id = randomUUID()
      const filename = `${prefix}.mp4`
      const renderedContent = 'Caption bạn đọc https://example.com'
      await db
        .insert(pages)
        .values({ id: pageId, name: 'Hà Nội', accessToken: 'private-token' })
      await db.insert(posts).values({
        id: postId,
        kind: 'video',
        content: 'Mẫu',
        sourceFilename: `D:\\private-inbox\\${filename}`,
      })
      await db.insert(postTargets).values({
        id: targetId,
        pageId,
        postId,
        scheduledAt: now,
        originalScheduledAt: now,
        renderedContent,
        status: 'queued',
        errorMessage: 'private-debug',
      })
      const file = {
        postId,
        mime: 'video/mp4',
        size: 150,
        kind: 'video',
        durationSec: 8.5,
        source: 'inbox',
        path: 'private-file',
      } as const
      await db.insert(media).values([
        { ...file, id: mediaId },
        { ...file, source: 'upload' },
        { ...file, kind: 'image' },
      ])
      const filters = { q: prefix, page: 1 }
      const legacy = await list(filters)
      expect(legacy.total).toBe(1)
      expect(legacy.items[0]).toMatchObject({
        mediaId,
        filename,
        captionSource: 'legacy',
        caption: renderedContent,
        folder: 'Đã nhập trước đây',
        status: 'queued',
      })
      await db.insert(videoImports).values({
        ...entry(filename),
        id,
        mediaId,
        pageId,
        stage: 'ready',
        folder: 'Du lịch',
        caption: 'Caption bạn đọc',
        captionSource: 'gemini',
      })
      const linked = await list(filters)
      expect(videoListSchema.parse(linked)).toEqual(linked)
      expect(linked.total).toBe(1)
      expect(linked.items).toEqual([
        {
          id,
          mediaId,
          available: true,
          filename,
          folder: 'Du lịch',
          pageId: expect.any(String),
          pageName: 'Hà Nội',
          caption: 'Caption bạn đọc',
          captionSource: 'gemini',
          reason: null,
          status: 'queued',
          targetId,
          renderedContent,
          scheduledAt: now.toISOString(),
          durationSec: 8.5,
          createdAt: now.toISOString(),
        },
      ])
      expect(JSON.stringify(linked)).not.toContain('private-')
      await db
        .update(postTargets)
        .set({ status: 'draft' })
        .where(eq(postTargets.id, targetId))
      expect((await list(filters)).items[0]).toMatchObject({
        id,
        status: 'draft',
        scheduledAt: null,
      })
      await db
        .update(postTargets)
        .set({ status: 'failed' })
        .where(eq(postTargets.id, targetId))
      const failed = await list(filters)
      expect(failed.counts.failed).toBe(1)
      expect(failed.items[0]?.reason).toBe('Đăng bài thất bại.')
      expect(failed.items[0]?.targetId).toBe(targetId)
      expect(JSON.stringify(failed)).not.toContain('private-')
      await db
        .update(postTargets)
        .set({ status: 'published', removedFromQueueAt: now })
        .where(eq(postTargets.id, targetId))
      await db
        .update(media)
        .set({ path: null, deletedAt: now })
        .where(eq(media.id, mediaId))
      expect((await list(filters)).items[0]).toMatchObject({
        id,
        status: 'published',
        targetId: null,
        available: false,
        caption: 'Caption bạn đọc',
      })
    }))

  it('lọc theo tab và tìm kiếm, đếm số video của từng tab', () =>
    inTx(async (db) => {
      const list = createVideoListRepository(db)
      const caption = `${prefix} 10%_ABC`
      await db.insert(videoImports).values([
        {
          ...entry('a.mp4'),
          caption,
          captionSource: 'filename',
          stage: 'failed',
        },
        {
          ...entry('b.mp4'),
          caption,
          captionSource: 'filename',
          stage: 'stored',
        },
        {
          ...entry('c.mp4'),
          caption,
          captionSource: 'gemini',
          stage: 'stored',
        },
        {
          ...entry('d.mp4'),
          caption: `${prefix} khác`,
          captionSource: 'filename',
          stage: 'stored',
        },
      ])
      const result = await list({
        page: 1,
        q: caption.toLowerCase(),
        group: 'needs_caption',
      })
      expect(result).toMatchObject({
        total: 1,
        items: [{ filename: 'b.mp4' }],
        counts: { all: 3, needs_caption: 1, draft: 1, failed: 1 },
      })
    }))
})
