import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { and, eq } from 'drizzle-orm'
import { afterAll, describe, expect, it } from 'vitest'
import { createDb } from '../../db/client'
import {
  contentPools,
  media,
  pages,
  poolAssignments,
  poolItems,
  posts,
  postTargetComments,
  postTargets,
} from '../../db/schema'
import { createGroupsRepository } from '../groups/groups.repository'
import { createPoolsRepository } from './pools.repository'
import { createPoolsService } from './pools.service'

const envFile = resolve(import.meta.dirname, '../../../../../.env')
if (!process.env.DATABASE_URL && existsSync(envFile)) {
  process.loadEnvFile(envFile)
}

async function reachable(): Promise<boolean> {
  if (!process.env.DATABASE_URL) return false
  const { pool } = createDb(process.env.DATABASE_URL)
  try {
    await pool.query('select 1')
    return true
  } catch {
    return false
  } finally {
    await pool.end().catch(() => {})
  }
}

const up = await reachable()

type Db = ReturnType<typeof createDb>['db']
class Rollback extends Error {}

describe.skipIf(!up)('pools repository (Postgres, luôn rollback)', () => {
  const ctx = createDb(process.env.DATABASE_URL ?? '')
  afterAll(() => ctx.pool.end())

  async function inTx(fn: (db: Db) => Promise<void>) {
    try {
      await ctx.db.transaction(async (tx) => {
        await fn(tx as unknown as Db)
        throw new Rollback()
      })
    } catch (e) {
      if (!(e instanceof Rollback)) throw e
    }
  }

  it('trang không gán kho, nhóm có kho ⇒ bốc từ kho của nhóm; trang gán riêng thì ưu tiên', () =>
    inTx(async (db) => {
      const repo = createPoolsRepository(db)
      const groups = createGroupsRepository(db)
      const svc = createPoolsService({
        repo,
        existingOwnerIds: async () => ['tp1'],
        rng: () => 0,
      })
      await db.insert(pages).values({ id: 'tp1', name: 'tp1' })
      const g = await groups.create('tạm G')
      await groups.assignPages(g, ['tp1'])
      const groupPool = await repo.create('caption', 'kho nhóm')
      await repo.addItems(groupPool, ['của nhóm'])
      await repo.assign('group', g, 'caption', groupPool)

      expect(await svc.pick('tp1', 'caption')).toBe('của nhóm')

      const pagePool = await repo.create('caption', 'kho trang')
      await repo.addItems(pagePool, ['của trang'])
      await repo.assign('page', 'tp1', 'caption', pagePool)
      expect(await svc.pick('tp1', 'caption')).toBe('của trang')

      // consume: tăng used_round, id không tồn tại bị bỏ qua.
      const [item] = await repo.getEffectiveItems('tp1', 'caption')
      await svc.consume([
        item?.id ?? '',
        '00000000-0000-4000-8000-000000000000',
      ])
      expect(
        (await repo.getEffectiveItems('tp1', 'caption'))[0]?.usedRound,
      ).toBe(2)
    }))

  it('listAssignments trả mọi dòng gán của trang và nhóm', () =>
    inTx(async (db) => {
      const repo = createPoolsRepository(db)
      const groups = createGroupsRepository(db)
      await db.insert(pages).values({ id: 'tp2', name: 'tp2' })
      const g = await groups.create('tạm G2')
      const cap = await repo.create('caption', 'kho caption')
      const link = await repo.create('link', 'kho link')
      await repo.assign('page', 'tp2', 'caption', cap)
      await repo.assign('group', g, 'link', link)

      const mine = (await repo.listAssignments()).filter(
        (a) => a.ownerId === 'tp2' || a.ownerId === g,
      )
      expect(mine).toEqual([
        { ownerType: 'group', ownerId: g, kind: 'link', poolId: link },
        { ownerType: 'page', ownerId: 'tp2', kind: 'caption', poolId: cap },
      ])
    }))

  it('ràng buộc seq: nhiều dòng seq = null hợp lệ; trùng (pool_id, seq) khác null báo lỗi 23505', () =>
    inTx(async (db) => {
      const [defaultPool] = await db
        .insert(contentPools)
        .values({ kind: 'caption', name: 'kho mặc định' })
        .returning()
      expect(defaultPool?.strategy).toBe('random')
      expect(defaultPool?.linkedLinkPoolId).toBeNull()

      const [seqPool] = await db
        .insert(contentPools)
        .values({ kind: 'caption', name: 'kho stt', strategy: 'sequential' })
        .returning()
      const poolId = seqPool?.id ?? ''

      const insertedNulls = await db
        .insert(poolItems)
        .values([
          { poolId, text: 'mục null 1', seq: null },
          { poolId, text: 'mục null 2' },
        ])
        .returning()
      expect(insertedNulls).toHaveLength(2)
      expect(insertedNulls.every((r) => r.seq === null)).toBe(true)

      await db.insert(poolItems).values({ poolId, text: 'mục 1', seq: 1 })

      let pgCode: string | undefined
      try {
        await db.insert(poolItems).values({ poolId, text: 'trùng 1', seq: 1 })
      } catch (err) {
        const e = err as { code?: string; cause?: { code?: string } }
        pgCode = e.code ?? e.cause?.code
      }
      expect(pgCode).toBe('23505')
    }))

  it('xoá Link Pool tự đặt linked_link_pool_id và pool_assignments.link_pool_id về null', () =>
    inTx(async (db) => {
      const [linkPool] = await db
        .insert(contentPools)
        .values({ kind: 'link', name: 'kho link' })
        .returning()
      const linkPoolId = linkPool?.id ?? ''

      const [captionPool] = await db
        .insert(contentPools)
        .values({
          kind: 'caption',
          name: 'kho caption gắn link',
          linkedLinkPoolId: linkPoolId,
        })
        .returning()
      const captionPoolId = captionPool?.id ?? ''

      await db.insert(pages).values({ id: 'tp_link_del', name: 'tp_link_del' })
      await db.insert(poolAssignments).values({
        ownerType: 'page',
        ownerId: 'tp_link_del',
        kind: 'caption',
        poolId: null,
        mode: 'filename_link',
        linkPoolId,
      })

      await db.delete(contentPools).where(eq(contentPools.id, linkPoolId))

      const [updatedCap] = await db
        .select()
        .from(contentPools)
        .where(eq(contentPools.id, captionPoolId))
      expect(updatedCap?.linkedLinkPoolId).toBeNull()

      const [updatedAssign] = await db
        .select()
        .from(poolAssignments)
        .where(
          and(
            eq(poolAssignments.ownerType, 'page'),
            eq(poolAssignments.ownerId, 'tp_link_del'),
            eq(poolAssignments.kind, 'caption'),
          ),
        )
      expect(updatedAssign).toEqual({
        ownerType: 'page',
        ownerId: 'tp_link_del',
        kind: 'caption',
        poolId: null,
        mode: 'filename_link',
        linkPoolId: null,
        commentCount: null,
        imageMode: null,
        imagePoolId: null,
        imageCount: null,
      })
    }))

  it('create/update strategy & linkedLinkPoolId giữ nguyên items và usedRound', () =>
    inTx(async (db) => {
      const repo = createPoolsRepository(db)
      const linkPoolId = await repo.create('link', 'Kho Link')
      const capId = await repo.create('caption', 'Kho STT', 'sequential')

      const created = await repo.get(capId)
      expect(created).toMatchObject({
        id: capId,
        kind: 'caption',
        name: 'Kho STT',
        strategy: 'sequential',
        linkedLinkPoolId: null,
        itemCount: 0,
      })

      await repo.importSequential(
        capId,
        [
          { seq: 2, text: 'Câu 2' },
          { seq: 1, text: 'Câu 1' },
        ],
        'append',
      )
      await repo.addItems(capId, ['Câu không STT'])
      const item1 = await repo.getItemBySeq(capId, 1)
      expect(item1).not.toBeNull()
      if (item1) await repo.markUsed(item1.id, 0, 3)

      // Đổi strategy sang random rồi quay lại sequential không làm mất items hay usedRound.
      await repo.update(capId, {
        strategy: 'random',
        linkedLinkPoolId: linkPoolId,
      })
      const mid = await repo.get(capId)
      expect(mid).toMatchObject({
        strategy: 'random',
        linkedLinkPoolId: linkPoolId,
        itemCount: 3,
      })

      await repo.update(capId, { strategy: 'sequential' })
      expect((await repo.getItemBySeq(capId, 1))?.usedRound).toBe(3)

      // listItems sắp xếp seq NULLS LAST.
      const items = await repo.listItems(capId)
      expect(items.map((i) => ({ text: i.text, seq: i.seq }))).toEqual([
        { text: 'Câu 1', seq: 1 },
        { text: 'Câu 2', seq: 2 },
        { text: 'Câu không STT', seq: null },
      ])
    }))

  it('hai bản nháp trùng STT trả 409 và hoàn tác toàn bộ lần lưu thứ hai', () =>
    inTx(async (db) => {
      const repo = createPoolsRepository(db)
      const svc = createPoolsService({ repo, existingOwnerIds: async () => [] })
      const id = await repo.create('caption', 'Kho AI', 'sequential')
      const first = { seq: 5, text: 'Đầu\ntiên' }
      await svc.importSequential(id, [first], 'append')
      await expect(
        svc.importSequential(
          id,
          [
            { seq: 6, text: 'Chưa lưu' },
            { seq: 5, text: 'Trùng' },
          ],
          'append',
        ),
      ).rejects.toMatchObject({ status: 409, code: 'duplicate_seq' })
      expect(await repo.listItems(id)).toMatchObject([first])
      await svc.importSequential(
        id,
        { rawText: '5. Tệp', format: 'txt' },
        'append',
      )
      expect(await repo.listItems(id)).toMatchObject([{ seq: 5, text: 'Tệp' }])
    }))

  it('importSequential (append upsert, replace), replaceItems (seq = null), và clearItems', () =>
    inTx(async (db) => {
      const repo = createPoolsRepository(db)
      const capId = await repo.create('caption', 'Kho Import', 'sequential')

      const r1 = await repo.importSequential(
        capId,
        [
          { seq: 1, text: 'Cũ 1' },
          { seq: 2, text: 'Cũ 2' },
        ],
        'append',
      )
      expect(r1).toEqual({ added: 2, updated: 0, total: 2 })

      const r2 = await repo.importSequential(
        capId,
        [
          { seq: 2, text: 'Mới 2' },
          { seq: 3, text: 'Mới 3' },
        ],
        'append',
      )
      expect(r2).toEqual({ added: 1, updated: 1, total: 3 })
      expect((await repo.getItemBySeq(capId, 2))?.text).toBe('Mới 2')

      const r3 = await repo.importSequential(
        capId,
        [{ seq: 10, text: 'Thay 10' }],
        'replace',
      )
      expect(r3).toEqual({ added: 1, updated: 0, total: 1 })
      expect(await repo.getItemBySeq(capId, 1)).toBeNull()
      expect((await repo.getItemBySeq(capId, 10))?.text).toBe('Thay 10')

      await repo.replaceItems(capId, ['A', 'B'])
      const afterReplace = await repo.listItems(capId)
      expect(afterReplace).toHaveLength(2)
      expect(
        afterReplace
          .map((i) => ({ text: i.text, seq: i.seq }))
          .sort((a, b) => a.text.localeCompare(b.text)),
      ).toEqual([
        { text: 'A', seq: null },
        { text: 'B', seq: null },
      ])

      await repo.clearItems(capId)
      expect(await repo.listItems(capId)).toEqual([])
    }))

  it('assign/assignBulk + getEffectiveContentConfig: chọn kế thừa trên Page xoá dòng pool_assignments để nhận lại của nhóm', () =>
    inTx(async (db) => {
      const repo = createPoolsRepository(db)
      const groups = createGroupsRepository(db)
      await db.insert(pages).values([
        { id: 'tp_cfg1', name: 'tp_cfg1' },
        { id: 'tp_cfg2', name: 'tp_cfg2' },
      ])
      const g = await groups.create('Nhóm Config')
      await groups.assignPages(g, ['tp_cfg1', 'tp_cfg2'])

      const groupCap = await repo.create('caption', 'Cap Nhóm', 'random')
      await repo.addItems(groupCap, ['Cap nhóm #nhom'])
      const linkPool = await repo.create('link', 'Link Chung')
      await repo.addItems(linkPool, ['https://link.vn/1'])

      // Nhóm đặt mode random -> cả 2 trang kế thừa.
      await repo.assign({
        ownerType: 'group',
        ownerId: g,
        kind: 'caption',
        poolId: groupCap,
        mode: 'random',
      })
      const eff1 = await repo.getEffectiveContentConfig('tp_cfg1')
      expect(eff1.mode).toBe('random')
      expect(eff1.pool?.id).toBe(groupCap)

      // Trang tp_cfg1 ghi đè thành filename (poolId = null) -> không rơi về nhóm!
      await repo.assign({
        ownerType: 'page',
        ownerId: 'tp_cfg1',
        kind: 'caption',
        poolId: null,
        mode: 'filename',
      })
      expect(await repo.getEffectivePool('tp_cfg1', 'caption')).toBeNull()
      expect((await repo.getEffectiveContentConfig('tp_cfg1')).mode).toBe(
        'filename',
      )

      // Trang chọn "Dùng chung với nhóm trang" (poolId = null, mode = null) -> DELETE dòng Page.
      await repo.assign({
        ownerType: 'page',
        ownerId: 'tp_cfg1',
        kind: 'caption',
        poolId: null,
        mode: null,
      })
      const pageRows = await db
        .select()
        .from(poolAssignments)
        .where(
          and(
            eq(poolAssignments.ownerType, 'page'),
            eq(poolAssignments.ownerId, 'tp_cfg1'),
            eq(poolAssignments.kind, 'caption'),
          ),
        )
      expect(pageRows).toEqual([])
      expect((await repo.getEffectiveContentConfig('tp_cfg1')).pool?.id).toBe(
        groupCap,
      )

      // assignBulk gán filename_link cho cả 2 trang.
      await repo.assignBulk({
        ownerType: 'page',
        ownerIds: ['tp_cfg1', 'tp_cfg2'],
        kind: 'caption',
        poolId: null,
        mode: 'filename_link',
        linkPoolId: linkPool,
      })
      const cfg2 = await repo.getEffectiveContentConfig('tp_cfg2')
      expect(cfg2.mode).toBe('filename_link')
      expect(cfg2.pool).toBeNull()
      expect(cfg2.linkPool?.id).toBe(linkPool)
    }))

  it('pickSequential, pickFromPool, peekMany, summaryForPage hoạt động đồng bộ trên Postgres', () =>
    inTx(async (db) => {
      const repo = createPoolsRepository(db)
      const svc = createPoolsService({
        repo,
        existingOwnerIds: async () => ['tp_e2e'],
        rng: () => 0,
      })
      await db.insert(pages).values({ id: 'tp_e2e', name: 'tp_e2e' })

      const linkPoolId = await repo.create('link', 'Link E2E')
      await repo.addItems(linkPoolId, ['https://a.vn/1', 'https://a.vn/2'])

      const capPoolId = await repo.create('caption', 'Cap E2E', 'random')
      await repo.update(capPoolId, { linkedLinkPoolId: linkPoolId })
      await repo.addItems(capPoolId, ['Nội dung hay #tag'])

      await svc.assign({
        ownerType: 'page',
        ownerId: 'tp_e2e',
        kind: 'caption',
        poolId: capPoolId,
        mode: 'random',
      })

      const peeked = await svc.peekMany(['tp_e2e'], 'caption')
      expect(peeked.tp_e2e?.text).toBe('Nội dung hay\nhttps://a.vn/1\n#tag')
      expect(peeked.tp_e2e?.linkItemId).toBeTruthy()

      const summary = await svc.summaryForPage('tp_e2e')
      expect(summary).toEqual({
        caption: { poolName: 'Cap E2E', itemCount: 1 },
        comment: null,
        link: null,
        contentMode: 'random',
        linkedLinkPoolName: 'Link E2E',
        commentMode: null,
        commentCount: null,
        imageMode: null,
        imagePoolName: null,
        imageCount: null,
      })

      const seqPoolId = await repo.create('caption', 'Seq E2E', 'sequential')
      await repo.importSequential(
        seqPoolId,
        [{ seq: 5, text: 'Câu số 5' }],
        'append',
      )
      expect(await svc.pickSequential(seqPoolId, 5)).toBe('Câu số 5')
      expect((await repo.getItemBySeq(seqPoolId, 5))?.usedRound).toBe(1)
      expect(await svc.pickSequential(seqPoolId, 99)).toBeNull()

      const pickedLink = await svc.pickFromPool(linkPoolId)
      expect(pickedLink).toBe('https://a.vn/1')
    }))

  it('schema đợt 2: posts.comments/sourceFilename, pool_items.media_id SET NULL, pool_assignments.image_pool_id SET NULL, post_target_comments CASCADE', () =>
    inTx(async (db) => {
      await db
        .insert(pages)
        .values({ id: 'tp_w2_schema', name: 'tp_w2_schema' })

      // 1. posts.comments (jsonb) & posts.sourceFilename
      const [post] = await db
        .insert(posts)
        .values({
          kind: 'text',
          content: 'Nội dung mẫu',
          sourceFilename: '01_demo.txt',
          comments: [{ text: 'Tầng 1', mediaId: null }, { text: 'Tầng 2' }],
        })
        .returning()
      expect(post?.sourceFilename).toBe('01_demo.txt')
      expect(post?.comments).toEqual([
        { text: 'Tầng 1', mediaId: null },
        { text: 'Tầng 2' },
      ])

      // 2. pool_items.media_id + ON DELETE SET NULL
      const [imgPool] = await db
        .insert(contentPools)
        .values({ kind: 'comment_image', name: 'Kho Ảnh Cmt' })
        .returning()
      const imgPoolId = imgPool?.id ?? ''

      const [poolMedia] = await db
        .insert(media)
        .values({
          postId: null,
          path: 'uploads/comment-img.jpg',
          mime: 'image/jpeg',
          size: 1234,
          kind: 'image',
        })
        .returning()
      const poolMediaId = poolMedia?.id ?? ''

      const [imgItem] = await db
        .insert(poolItems)
        .values({
          poolId: imgPoolId,
          text: 'comment-img.jpg',
          seq: 1,
          mediaId: poolMediaId,
        })
        .returning()
      expect(imgItem?.mediaId).toBe(poolMediaId)

      await db.delete(media).where(eq(media.id, poolMediaId))
      const [itemAfterMediaDelete] = await db
        .select()
        .from(poolItems)
        .where(eq(poolItems.id, imgItem?.id ?? ''))
      expect(itemAfterMediaDelete?.mediaId).toBeNull()

      // 3. pool_assignments commentCount/imageMode/imagePoolId/imageCount + ON DELETE SET NULL on image_pool_id
      await db.insert(poolAssignments).values({
        ownerType: 'page',
        ownerId: 'tp_w2_schema',
        kind: 'comment',
        poolId: null,
        mode: 'random',
        commentCount: 3,
        imageMode: 'folder_named',
        imagePoolId: imgPoolId,
        imageCount: 2,
      })

      await db.delete(contentPools).where(eq(contentPools.id, imgPoolId))
      const [assignAfterPoolDelete] = await db
        .select()
        .from(poolAssignments)
        .where(
          and(
            eq(poolAssignments.ownerType, 'page'),
            eq(poolAssignments.ownerId, 'tp_w2_schema'),
            eq(poolAssignments.kind, 'comment'),
          ),
        )
      expect(assignAfterPoolDelete).toMatchObject({
        mode: 'random',
        commentCount: 3,
        imageMode: 'folder_named',
        imagePoolId: null,
        imageCount: 2,
      })

      // 4. post_target_comments defaults, media SET NULL, and target ON DELETE CASCADE
      const now = new Date()
      const [target] = await db
        .insert(postTargets)
        .values({
          postId: post?.id ?? '',
          pageId: 'tp_w2_schema',
          scheduledAt: now,
          originalScheduledAt: now,
        })
        .returning()
      const targetId = target?.id ?? ''

      const [cmtMedia] = await db
        .insert(media)
        .values({
          postId: null,
          path: 'uploads/cmt-attach.png',
          mime: 'image/png',
          size: 567,
          kind: 'image',
        })
        .returning()
      const cmtMediaId = cmtMedia?.id ?? ''

      const [c0, c1] = await db
        .insert(postTargetComments)
        .values([
          { targetId, orderIndex: 0, text: 'Bình luận 1', mediaId: cmtMediaId },
          { targetId, orderIndex: 1 },
        ])
        .returning()
      expect(c0?.status).toBe('pending')
      expect(c0?.mediaId).toBe(cmtMediaId)
      expect(c1?.text).toBe('')
      expect(c1?.status).toBe('pending')

      await db.delete(media).where(eq(media.id, cmtMediaId))
      const [c0AfterMediaDelete] = await db
        .select()
        .from(postTargetComments)
        .where(eq(postTargetComments.id, c0?.id ?? ''))
      expect(c0AfterMediaDelete?.mediaId).toBeNull()

      await db.delete(postTargets).where(eq(postTargets.id, targetId))
      const remainingComments = await db
        .select()
        .from(postTargetComments)
        .where(eq(postTargetComments.targetId, targetId))
      expect(remainingComments).toEqual([])
    }))

  it('repository đợt 2: insertImageItems, listItems/getItemBySeq kèm media, remove RETURNING mediaId, applyAssignment & getEffectiveCommentConfig', () =>
    inTx(async (db) => {
      const repo = createPoolsRepository(db)
      const groups = createGroupsRepository(db)
      await db.insert(pages).values([
        { id: 'tp_w2_repo_1', name: 'tp_w2_repo_1' },
        { id: 'tp_w2_repo_2', name: 'tp_w2_repo_2' },
      ])
      const groupId = await groups.create('Nhóm W2 Repo')
      await groups.assignPages(groupId, ['tp_w2_repo_1', 'tp_w2_repo_2'])

      const imgPoolId = await repo.create(
        'comment_image',
        'Ảnh Cmt STT',
        'sequential',
      )
      const cmtPoolId = await repo.create('comment', 'Cmt Seq', 'sequential')
      const linkPoolId = await repo.create('link', 'Link Cmt')
      await repo.update(cmtPoolId, { linkedLinkPoolId: linkPoolId })

      const [m1, m2, m3] = await db
        .insert(media)
        .values([
          {
            postId: null,
            path: '2026-12/a.jpg',
            mime: 'image/jpeg',
            size: 100,
            kind: 'image',
          },
          {
            postId: null,
            path: '2026-12/b.jpg',
            mime: 'image/jpeg',
            size: 200,
            kind: 'image',
          },
          {
            postId: null,
            path: '2026-12/c.jpg',
            mime: 'image/jpeg',
            size: 300,
            kind: 'image',
          },
        ])
        .returning()
      const m1Id = m1?.id ?? ''
      const m2Id = m2?.id ?? ''
      const m3Id = m3?.id ?? ''

      const insertedCount = await repo.insertImageItems?.(imgPoolId, [
        { mediaId: m1Id, text: '01_a.jpg', seq: 1 },
        { mediaId: m2Id, text: '02_b.jpg', seq: 2 },
        { mediaId: m3Id, text: '03_c.jpg', seq: 3 },
      ])
      expect(insertedCount).toBe(3)

      const listed = await repo.listItems(imgPoolId)
      expect(listed).toHaveLength(3)
      expect(listed[0]).toMatchObject({
        text: '01_a.jpg',
        seq: 1,
        mediaId: m1Id,
        mediaUrl: `/api/media/${m1Id}/file`,
      })

      const bySeq = await repo.getItemBySeq(imgPoolId, 2)
      expect(bySeq).toMatchObject({
        text: '02_b.jpg',
        seq: 2,
        mediaId: m2Id,
        mediaPath: '2026-12/b.jpg',
      })

      // removeItem trả về mediaId bị gỡ
      const removedOne = await repo.removeItem(imgPoolId, listed[0]?.id ?? '')
      expect(removedOne).toEqual([m1Id])

      // clearItems trả về danh sách mediaId còn lại
      const cleared = await repo.clearItems(imgPoolId)
      expect(new Set(cleared)).toEqual(new Set([m2Id, m3Id]))

      // Thêm lại 1 ảnh rồi remove pool -> trả về mediaId bị gỡ trước cascade
      await repo.insertImageItems?.(imgPoolId, [
        { mediaId: m1Id, text: '01_a.jpg', seq: 1 },
      ])
      const imgPool2 = await repo.create(
        'comment_image',
        'Ảnh Cmt 2',
        'sequential',
      )
      await repo.insertImageItems?.(imgPool2, [
        { mediaId: m2Id, text: '02_b.jpg', seq: 2 },
      ])
      const removedPoolMedia = await repo.remove(imgPool2)
      expect(removedPoolMedia).toEqual([m2Id])

      // Gán nhóm = stt, trang 1 kế thừa, trang 2 ghi đè folder_named (clear poolId), rồi kế thừa lại
      await repo.assign({
        ownerType: 'group',
        ownerId: groupId,
        kind: 'comment',
        poolId: cmtPoolId,
        mode: 'sequential',
        commentCount: null,
        imageMode: 'stt',
        imagePoolId: imgPoolId,
        imageCount: null,
      })

      const eff1 = await repo.getEffectiveCommentConfig?.('tp_w2_repo_1')
      expect(eff1).toMatchObject({
        mode: 'sequential',
        commentCount: null,
        imageMode: 'stt',
        imageCount: null,
      })
      expect(eff1?.pool?.id).toBe(cmtPoolId)
      expect(eff1?.imagePool?.id).toBe(imgPoolId)
      expect(eff1?.linkedLinkPool?.id).toBe(linkPoolId)

      await repo.assign({
        ownerType: 'page',
        ownerId: 'tp_w2_repo_2',
        kind: 'comment',
        poolId: null,
        mode: null,
        commentCount: null,
        imageMode: 'folder_named',
        imagePoolId: imgPoolId,
        imageCount: 4,
      })
      const eff2 = await repo.getEffectiveCommentConfig?.('tp_w2_repo_2')
      expect(eff2).toMatchObject({
        mode: null,
        pool: null,
        commentCount: null,
        imageMode: 'folder_named',
        imageCount: 4,
        linkedLinkPool: null,
      })
      expect(eff2?.imagePool?.id).toBe(imgPoolId)

      // Chọn kế thừa -> DELETE dòng Page -> nhận lại stt của nhóm
      await repo.assign({
        ownerType: 'page',
        ownerId: 'tp_w2_repo_2',
        kind: 'comment',
        poolId: null,
        mode: null,
        imageMode: null,
      })
      const eff2Inherited =
        await repo.getEffectiveCommentConfig?.('tp_w2_repo_2')
      expect(eff2Inherited?.imageMode).toBe('stt')
      expect(eff2Inherited?.pool?.id).toBe(cmtPoolId)
    }))

  it('listAssignments giữ commentCount: null cho comment random, không rò sang caption, và getEffectiveCommentConfig fallback v1 = 1', () =>
    inTx(async (db) => {
      const repo = createPoolsRepository(db)
      await db.insert(pages).values([
        { id: 'tp_cc_all', name: 'tp_cc_all' },
        { id: 'tp_cc_v1', name: 'tp_cc_v1' },
        { id: 'tp_cc_seq', name: 'tp_cc_seq' },
      ])

      const capPool = await repo.create('caption', 'Cap Rnd', 'random')
      const cmtRndPool = await repo.create('comment', 'Cmt Rnd', 'random')
      const cmtSeqPool = await repo.create('comment', 'Cmt Seq', 'sequential')

      await repo.assign({
        ownerType: 'page',
        ownerId: 'tp_cc_all',
        kind: 'caption',
        poolId: capPool,
        mode: 'random',
      })
      await repo.assign({
        ownerType: 'page',
        ownerId: 'tp_cc_all',
        kind: 'comment',
        poolId: cmtRndPool,
        mode: 'random',
        commentCount: null,
      })

      // Dòng v1 legacy (mode = null, commentCount = null)
      await db.insert(poolAssignments).values([
        {
          ownerType: 'page',
          ownerId: 'tp_cc_v1',
          kind: 'comment',
          poolId: cmtRndPool,
          mode: null,
          commentCount: null,
        },
        {
          ownerType: 'page',
          ownerId: 'tp_cc_seq',
          kind: 'comment',
          poolId: cmtSeqPool,
          mode: null,
          commentCount: null,
        },
      ])

      const listed = (await repo.listAssignments()).filter((a) =>
        ['tp_cc_all', 'tp_cc_v1', 'tp_cc_seq'].includes(a.ownerId),
      )

      const capAll = listed.find(
        (a) => a.ownerId === 'tp_cc_all' && a.kind === 'caption',
      )
      expect(capAll).toEqual({
        ownerType: 'page',
        ownerId: 'tp_cc_all',
        kind: 'caption',
        poolId: capPool,
        mode: 'random',
      })
      expect('commentCount' in (capAll ?? {})).toBe(false)

      const cmtAll = listed.find(
        (a) => a.ownerId === 'tp_cc_all' && a.kind === 'comment',
      )
      expect(cmtAll).toEqual({
        ownerType: 'page',
        ownerId: 'tp_cc_all',
        kind: 'comment',
        poolId: cmtRndPool,
        mode: 'random',
        commentCount: null,
      })
      expect('commentCount' in (cmtAll ?? {})).toBe(true)

      const cmtV1 = listed.find((a) => a.ownerId === 'tp_cc_v1')
      expect(cmtV1).toEqual({
        ownerType: 'page',
        ownerId: 'tp_cc_v1',
        kind: 'comment',
        poolId: cmtRndPool,
      })
      expect('commentCount' in (cmtV1 ?? {})).toBe(false)

      expect(await repo.getEffectiveCommentConfig?.('tp_cc_all')).toMatchObject(
        {
          mode: 'random',
          commentCount: null,
        },
      )
      expect(await repo.getEffectiveCommentConfig?.('tp_cc_v1')).toMatchObject({
        mode: 'random',
        commentCount: 1,
      })
      expect(await repo.getEffectiveCommentConfig?.('tp_cc_seq')).toMatchObject(
        {
          mode: 'sequential',
          commentCount: null,
        },
      )
    }))
})
