import { describe, expect, it } from 'vitest'
import type { PoolItemRow, PoolsRepository } from './pools.repository'
import { createPoolsService } from './pools.service'

/** Kho giả trong bộ nhớ: items theo `${pageId}:${kind}`. */
function setup(items: Record<string, PoolItemRow[]>) {
  const repo = {
    getEffectiveItems: async (pageId: string, kind: string) =>
      items[`${pageId}:${kind}`] ?? [],
    markUsed: async (id: string, oldRound: number, newRound: number) => {
      for (const list of Object.values(items)) {
        const it = list.find((x) => x.id === id)
        if (it && it.usedRound === oldRound) {
          it.usedRound = newRound
          return true
        }
      }
      return false
    },
  } as unknown as PoolsRepository
  return createPoolsService({
    repo,
    existingOwnerIds: async () => [],
    rng: () => 0,
  })
}

describe('poolsService.pick/peekMany', () => {
  it('xoay vòng, tiêu thụ khi pick, không tiêu thụ khi peekMany', async () => {
    const items = {
      'p1:caption': [
        { id: 'a', text: 'A', usedRound: 0 },
        { id: 'b', text: 'B', usedRound: 0 },
      ],
    }
    const svc = setup(items)
    expect((await svc.peekMany(['p1'], 'caption')).p1?.text).toBe('A')
    expect(items['p1:caption'].map((i) => i.usedRound)).toEqual([0, 0])
    expect(await svc.pick('p1', 'caption')).toBe('A')
    expect(await svc.pick('p1', 'caption')).toBe('B')
    expect(items['p1:caption'].map((i) => i.usedRound)).toEqual([1, 1])
  })

  it('kho rỗng hoặc không có kho ⇒ null, không ném lỗi', async () => {
    const svc = setup({ 'p1:caption': [] })
    expect(await svc.pick('p1', 'caption')).toBeNull()
    expect(await svc.pick('p9', 'comment')).toBeNull()
  })

  it('mục spintax được render', async () => {
    const svc = setup({
      'p1:caption': [{ id: 'a', text: '{x|y}', usedRound: 0 }],
    })
    expect(await svc.pick('p1', 'caption')).toBe('x')
  })

  it('update trượt (bốc song song) ⇒ bốc lại', async () => {
    const items = {
      'p1:caption': [{ id: 'a', text: 'A', usedRound: 0 }],
    }
    let first = true
    const repo = {
      getEffectiveItems: async () => items['p1:caption'],
      markUsed: async (_id: string, old: number, nw: number) => {
        if (first) {
          first = false
          // Tiến trình khác đã tăng trước.
          const it = items['p1:caption'][0]
          if (it) it.usedRound = 1
          return false
        }
        return old === items['p1:caption'][0]?.usedRound && nw > old
      },
    } as unknown as PoolsRepository
    const svc = createPoolsService({
      repo,
      existingOwnerIds: async () => [],
      rng: () => 0,
    })
    expect(await svc.pick('p1', 'caption')).toBe('A')
  })
})

describe('poolsService.assign', () => {
  it('chủ sở hữu không tồn tại ⇒ 400 not_found', async () => {
    const svc = createPoolsService({
      repo: {} as PoolsRepository,
      existingOwnerIds: async () => [],
    })
    await expect(
      svc.assign({
        ownerType: 'page',
        ownerId: 'zzz',
        kind: 'caption',
        poolId: null,
      }),
    ).rejects.toMatchObject({ status: 400, code: 'not_found' })
  })
})

describe('poolsService.peekMany mô phỏng xoay vòng', () => {
  it('các trang chung kho nhận mục kế tiếp nhau, không ghi DB', async () => {
    const shared = [
      { id: 'a', text: 'A', usedRound: 0 },
      { id: 'b', text: 'B', usedRound: 0 },
    ]
    const svc = setup({ 'p1:caption': shared, 'p2:caption': shared })
    const r = await svc.peekMany(['p1', 'p2', 'p3'], 'caption')
    expect([r.p1?.id, r.p2?.id, r.p3]).toEqual(['a', 'b', null])
    expect(shared.map((i) => i.usedRound)).toEqual([0, 0])
  })
})

describe('poolsService.summaryForPage', () => {
  const pool = (name: string, itemCount: number) => ({
    id: name,
    kind: 'comment',
    name,
    itemCount,
  })
  const mk = (known: string[]) =>
    createPoolsService({
      repo: {
        // Trang p1 chỉ có kho comment (qua nhóm); kho hiệu lực do repo quyết định.
        getEffectivePool: async (_p: string, kind: string) =>
          kind === 'comment' ? pool('Kho comment nhóm', 4) : null,
      } as unknown as PoolsRepository,
      existingOwnerIds: async (_t, ids) => ids.filter((i) => known.includes(i)),
    })

  it('trang chỉ có kho comment qua nhóm ⇒ caption/link null, comment đúng tên', async () => {
    expect(await mk(['p1']).summaryForPage('p1')).toEqual({
      caption: null,
      comment: { poolName: 'Kho comment nhóm', itemCount: 4 },
      link: null,
    })
  })

  it('trang không tồn tại ⇒ 404', async () => {
    await expect(mk([]).summaryForPage('zz')).rejects.toMatchObject({
      status: 404,
    })
  })
})
