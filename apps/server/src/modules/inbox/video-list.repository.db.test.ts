import { createHash, randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { videoListSchema } from '@tap/shared'
import { eq } from 'drizzle-orm'
import { afterAll, describe, expect, it } from 'vitest'
import { createDb } from '../../db/client'
import { media, pages, posts, postTargets, videoImports } from '../../db/schema'
import { createVideoListRepository } from './video-list.repository'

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
    sourcePath: 'private-source',
    path: 'private-path',
    lease: randomUUID(),
    leaseExpiresAt: now,
    createdAt: now,
  }
}

describe.skipIf(!up)('Kho video (Postgres, luôn rollback)', () => {
  it('phân trang 20 + 5 theo thời gian và ID, đếm toàn bộ kết quả kể cả trang rỗng', () =>
    inTx(async (db) => {
      const list = createVideoListRepository(db)
      const ids = Array.from({ length: 25 }, () => randomUUID()).sort()
      await db.insert(videoImports).values(
        ids.map((id, i) => ({
          ...entry(`${prefix}_trùng.mp4`),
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
        counts: { analyzing: 25, failed: 0, filename: 0 },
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
      expect(failed.items[0]?.reason).toContain('Hàng đợi')
      expect(JSON.stringify(failed)).not.toContain('private-')
      await db
        .update(postTargets)
        .set({ status: 'published' })
        .where(eq(postTargets.id, targetId))
      await db
        .update(media)
        .set({ path: null, deletedAt: now })
        .where(eq(media.id, mediaId))
      expect((await list(filters)).items[0]).toMatchObject({
        id,
        status: 'published',
        available: false,
        caption: 'Caption bạn đọc',
      })
    }))

  it('lọc theo caption, thư mục, trạng thái và nguồn nhưng giữ lịch sử thư mục', () =>
    inTx(async (db) => {
      const list = createVideoListRepository(db)
      const caption = `${prefix} 10%_ABC`
      const folder = `${prefix} Nhóm`
      const other = `${prefix} Khác`
      const params = {
        caption,
        folder,
        captionSource: 'filename',
        stage: 'failed',
      } as const
      await db.insert(videoImports).values([
        { ...entry('a.mp4'), ...params },
        { ...entry('b.mp4'), ...params, folder: other },
        { ...entry('c.mp4'), ...params, stage: 'stored' },
        {
          ...entry('d.mp4'),
          ...params,
          captionSource: 'gemini',
        },
        {
          ...entry('e.mp4'),
          ...params,
          caption: `${prefix} 100abc`,
        },
      ])
      const result = await list({
        page: 1,
        q: caption.toLowerCase(),
        folder,
        status: 'import_failed',
        source: 'filename',
      })
      expect(result).toMatchObject({
        total: 1,
        items: [{ filename: 'a.mp4' }],
        folders: expect.arrayContaining([folder, other]),
        counts: { analyzing: 0, filename: 1, failed: 1 },
      })
    }))
})
