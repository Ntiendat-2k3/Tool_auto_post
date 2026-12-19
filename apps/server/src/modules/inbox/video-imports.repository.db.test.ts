import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { eq } from 'drizzle-orm'
import { afterAll, describe, expect, it } from 'vitest'
import { createDb } from '../../db/client'
import { media, posts, videoImports } from '../../db/schema'
import { createCleanupRepo } from '../media/cleanup'
import {
  createVideoImportsRepository,
  type ImportInput,
  type MediaInsert,
} from './video-imports.repository'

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

class Rollback extends Error {}
type Db = typeof ctx.db
async function inTx(fn: (db: Db) => Promise<void>) {
  try {
    await ctx.db.transaction(async (tx) => {
      await fn(tx as unknown as Db)
      throw new Rollback()
    })
  } catch (error) {
    if (!(error instanceof Rollback)) throw error
  }
}

function input(): ImportInput {
  return {
    sha256: randomUUID().replaceAll('-', '').repeat(2),
    filename: 'gốc.mp4',
    folder: '',
    sourcePath: resolve(randomUUID(), 'gốc.mp4'),
    path: `2026-12/${randomUUID()}.mp4`,
    kind: 'video',
    pageId: null,
    groupId: null,
  }
}

function video({ sha256, path }: ImportInput): MediaInsert {
  return {
    sha256,
    path,
    mime: 'video/mp4',
    size: 10,
    kind: 'video',
    width: null,
    height: null,
    durationSec: null,
    source: 'inbox',
  }
}

describe.skipIf(!up)('Nhập video (Postgres, luôn rollback)', () => {
  it('chỉ khóa đường dẫn đang chuyển, vẫn nhận video cùng nội dung và media cũ', () =>
    inTx(async (db) => {
      const repo = createVideoImportsRepository(db)
      const src = input()
      const claims = await Promise.all([repo.claim(src), repo.claim(src)])
      expect(claims.filter(Boolean)).toHaveLength(1)
      const first = claims.find(Boolean)
      if (!first) throw Error('Thiếu lượt nhập')
      expect(await repo.lookup(first.id)).toMatchObject({
        stage: 'moving',
        mediaId: null,
      })
      const legacy = input()
      await db.insert(media).values(video(legacy))
      expect(await repo.claim(legacy)).not.toBeNull()
      expect(
        await repo.claim({ ...input(), sha256: src.sha256 }),
      ).not.toBeNull()
      await repo.attachMedia(first.id, first.lease, video(src))
      const again = await repo.claim({ ...src, path: input().path })
      expect(again?.stage).toBe('moving')
      expect(again?.id).not.toBe(first.id)
      if (!again) throw Error('Thiếu lượt nhập mới')
      const other = await repo.attachMedia(again.id, again.lease, video(again))
      expect((await repo.lookup(first.id))?.mediaId).not.toBe(other)
    }))

  it('hết hạn thì chỉ một worker khác tiếp tục, worker cũ không thể gia hạn hoặc ghi media', () =>
    inTx(async (db) => {
      const repo = createVideoImportsRepository(db)
      const src = input()
      const first = await repo.claim(src)
      if (!first) throw new Error('Chưa nhận video')
      await db
        .update(videoImports)
        .set({ leaseExpiresAt: new Date(Date.now() + 30_000) })
        .where(eq(videoImports.id, first.id))
      expect(await repo.renew(first.id, first.lease)).toBe(true)
      expect(
        (await repo.lookup(first.id))?.leaseExpiresAt.getTime(),
      ).toBeGreaterThan(Date.now() + 90_000)
      await db
        .update(videoImports)
        .set({ leaseExpiresAt: new Date(0) })
        .where(eq(videoImports.id, first.id))
      expect(await repo.renew(first.id, first.lease)).toBe(false)
      const next = await repo.resumeExpired()
      if (!next) throw new Error('Chưa nhận lại video')
      expect(next.id).toBe(first.id)
      expect(next.lease).not.toBe(first.lease)
      await expect(
        repo.attachMedia(first.id, first.lease, video(src)),
      ).rejects.toThrow()
      const mediaId = await repo.attachMedia(next.id, next.lease, video(src))
      await expect(
        repo.attachMedia(next.id, next.lease, video(src)),
      ).rejects.toThrow()
      await expect(
        repo.update(first.id, first.lease, { stage: 'failed' }),
      ).rejects.toThrow()
      expect(
        await db
          .select({ id: media.id })
          .from(media)
          .where(eq(media.sha256, src.sha256)),
      ).toEqual([{ id: mediaId }])
      expect(await repo.lookup(first.id)).toMatchObject({
        stage: 'analyzing',
        mediaId,
      })
    }))

  it('giữ video trong kho quá 24 giờ và tạo lượt mới khi thả lại vào trang', () =>
    inTx(async (db) => {
      const repo = createVideoImportsRepository(db)
      const cleanup = createCleanupRepo(db)
      const src = input()
      const first = await repo.claim(src)
      if (!first) throw new Error('Chưa nhận video')
      const mediaId = await repo.attachMedia(first.id, first.lease, video(src))
      const [orphan] = await db.insert(media).values(video(input())).returning()
      const candidatesAfterHours = async (hours: number) => {
        const before = new Date(Date.now() + (hours - 24) * 3_600_000)
        return (await cleanup.orphanCandidates?.(before))?.map((m) => m.mediaId)
      }
      expect(await candidatesAfterHours(25)).not.toContain(mediaId)
      await repo.update(first.id, first.lease, {
        stage: 'ready',
        caption: 'Ngày mới',
        captionSource: 'gemini',
      })
      await repo.update(first.id, first.lease, { stage: 'stored' })
      const candidates = await candidatesAfterHours(25)
      expect(candidates).toContain(orphan?.id)
      expect(candidates).not.toContain(mediaId)
      expect(await repo.renew(first.id, first.lease)).toBe(false)
      await cleanup.purgeMediaRecord?.(mediaId)
      const dest = {
        ...input(),
        sha256: src.sha256,
        filename: 'mới.mp4',
        folder: 'group_Nhóm',
        sourcePath: resolve('group_Nhóm/mới.mp4'),
        pageId: 'p1',
        groupId: randomUUID(),
      }
      const again = await repo.claim(dest)
      expect(again).toMatchObject({
        ...dest,
        stage: 'moving',
        caption: null,
        mediaId: null,
      })
      expect(await repo.lookup(first.id)).toMatchObject({
        stage: 'stored',
        mediaId,
        caption: 'Ngày mới',
      })
      expect(await candidatesAfterHours(25)).not.toContain(mediaId)
    }))

  it('khôi phục đúng postId sau commit, dọn file đã đăng vẫn giữ thẻ và cho phép nhập lại', () =>
    inTx(async (db) => {
      const repo = createVideoImportsRepository(db)
      const cleanup = createCleanupRepo(db)
      const src = { ...input(), folder: 'p1', pageId: 'p1' }
      const first = await repo.claim(src)
      if (!first) throw new Error('Chưa nhận video')
      const mediaId = await repo.attachMedia(first.id, first.lease, video(src))
      await repo.update(first.id, first.lease, {
        stage: 'ready',
        caption: 'gốc',
        captionSource: 'filename',
      })
      const [post] = await db
        .insert(posts)
        .values({ kind: 'video' })
        .returning()
      if (!post) throw new Error('Thiếu bài đăng')
      await db
        .update(media)
        .set({ postId: post.id })
        .where(eq(media.id, mediaId))
      await db
        .update(videoImports)
        .set({ leaseExpiresAt: new Date(0) })
        .where(eq(videoImports.id, first.id))
      const next = await repo.resumeExpired()
      if (!next) throw new Error('Chưa nhận lại video')
      expect(next).toMatchObject({
        id: first.id,
        stage: 'ready',
        postId: post.id,
      })
      await repo.update(next.id, next.lease, { stage: 'linked' })
      expect((await cleanup.candidates()).map((c) => c.mediaId)).toContain(
        mediaId,
      )
      await cleanup.markDeleted(mediaId, new Date())
      expect(await repo.lookup(first.id)).toMatchObject({
        id: first.id,
        stage: 'linked',
        postId: post.id,
        caption: 'gốc',
      })
      expect(await repo.claim({ ...src, path: input().path })).toMatchObject({
        stage: 'moving',
        mediaId: null,
      })
    }))
})
