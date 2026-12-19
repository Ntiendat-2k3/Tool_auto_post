import { expect, it, vi } from 'vitest'
import { createBioService } from './bio.service'

it('rotates rendered pool items and rejects blank or oversized bios before committing', async () => {
  const createBatchWithItems = vi.fn().mockResolvedValue({ id: 'b' })
  const enqueueBioBatch = vi.fn()
  const svc = createBioService({
    repo: {
      activePages: vi
        .fn()
        .mockResolvedValue(['a', 'b', 'c'].map((id) => ({ id, name: id }))),
      createBatchWithItems,
    } as never,
    pools: {
      get: vi.fn().mockResolvedValue({ kind: 'bio' }),
      listItems: vi.fn().mockResolvedValue([{ text: '{X|Y}' }, { text: 'B' }]),
    },
    rng: () => 0,
    enqueueBioBatch,
  })
  for (const about of ['   ', 'a'.repeat(256)])
    await expect(
      svc.startBatch({ scope: 'page', pageId: 'a', mode: 'single', about }),
    ).rejects.toMatchObject({ status: 400 })
  await svc.startBatch({
    scope: 'pages',
    pageIds: ['a', 'b', 'c'],
    mode: 'pool',
    poolId: 'p',
  })
  expect(createBatchWithItems).toHaveBeenCalledTimes(1)
  expect(createBatchWithItems.mock.calls[0]?.[1]).toMatchObject([
    { nextAbout: 'X' },
    { nextAbout: 'B' },
    { nextAbout: 'X' },
  ])
  expect(enqueueBioBatch).toHaveBeenCalledWith({
    batchId: 'b',
    action: 'apply',
  })
})
