import type { ContentMode, PoolDto } from '@tap/shared'
import { describe, expect, it, vi } from 'vitest'
import type {
  EffectiveCommentConfig,
  EffectiveContentConfig,
  PoolItemRow,
  PoolsRepository,
} from './pools.repository'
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
      contentMode: null,
      linkedLinkPoolName: null,
      commentMode: null,
      commentCount: null,
      imageMode: null,
      imagePoolName: null,
      imageCount: null,
    })
  })

  it('trang không tồn tại ⇒ 404', async () => {
    await expect(mk([]).summaryForPage('zz')).rejects.toMatchObject({
      status: 404,
    })
  })

  it('trả thêm contentMode và linkedLinkPoolName cho filename_link và random có gắn link pool', async () => {
    const cfg = (
      mode: ContentMode | null,
      pool: PoolDto | null,
      linkPool: PoolDto | null,
    ): EffectiveContentConfig => ({ mode, pool, linkPool })

    const linkPool: PoolDto = {
      id: 'lp1',
      kind: 'link',
      name: 'Kho Link Chính',
      strategy: 'random',
      linkedLinkPoolId: null,
      itemCount: 3,
    }
    const capPool: PoolDto = {
      id: 'cp1',
      kind: 'caption',
      name: 'Kho Caption',
      strategy: 'random',
      linkedLinkPoolId: 'lp1',
      itemCount: 5,
    }

    const svcFilenameLink = createPoolsService({
      repo: {
        getEffectiveContentConfig: async () =>
          cfg('filename_link', null, linkPool),
        getEffectivePool: async () => null,
      } as unknown as PoolsRepository,
      existingOwnerIds: async () => ['p1'],
    })
    expect(await svcFilenameLink.summaryForPage('p1')).toEqual({
      caption: null,
      comment: null,
      link: null,
      contentMode: 'filename_link',
      linkedLinkPoolName: 'Kho Link Chính',
      commentMode: null,
      commentCount: null,
      imageMode: null,
      imagePoolName: null,
      imageCount: null,
    })

    const svcRandomLinked = createPoolsService({
      repo: {
        getEffectiveContentConfig: async () => cfg('random', capPool, linkPool),
        getEffectivePool: async () => null,
      } as unknown as PoolsRepository,
      existingOwnerIds: async () => ['p1'],
    })
    expect(await svcRandomLinked.summaryForPage('p1')).toEqual({
      caption: { poolName: 'Kho Caption', itemCount: 5 },
      comment: null,
      link: null,
      contentMode: 'random',
      linkedLinkPoolName: 'Kho Link Chính',
      commentMode: null,
      commentCount: null,
      imageMode: null,
      imagePoolName: null,
      imageCount: null,
    })

    const imgPool: PoolDto = {
      id: 'ip1',
      kind: 'comment_image',
      name: 'Kho Ảnh Cmt',
      strategy: 'random',
      linkedLinkPoolId: null,
      itemCount: 8,
    }
    const cmtCfg: EffectiveCommentConfig = {
      mode: 'random',
      pool: {
        id: 'cm1',
        kind: 'comment',
        name: 'Kho Cmt',
        strategy: 'random',
        linkedLinkPoolId: null,
        itemCount: 6,
      },
      commentCount: 3,
      imageMode: 'folder_named',
      imagePool: imgPool,
      imageCount: 2,
      linkedLinkPool: null,
    }
    const svcCommentSummary = createPoolsService({
      repo: {
        getEffectiveContentConfig: async () => cfg(null, null, null),
        getEffectiveCommentConfig: async () => cmtCfg,
        getEffectivePool: async () => null,
      } as unknown as PoolsRepository,
      existingOwnerIds: async () => ['p1'],
    })
    expect(await svcCommentSummary.summaryForPage('p1')).toEqual({
      caption: null,
      comment: { poolName: 'Kho Cmt', itemCount: 6 },
      link: null,
      contentMode: null,
      linkedLinkPoolName: null,
      commentMode: 'random',
      commentCount: 3,
      imageMode: 'folder_named',
      imagePoolName: 'Kho Ảnh Cmt',
      imageCount: 2,
    })
  })
})

const ID_1 = '11111111-1111-4111-8111-111111111111'
const ID_2 = '22222222-2222-4222-8222-222222222222'
const ID_3 = '33333333-3333-4333-8333-333333333333'

describe('bio pools', () => {
  const bioPool: PoolDto = {
    id: ID_1,
    kind: 'bio',
    name: 'Bio',
    strategy: 'random',
    linkedLinkPoolId: null,
    itemCount: 0,
  }

  function setupBioPool() {
    const repo = {
      get: async (id: string): Promise<PoolDto> =>
        id === ID_2 ? { ...bioPool, id, kind: 'link' } : bioPool,
      create: vi.fn(async () => ID_1),
      update: vi.fn(),
      assign: vi.fn(),
      addItems: vi.fn(async () => 1),
      replaceItems: vi.fn(async () => 1),
      importSequential: vi.fn(async () => ({ added: 1, updated: 0, total: 1 })),
    }
    const svc = createPoolsService({
      repo: repo as unknown as PoolsRepository,
      existingOwnerIds: async (_type, ids) => ids,
    })
    return { repo, svc }
  }

  it.each(['addItems', 'replaceItems'] as const)(
    '%s enforces the bio limit before writing',
    async (method) => {
      const { repo, svc } = setupBioPool()
      const bio = 'a'.repeat(255)
      await svc[method](ID_1, [bio])
      expect(repo[method]).toHaveBeenCalledWith(ID_1, [bio])
      await expect(
        svc[method](ID_1, ['valid', '  ', `${bio}a`]),
      ).rejects.toMatchObject({
        status: 400,
        code: 'bio_too_long',
        message: expect.stringMatching(/^Mục 3\b/),
      })
      expect(repo[method]).toHaveBeenCalledTimes(1)
    },
  )

  it('requires random strategy on create and update', async () => {
    const { repo, svc } = setupBioPool()
    await expect(svc.create('bio', 'Bio')).resolves.toEqual(bioPool)
    expect(repo.create).toHaveBeenCalledWith('bio', 'Bio', 'random')
    await expect(svc.create('bio', 'Bio', 'sequential')).rejects.toMatchObject({
      status: 400,
    })
    await expect(
      svc.update(ID_1, { strategy: 'sequential' }),
    ).rejects.toMatchObject({ status: 400 })
  })

  it('rejects attaching a link pool', async () => {
    const { svc } = setupBioPool()
    await expect(
      svc.update(ID_1, { linkedLinkPoolId: ID_2 }),
    ).rejects.toMatchObject({ status: 400 })
  })

  it('rejects creating an assignment under the bio kind', async () => {
    const { repo, svc } = setupBioPool()
    await expect(
      svc.assign({
        ownerType: 'page',
        ownerId: ID_2,
        kind: 'bio',
        poolId: null,
      }),
    ).rejects.toMatchObject({ status: 400 })
    expect(repo.assign).not.toHaveBeenCalled()
  })

  it('rejects sequential import', async () => {
    const { svc } = setupBioPool()
    await expect(
      svc.importSequential(ID_1, [{ seq: 1, text: 'Bio' }], 'append'),
    ).rejects.toMatchObject({ status: 400 })
  })
})

describe('poolsService mở rộng (create, update, items, assign, sequential)', () => {
  it('create hỗ trợ strategy = sequential cho caption/comment; từ chối sequential cho link', async () => {
    const createMock = vi.fn(async () => ID_1)
    const createdPool: PoolDto = {
      id: ID_1,
      kind: 'caption',
      name: 'Kho STT',
      strategy: 'sequential',
      linkedLinkPoolId: null,
      itemCount: 0,
    }
    const svc = createPoolsService({
      repo: {
        create: createMock,
        get: async () => createdPool,
      } as unknown as PoolsRepository,
      existingOwnerIds: async () => [],
    })

    const res = await svc.create('caption', '  Kho STT  ', 'sequential')
    expect(createMock).toHaveBeenCalledWith('caption', 'Kho STT', 'sequential')
    expect(res.strategy).toBe('sequential')

    await expect(
      svc.create('link', 'Kho Link', 'sequential'),
    ).rejects.toMatchObject({ status: 400 })
  })

  it('update đổi strategy không chạm items; gán linkedLinkPoolId từ chối 400 nếu kho đích không phải link', async () => {
    const capPool: PoolDto = {
      id: ID_1,
      kind: 'caption',
      name: 'Cap',
      strategy: 'random',
      linkedLinkPoolId: null,
      itemCount: 2,
    }
    const commentPool: PoolDto = {
      id: ID_2,
      kind: 'comment',
      name: 'Cmt',
      strategy: 'random',
      linkedLinkPoolId: null,
      itemCount: 1,
    }
    const linkPool: PoolDto = {
      id: ID_3,
      kind: 'link',
      name: 'Link',
      strategy: 'random',
      linkedLinkPoolId: null,
      itemCount: 1,
    }
    const updateMock = vi.fn(async () => {})
    const svc = createPoolsService({
      repo: {
        get: async (id: string) =>
          id === ID_1
            ? capPool
            : id === ID_2
              ? commentPool
              : id === ID_3
                ? linkPool
                : null,
        update: updateMock,
      } as unknown as PoolsRepository,
      existingOwnerIds: async () => [],
    })

    await svc.update(ID_1, { strategy: 'sequential' })
    expect(updateMock).toHaveBeenCalledWith(ID_1, { strategy: 'sequential' })

    await expect(
      svc.update(ID_1, { linkedLinkPoolId: ID_2 }),
    ).rejects.toMatchObject({ status: 400 })

    await expect(
      svc.update(ID_3, { linkedLinkPoolId: ID_3 }),
    ).rejects.toMatchObject({ status: 400 })

    await svc.update(ID_1, { linkedLinkPoolId: ID_3 })
    expect(updateMock).toHaveBeenCalledWith(ID_1, { linkedLinkPoolId: ID_3 })
  })

  it('replaceItems & clearItems', async () => {
    const replaceMock = vi.fn(
      async (_id: string, texts: string[]) => texts.length,
    )
    const clearMock = vi.fn(async () => {})
    const svc = createPoolsService({
      repo: {
        get: async () => ({
          id: ID_1,
          kind: 'caption',
          name: 'Cap',
          itemCount: 0,
        }),
        replaceItems: replaceMock,
        clearItems: clearMock,
      } as unknown as PoolsRepository,
      existingOwnerIds: async () => [],
    })

    const r1 = await svc.replaceItems(ID_1, ['  một  ', '', '  hai\ndòng 2 '])
    expect(replaceMock).toHaveBeenCalledWith(ID_1, ['một', 'hai\ndòng 2'])
    expect(r1).toEqual({ added: 2, total: 2 })

    const r2 = await svc.replaceItems(ID_1, 'Block 1\n\n  \nBlock 2')
    expect(replaceMock).toHaveBeenCalledWith(ID_1, ['Block 1', 'Block 2'])
    expect(r2).toEqual({ added: 2, total: 2 })

    await svc.clearItems(ID_1)
    expect(clearMock).toHaveBeenCalledWith(ID_1)
  })

  it('importSequential kiểm tra seq hợp lệ, không cho trùng seq, từ chối lỗi định dạng 400/409', async () => {
    const importMock = vi.fn(async () => ({ added: 2, updated: 0, total: 2 }))
    const svc = createPoolsService({
      repo: {
        get: async (id: string) =>
          id === ID_1
            ? { id: ID_1, kind: 'caption', name: 'Cap', itemCount: 0 }
            : { id: ID_2, kind: 'link', name: 'Link', itemCount: 0 },
        importSequential: importMock,
      } as unknown as PoolsRepository,
      existingOwnerIds: async () => [],
    })

    await expect(
      svc.importSequential(
        ID_1,
        [
          { seq: 1, text: 'A' },
          { seq: 1, text: 'B' },
        ],
        'append',
      ),
    ).rejects.toMatchObject({ status: 409, code: 'duplicate_seq' })

    await expect(
      svc.importSequential(ID_1, [{ seq: 0, text: 'A' }], 'append'),
    ).rejects.toMatchObject({ status: 400 })

    await expect(
      svc.importSequential(
        ID_1,
        { rawText: '1. Hợp lệ\n\nThiếu số', format: 'txt' },
        'replace',
      ),
    ).rejects.toMatchObject({ status: 400 })

    await expect(
      svc.importSequential(ID_2, [{ seq: 1, text: 'https://a.vn' }], 'append'),
    ).rejects.toMatchObject({ status: 400 })

    const ok = await svc.importSequential(
      ID_1,
      { rawText: '1. Một\n\n2. Hai', format: 'txt' },
      'append',
    )
    expect(importMock).toHaveBeenCalledWith(
      ID_1,
      [
        { seq: 1, text: 'Một' },
        { seq: 2, text: 'Hai' },
      ],
      'append',
    )
    expect(ok).toEqual({ added: 2, updated: 0, total: 2 })
  })

  it('assign với mode = null & poolId = null chuyển xuống repo để xoá; filename_link bắt buộc linkPoolId', async () => {
    const assignMock = vi.fn(async () => {})
    const assignBulkMock = vi.fn(async () => {})
    const svc = createPoolsService({
      repo: {
        get: async (id: string) =>
          id === ID_1
            ? { id: ID_1, kind: 'caption', name: 'Cap', itemCount: 0 }
            : id === ID_2
              ? { id: ID_2, kind: 'link', name: 'Link', itemCount: 0 }
              : null,
        assign: assignMock,
        assignBulk: assignBulkMock,
      } as unknown as PoolsRepository,
      existingOwnerIds: async (_t, ids) => ids.filter((id) => id !== 'missing'),
    })

    await svc.assign({
      ownerType: 'page',
      ownerId: 'p1',
      kind: 'caption',
      poolId: null,
      mode: null,
    })
    expect(assignMock).toHaveBeenCalledWith({
      ownerType: 'page',
      ownerId: 'p1',
      kind: 'caption',
      poolId: null,
      mode: null,
      linkPoolId: null,
    })

    await expect(
      svc.assign({
        ownerType: 'page',
        ownerId: 'p1',
        kind: 'caption',
        poolId: null,
        mode: 'filename_link',
        linkPoolId: ID_1,
      }),
    ).rejects.toMatchObject({ status: 400 })

    await svc.assign({
      ownerType: 'page',
      ownerId: 'p1',
      kind: 'caption',
      poolId: null,
      mode: 'filename_link',
      linkPoolId: ID_2,
    })
    expect(assignMock).toHaveBeenCalledWith({
      ownerType: 'page',
      ownerId: 'p1',
      kind: 'caption',
      poolId: null,
      mode: 'filename_link',
      linkPoolId: ID_2,
    })

    await expect(
      svc.assignBulk({
        ownerType: 'page',
        ownerIds: ['p1', 'missing'],
        kind: 'caption',
        poolId: null,
        mode: 'filename',
      }),
    ).rejects.toMatchObject({ status: 400, code: 'not_found' })

    await svc.assignBulk({
      ownerType: 'page',
      ownerIds: ['p1', 'p2', 'p1'],
      kind: 'caption',
      poolId: null,
      mode: 'filename',
    })
    expect(assignBulkMock).toHaveBeenCalledWith({
      ownerType: 'page',
      ownerIds: ['p1', 'p2'],
      kind: 'caption',
      poolId: null,
      mode: 'filename',
      linkPoolId: null,
    })
  })

  it('pickSequential khớp đúng seq và đánh dấu usedRound, trả null nếu không khớp (không fallback)', async () => {
    const rows: PoolItemRow[] = [
      { id: 'item-1', text: '{A|B}', usedRound: 0, seq: 1 },
      { id: 'item-7', text: 'Số {7|8}', usedRound: 2, seq: 7 },
    ]
    const svc = createPoolsService({
      repo: {
        getItemBySeq: async (_poolId: string, seq: number) =>
          rows.find((r) => r.seq === seq) ?? null,
        markUsed: async (id: string, oldRound: number, newRound: number) => {
          const it = rows.find((r) => r.id === id)
          if (it && it.usedRound === oldRound) {
            it.usedRound = newRound
            return true
          }
          return false
        },
      } as unknown as PoolsRepository,
      existingOwnerIds: async () => [],
      rng: () => 0,
    })

    expect(await svc.pickSequential(ID_1, 7)).toBe('Số 7')
    expect(rows.find((r) => r.id === 'item-7')?.usedRound).toBe(3)
    expect(await svc.pickSequential(ID_1, 99)).toBeNull()
    expect(rows.find((r) => r.id === 'item-1')?.usedRound).toBe(0)
  })

  it('peekMany("caption") tôn trọng effectiveContentConfig: filename/sequential trả null; random + linkedLinkPoolId ghép link trước #hashtag', async () => {
    const capItems: PoolItemRow[] = [
      { id: 'c1', text: 'Nội dung {hay|tuyệt} #phim #hot', usedRound: 0 },
      { id: 'c2', text: 'Bài số 2', usedRound: 0 },
    ]
    const linkItems: PoolItemRow[] = [
      { id: 'l1', text: 'https://a.vn/1', usedRound: 0 },
      { id: 'l2', text: 'https://a.vn/2', usedRound: 0 },
    ]
    const capPool: PoolDto = {
      id: 'cap-pool',
      kind: 'caption',
      name: 'Cap',
      strategy: 'random',
      linkedLinkPoolId: 'link-pool',
      itemCount: 2,
    }
    const seqPool: PoolDto = {
      id: 'seq-pool',
      kind: 'caption',
      name: 'Seq',
      strategy: 'sequential',
      linkedLinkPoolId: null,
      itemCount: 1,
    }
    const linkPool: PoolDto = {
      id: 'link-pool',
      kind: 'link',
      name: 'Link',
      strategy: 'random',
      linkedLinkPoolId: null,
      itemCount: 2,
    }

    const configs: Record<string, EffectiveContentConfig> = {
      p_file: { mode: 'filename', pool: null, linkPool: null },
      p_seq: { mode: 'sequential', pool: seqPool, linkPool: null },
      p_rnd1: { mode: 'random', pool: capPool, linkPool: linkPool },
      p_rnd2: { mode: 'random', pool: capPool, linkPool: linkPool },
    }

    const svc = createPoolsService({
      repo: {
        getEffectiveContentConfig: async (pageId: string) =>
          configs[pageId] ?? { mode: null, pool: null, linkPool: null },
        getPoolItems: async (poolId: string) =>
          poolId === 'cap-pool'
            ? capItems
            : poolId === 'link-pool'
              ? linkItems
              : ([] as PoolItemRow[]),
      } as unknown as PoolsRepository,
      existingOwnerIds: async () => [],
      rng: () => 0,
    })

    const res = await svc.peekMany(
      ['p_file', 'p_seq', 'p_rnd1', 'p_rnd2'],
      'caption',
    )
    expect(res.p_file).toBeNull()
    expect(res.p_seq).toBeNull()
    expect(res.p_rnd1).toEqual({
      id: 'c1',
      text: 'Nội dung hay\nhttps://a.vn/1\n#phim #hot',
      linkItemId: 'l1',
    })
    expect(res.p_rnd2).toEqual({
      id: 'c2',
      text: 'Bài số 2\nhttps://a.vn/2',
      linkItemId: 'l2',
    })
    // Không ghi DB
    expect(capItems.every((i) => i.usedRound === 0)).toBe(true)
    expect(linkItems.every((i) => i.usedRound === 0)).toBe(true)
  })

  it('peekMany(..., { raw: true }) trả baseText cho caption, giữ nguyên template chưa render và linkedLinkPoolId cho comment; pick({ raw: true }) không pre-render; peekFromPools xoay vòng theo poolId', async () => {
    const capItems: PoolItemRow[] = [
      { id: 'c1', text: 'Nội dung {hay|tuyệt} #hot', usedRound: 0 },
    ]
    const capLinkItems: PoolItemRow[] = [
      { id: 'cl1', text: 'https://cap.vn/1', usedRound: 0 },
    ]
    const cmtItems: PoolItemRow[] = [
      { id: 'm1', text: 'Xem \\{link\\} \\[r] [d] {caption}', usedRound: 0 },
    ]
    const cmtLinkItems: PoolItemRow[] = [
      { id: 'ml1', text: 'https://cmt.vn/1', usedRound: 0 },
      { id: 'ml2', text: 'https://cmt.vn/2', usedRound: 0 },
    ]
    const capPool: PoolDto = {
      id: 'cap-pool',
      kind: 'caption',
      name: 'Cap',
      strategy: 'random',
      linkedLinkPoolId: 'cap-link-pool',
      itemCount: 1,
    }
    const capLinkPool: PoolDto = {
      id: 'cap-link-pool',
      kind: 'link',
      name: 'CapLink',
      strategy: 'random',
      linkedLinkPoolId: null,
      itemCount: 1,
    }
    const cmtPool: PoolDto = {
      id: 'cmt-pool',
      kind: 'comment',
      name: 'Cmt',
      strategy: 'random',
      linkedLinkPoolId: 'cmt-link-pool',
      itemCount: 1,
    }

    const svc = createPoolsService({
      repo: {
        getEffectiveContentConfig: async () => ({
          mode: 'random',
          pool: capPool,
          linkPool: capLinkPool,
        }),
        getEffectivePool: async (_p: string, kind: string) =>
          kind === 'comment' ? cmtPool : null,
        getEffectiveItems: async (_p: string, kind: string) =>
          kind === 'comment' ? cmtItems : [],
        getPoolItems: async (poolId: string) => {
          if (poolId === 'cap-pool') return capItems
          if (poolId === 'cap-link-pool') return capLinkItems
          if (poolId === 'cmt-link-pool') return cmtLinkItems
          return []
        },
        markUsed: async (id: string, oldRound: number, newRound: number) => {
          const it = cmtItems.find((x) => x.id === id)
          if (it && it.usedRound === oldRound) {
            it.usedRound = newRound
            return true
          }
          return false
        },
      } as unknown as PoolsRepository,
      existingOwnerIds: async () => [],
      rng: () => 0,
    })

    const rawCap = await svc.peekMany(['p1'], 'caption', { raw: true })
    expect(rawCap.p1).toEqual({
      id: 'c1',
      text: 'Nội dung hay\nhttps://cap.vn/1\n#hot',
      baseText: 'Nội dung hay #hot',
      linkItemId: 'cl1',
    })

    const rawCmt = await svc.peekMany(['p1'], 'comment', { raw: true })
    expect(rawCmt.p1).toEqual({
      id: 'm1',
      text: 'Xem \\{link\\} \\[r] [d] {caption}',
      linkedLinkPoolId: 'cmt-link-pool',
    })

    const pickedRaw = await svc.pick('p1', 'comment', { raw: true })
    expect(pickedRaw).toBe('Xem \\{link\\} \\[r] [d] {caption}')
    expect(cmtItems[0]?.usedRound).toBe(1)

    const peekedLinks = await svc.peekFromPools({
      p1: 'cmt-link-pool',
      p2: 'cmt-link-pool',
    })
    expect(peekedLinks).toEqual({
      p1: { id: 'ml1', text: 'https://cmt.vn/1' },
      p2: { id: 'ml2', text: 'https://cmt.vn/2' },
    })
    expect(cmtLinkItems.every((i) => i.usedRound === 0)).toBe(true)
  })
})

const ID_4 = '44444444-4444-4444-8444-444444444444'
const MEDIA_1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const MEDIA_2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'

describe('poolsService đợt 2: comment_image, addImageItems, normalizeAssignment comment & pickManyFromPool', () => {
  it('chặn linkedLinkPoolId trên link/comment_image và chặn addItems/replaceItems/importSequential trên comment_image', async () => {
    const imgPool: PoolDto = {
      id: ID_1,
      kind: 'comment_image',
      name: 'Ảnh Cmt',
      strategy: 'random',
      linkedLinkPoolId: null,
      itemCount: 0,
    }
    const linkPool: PoolDto = {
      id: ID_3,
      kind: 'link',
      name: 'Link',
      strategy: 'random',
      linkedLinkPoolId: null,
      itemCount: 0,
    }
    const svc = createPoolsService({
      repo: {
        get: async (id: string) =>
          id === ID_1 ? imgPool : id === ID_3 ? linkPool : null,
      } as unknown as PoolsRepository,
      existingOwnerIds: async () => [],
    })

    await expect(
      svc.update(ID_1, { linkedLinkPoolId: ID_3 }),
    ).rejects.toMatchObject({ status: 400 })
    await expect(
      svc.update(ID_3, { linkedLinkPoolId: ID_3 }),
    ).rejects.toMatchObject({ status: 400 })
    await expect(svc.addItems(ID_1, ['text'])).rejects.toMatchObject({
      status: 400,
    })
    await expect(svc.replaceItems(ID_1, ['text'])).rejects.toMatchObject({
      status: 400,
    })
    await expect(
      svc.importSequential(ID_1, [{ seq: 1, text: 'text' }], 'append'),
    ).rejects.toMatchObject({ status: 400 })
  })

  it('addImageItems kiểm tra loại kho, media hợp lệ, tự trích STT khi sequential, bắt 409 duplicate_seq, và xoá seq khi random', async () => {
    const inserted: Array<{
      mediaId: string
      text: string
      seq: number | null
    }> = []
    const seqImgPool: PoolDto = {
      id: ID_1,
      kind: 'comment_image',
      name: 'Ảnh STT',
      strategy: 'sequential',
      linkedLinkPoolId: null,
      itemCount: 0,
    }
    const rndImgPool: PoolDto = {
      id: ID_2,
      kind: 'comment_image',
      name: 'Ảnh Random',
      strategy: 'random',
      linkedLinkPoolId: null,
      itemCount: 0,
    }
    const cmtPool: PoolDto = {
      id: ID_3,
      kind: 'comment',
      name: 'Cmt',
      strategy: 'random',
      linkedLinkPoolId: null,
      itemCount: 0,
    }
    let simulatePg23505 = false
    const svc = createPoolsService({
      repo: {
        get: async (id: string) =>
          id === ID_1
            ? seqImgPool
            : id === ID_2
              ? rndImgPool
              : id === ID_3
                ? cmtPool
                : null,
        insertImageItems: async (
          _poolId: string,
          items: Array<{ mediaId: string; text: string; seq: number | null }>,
        ) => {
          if (simulatePg23505) {
            throw { code: '23505' }
          }
          inserted.push(...items)
          return items.length
        },
      } as unknown as PoolsRepository,
      existingOwnerIds: async () => [],
      checkMedia: async () => [
        { id: MEDIA_1, kind: 'image', deletedAt: null },
        { id: MEDIA_2, kind: 'image', deletedAt: null },
        {
          id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
          kind: 'video',
          deletedAt: null,
        },
        {
          id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
          kind: 'image',
          deletedAt: new Date(),
        },
      ],
    })

    // Không phải kho comment_image -> 400
    await expect(
      svc.addImageItems(ID_3, [{ mediaId: MEDIA_1, filename: '01_a.jpg' }]),
    ).rejects.toMatchObject({ status: 400 })

    // Media video hoặc đã xoá hoặc không tồn tại -> 400
    await expect(
      svc.addImageItems(ID_1, [
        {
          mediaId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
          filename: '01_vid.jpg',
        },
      ]),
    ).rejects.toMatchObject({ status: 400 })
    await expect(
      svc.addImageItems(ID_1, [
        {
          mediaId: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
          filename: '01_del.jpg',
        },
      ]),
    ).rejects.toMatchObject({ status: 400 })
    await expect(
      svc.addImageItems(ID_1, [
        {
          mediaId: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
          filename: '01_missing.jpg',
        },
      ]),
    ).rejects.toMatchObject({ status: 400 })

    // Sequential thiếu STT -> 400
    await expect(
      svc.addImageItems(ID_1, [{ mediaId: MEDIA_1, filename: 'no_seq.jpg' }]),
    ).rejects.toMatchObject({ status: 400 })

    // Trùng STT trong batch -> 409 duplicate_seq
    await expect(
      svc.addImageItems(ID_1, [
        { mediaId: MEDIA_1, filename: '01_a.jpg' },
        { mediaId: MEDIA_2, filename: '01_b.jpg' },
      ]),
    ).rejects.toMatchObject({ status: 409, code: 'duplicate_seq' })

    // Sequential thành công (tự trích STT + nhận explicit seq)
    const okSeq = await svc.addImageItems(ID_1, [
      { mediaId: MEDIA_1, filename: '03_anh_ba.jpg' },
      { mediaId: MEDIA_2, filename: 'anh_bon.jpg', seq: 4 },
    ])
    expect(okSeq).toEqual({ added: 2 })
    expect(inserted).toEqual([
      { mediaId: MEDIA_1, text: '03_anh_ba.jpg', seq: 3 },
      { mediaId: MEDIA_2, text: 'anh_bon.jpg', seq: 4 },
    ])

    // Trùng STT trong DB (23505) -> 409 duplicate_seq
    simulatePg23505 = true
    await expect(
      svc.addImageItems(ID_1, [{ mediaId: MEDIA_1, filename: '03_dup.jpg' }]),
    ).rejects.toMatchObject({ status: 409, code: 'duplicate_seq' })
    simulatePg23505 = false

    // Random ép seq = null dù tên có số hoặc truyền seq
    inserted.length = 0
    const okRnd = await svc.addImageItems(ID_2, [
      { mediaId: MEDIA_1, filename: '05_anh_nam.jpg', seq: 5 },
    ])
    expect(okRnd).toEqual({ added: 1 })
    expect(inserted).toEqual([
      { mediaId: MEDIA_1, text: '05_anh_nam.jpg', seq: null },
    ])
  })

  it('removeItem, clearItems, remove gọi deleteUnreferencedMedia với mediaIds trả về từ repo', async () => {
    const cleanupMock = vi.fn(async () => {})
    const svc = createPoolsService({
      repo: {
        get: async () => ({
          id: ID_1,
          kind: 'comment_image',
          name: 'Ảnh',
          itemCount: 2,
        }),
        removeItem: async () => [MEDIA_1],
        clearItems: async () => [MEDIA_1, MEDIA_2],
        remove: async () => [MEDIA_2],
      } as unknown as PoolsRepository,
      existingOwnerIds: async () => [],
      deleteUnreferencedMedia: cleanupMock,
    })

    await svc.removeItem(ID_1, ID_2)
    expect(cleanupMock).toHaveBeenLastCalledWith([MEDIA_1])

    await svc.clearItems(ID_1)
    expect(cleanupMock).toHaveBeenLastCalledWith([MEDIA_1, MEDIA_2])

    await svc.remove(ID_1)
    expect(cleanupMock).toHaveBeenLastCalledWith([MEDIA_2])
  })

  it('normalizeAssignment: cấm comment_image; validate đầy đủ cấu hình comment & tương thích v1', async () => {
    const assignMock = vi.fn(async () => {})
    const poolsById: Record<string, PoolDto> = {
      [ID_1]: {
        id: ID_1,
        kind: 'comment',
        name: 'Cmt Seq',
        strategy: 'sequential',
        linkedLinkPoolId: null,
        itemCount: 2,
      },
      [ID_2]: {
        id: ID_2,
        kind: 'comment',
        name: 'Cmt Rnd',
        strategy: 'random',
        linkedLinkPoolId: null,
        itemCount: 2,
      },
      [ID_3]: {
        id: ID_3,
        kind: 'comment_image',
        name: 'Img Pool',
        strategy: 'sequential',
        linkedLinkPoolId: null,
        itemCount: 2,
      },
      [ID_4]: {
        id: ID_4,
        kind: 'caption',
        name: 'Cap Pool',
        strategy: 'random',
        linkedLinkPoolId: null,
        itemCount: 2,
      },
    }
    const svc = createPoolsService({
      repo: {
        get: async (id: string) => poolsById[id] ?? null,
        assign: assignMock,
      } as unknown as PoolsRepository,
      existingOwnerIds: async () => ['p1', 'g1'],
    })

    // Cấm gán trực tiếp kind = 'comment_image'
    await expect(
      svc.assign({
        ownerType: 'page',
        ownerId: 'p1',
        kind: 'comment_image',
        poolId: ID_3,
      }),
    ).rejects.toMatchObject({ status: 400 })

    // inherit (mode = null, poolId = null, imageMode = null) -> gửi xuống repo để DELETE
    await svc.assign({
      ownerType: 'page',
      ownerId: 'p1',
      kind: 'comment',
      poolId: null,
      mode: null,
      imageMode: null,
    })
    expect(assignMock).toHaveBeenLastCalledWith({
      ownerType: 'page',
      ownerId: 'p1',
      kind: 'comment',
      poolId: null,
      mode: null,
      linkPoolId: null,
      commentCount: null,
      imageMode: null,
      imagePoolId: null,
      imageCount: null,
    })

    // imageMode = 'stt' bắt buộc mode = 'sequential' + poolId (comment) + imagePoolId (comment_image)
    await expect(
      svc.assign({
        ownerType: 'page',
        ownerId: 'p1',
        kind: 'comment',
        poolId: ID_2,
        mode: 'random',
        imageMode: 'stt',
        imagePoolId: ID_3,
      }),
    ).rejects.toMatchObject({ status: 400 })
    await expect(
      svc.assign({
        ownerType: 'page',
        ownerId: 'p1',
        kind: 'comment',
        poolId: ID_1,
        mode: 'sequential',
        imageMode: 'stt',
        imagePoolId: ID_4,
      }),
    ).rejects.toMatchObject({ status: 400 })

    await svc.assign({
      ownerType: 'page',
      ownerId: 'p1',
      kind: 'comment',
      poolId: ID_1,
      mode: 'sequential',
      imageMode: 'stt',
      imagePoolId: ID_3,
    })
    expect(assignMock).toHaveBeenLastCalledWith({
      ownerType: 'page',
      ownerId: 'p1',
      kind: 'comment',
      poolId: ID_1,
      mode: 'sequential',
      linkPoolId: null,
      commentCount: null,
      imageMode: 'stt',
      imagePoolId: ID_3,
      imageCount: null,
    })

    // folder_named & folder_silent: bắt buộc imagePoolId (comment_image), xoá poolId & commentCount, mặc định imageCount = 1
    await expect(
      svc.assign({
        ownerType: 'page',
        ownerId: 'p1',
        kind: 'comment',
        poolId: null,
        imageMode: 'folder_named',
        imagePoolId: null,
      }),
    ).rejects.toMatchObject({ status: 400 })

    await svc.assign({
      ownerType: 'page',
      ownerId: 'p1',
      kind: 'comment',
      poolId: ID_2,
      mode: 'random',
      commentCount: 4,
      imageMode: 'folder_silent',
      imagePoolId: ID_3,
    })
    expect(assignMock).toHaveBeenLastCalledWith({
      ownerType: 'page',
      ownerId: 'p1',
      kind: 'comment',
      poolId: null,
      mode: null,
      linkPoolId: null,
      commentCount: null,
      imageMode: 'folder_silent',
      imagePoolId: ID_3,
      imageCount: 1,
    })

    // none & filename: xoá poolId & commentCount
    await svc.assign({
      ownerType: 'page',
      ownerId: 'p1',
      kind: 'comment',
      poolId: ID_2,
      mode: 'none',
      commentCount: 5,
    })
    expect(assignMock).toHaveBeenLastCalledWith({
      ownerType: 'page',
      ownerId: 'p1',
      kind: 'comment',
      poolId: null,
      mode: 'none',
      linkPoolId: null,
      commentCount: null,
      imageMode: null,
      imagePoolId: null,
      imageCount: null,
    })

    // V1 compatibility: poolId !== null && mode === undefined -> suy ra theo pool.strategy, random mặc định commentCount = 1
    await svc.assign({
      ownerType: 'page',
      ownerId: 'p1',
      kind: 'comment',
      poolId: ID_2,
    })
    expect(assignMock).toHaveBeenLastCalledWith({
      ownerType: 'page',
      ownerId: 'p1',
      kind: 'comment',
      poolId: ID_2,
      mode: 'random',
      linkPoolId: null,
      commentCount: 1,
      imageMode: null,
      imagePoolId: null,
      imageCount: null,
    })

    // V1 compatibility với explicit commentCount: null -> giữ nguyên null (rải hết kho)
    await svc.assign({
      ownerType: 'page',
      ownerId: 'p1',
      kind: 'comment',
      poolId: ID_2,
      commentCount: null,
    })
    expect(assignMock).toHaveBeenLastCalledWith({
      ownerType: 'page',
      ownerId: 'p1',
      kind: 'comment',
      poolId: ID_2,
      mode: 'random',
      linkPoolId: null,
      commentCount: null,
      imageMode: null,
      imagePoolId: null,
      imageCount: null,
    })

    // V1 compatibility với kho sequential -> giữ mode = 'sequential', commentCount = null
    await svc.assign({
      ownerType: 'page',
      ownerId: 'p1',
      kind: 'comment',
      poolId: ID_1,
    })
    expect(assignMock).toHaveBeenLastCalledWith({
      ownerType: 'page',
      ownerId: 'p1',
      kind: 'comment',
      poolId: ID_1,
      mode: 'sequential',
      linkPoolId: null,
      commentCount: null,
      imageMode: null,
      imagePoolId: null,
      imageCount: null,
    })

    // Fallback getEffectiveCommentConfig khi repo cũ không cài method này
    const legacySvc = createPoolsService({
      repo: {
        getEffectivePool: async (pageId: string) =>
          pageId === 'p1' ? poolsById[ID_2] : poolsById[ID_1],
      } as unknown as PoolsRepository,
      existingOwnerIds: async () => ['p1', 'p2'],
    })
    expect(await legacySvc.getEffectiveCommentConfig('p1')).toMatchObject({
      mode: 'random',
      commentCount: 1,
    })
    expect(await legacySvc.getEffectiveCommentConfig('p2')).toMatchObject({
      mode: 'sequential',
      commentCount: null,
    })
  })

  it('pickManyFromPool & peekManyFromPool hỗ trợ count = N (quay vòng) và count = null (tối đa 50 không trùng)', async () => {
    const twoItems: PoolItemRow[] = [
      { id: 'i1', text: '{A|B}', usedRound: 0 },
      { id: 'i2', text: 'C', usedRound: 1 },
    ]
    const manyItems: PoolItemRow[] = Array.from({ length: 55 }, (_, i) => ({
      id: `m-${i}`,
      text: `Mục ${i}`,
      usedRound: i % 3,
    }))
    const svc = createPoolsService({
      repo: {
        getPoolItems: async (poolId: string) =>
          poolId === ID_1 ? twoItems : manyItems,
        markUsed: async (id: string, oldRound: number, newRound: number) => {
          const it = [...twoItems, ...manyItems].find((x) => x.id === id)
          if (it && it.usedRound === oldRound) {
            it.usedRound = newRound
            return true
          }
          return false
        },
      } as unknown as PoolsRepository,
      existingOwnerIds: async () => [],
      rng: () => 0,
    })

    // peekManyFromPool count = 4: quay vòng không đổi DB
    const peekedN = await svc.peekManyFromPool(ID_1, 4)
    expect(peekedN.map((x) => x.text)).toEqual(['A', 'A', 'C', 'A'])
    expect(twoItems.map((x) => x.usedRound)).toEqual([0, 1])

    // pickManyFromPool count = 3: quay vòng và ghi nhận usedRound
    const pickedN = await svc.pickManyFromPool(ID_1, 3, { raw: true })
    expect(pickedN.map((x) => x.text)).toEqual(['{A|B}', '{A|B}', 'C'])
    expect(twoItems.map((x) => x.usedRound)).toEqual([2, 2])

    // peekManyFromPool count = null trên 55 mục -> trần 50 mục không trùng
    const peekedAll = await svc.peekManyFromPool(ID_2, null)
    expect(peekedAll).toHaveLength(50)
    expect(new Set(peekedAll.map((x) => x.id)).size).toBe(50)
    expect(manyItems.every((x, idx) => x.usedRound === idx % 3)).toBe(true)

    // pickManyFromPool count = null -> tối đa 50 mục không trùng, tăng usedRound
    const pickedAll = await svc.pickManyFromPool(ID_2, null)
    expect(pickedAll).toHaveLength(50)
    expect(new Set(pickedAll.map((x) => x.id)).size).toBe(50)
  })
})
