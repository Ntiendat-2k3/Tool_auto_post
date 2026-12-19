import { expect, it, vi } from 'vitest'
import { GraphError } from '../modules/facebook/graph-error'
import { createBioBatchHandler } from './bio-batch'

function setup() {
  const graph = {
    get: vi.fn(),
    post: vi.fn().mockResolvedValue({ success: true }),
  }
  const pages = {
    getPageToken: vi.fn().mockResolvedValue('secret'),
    markTokenInvalid: vi.fn(),
    check: vi.fn(),
  }
  const repo = {
    claimQueuedBatch: vi.fn().mockResolvedValue([
      { id: '1', pageId: 'p', previousAbout: null, nextAbout: 'new' },
      { id: '2', pageId: 'q', previousAbout: '', nextAbout: 'new' },
    ]),
    updateItem: vi.fn(),
    failRemaining: vi.fn(),
    finalizeBatchWithCounts: vi.fn(),
  }
  return {
    graph,
    pages,
    repo,
    run: createBioBatchHandler({
      stepDelayMs: 0,
      graph,
      pages,
      repo: repo as never,
    }),
  }
}
it('skips unknown undo entirely but restores empty', async () => {
  const { graph, pages, repo, run } = setup()
  await run({ batchId: 'b', action: 'undo' })
  expect(pages.getPageToken).toHaveBeenCalledTimes(1)
  expect(graph.get).not.toHaveBeenCalled()
  expect(graph.post).toHaveBeenCalledTimes(1)
  expect(graph.post).toHaveBeenCalledWith('/q', { about: '' }, 'secret')
  expect(repo.updateItem.mock.calls[0]?.[1]).toMatchObject({
    status: 'undo_failed',
  })
})
it('invalidates token and stops cleanly on throttling', async () => {
  const { graph, pages, repo, run } = setup()
  graph.get
    .mockRejectedValueOnce(new GraphError('token', 'secret'))
    .mockRejectedValueOnce(new GraphError('rate_limit', 'slow'))
  await run({ batchId: 'b', action: 'apply' })
  // Trang có thể còn token của quản trị viên khác: kiểm tra lại thay vì chặn cả trang.
  expect(pages.check).toHaveBeenCalledWith('p')
  expect(pages.markTokenInvalid).not.toHaveBeenCalled()
  expect(JSON.stringify(repo.updateItem.mock.calls)).not.toContain('secret')
  expect(repo.failRemaining).toHaveBeenCalledOnce()
  expect(repo.finalizeBatchWithCounts).toHaveBeenCalledOnce()
})

it('continues after missing tokens, applies without read permission, then ignores duplicate jobs', async () => {
  const { graph, pages, repo, run } = setup()
  const { HttpError } = await import('../lib/http-error')
  pages.getPageToken.mockRejectedValueOnce(
    new HttpError(409, 'token_missing', 'Trang chưa có token'),
  )
  graph.get.mockRejectedValueOnce(new GraphError('permission', 'denied'))
  const job = { batchId: 'b', action: 'apply' } as const
  await run(job)
  repo.claimQueuedBatch.mockResolvedValueOnce(null)
  await run(job)
  expect(graph.post).toHaveBeenCalledExactlyOnceWith(
    '/q',
    { about: 'new' },
    'secret',
  )
  expect(repo.updateItem.mock.calls[0]?.[1]).toMatchObject({ status: 'failed' })
  expect(repo.updateItem.mock.calls[1]?.[1]).toMatchObject({
    status: 'succeeded',
    previousAbout: null,
  })
  expect(repo.finalizeBatchWithCounts).toHaveBeenCalledOnce()
})

it.each(['success', 'network', 'rate_limit'])(
  'spaces attempts after %s without trailing waits',
  async (outcome) => {
    vi.useFakeTimers()
    try {
      const { graph, pages, repo } = setup()
      graph.get.mockResolvedValue({})
      if (outcome !== 'success')
        graph.get.mockRejectedValueOnce(
          new GraphError(
            outcome === 'network' ? 'network' : 'rate_limit',
            'error',
          ),
        )
      const done = createBioBatchHandler({ graph, pages, repo: repo as never })(
        { batchId: 'b', action: 'apply' },
      )
      await vi.advanceTimersByTimeAsync(0)
      expect(pages.getPageToken).toHaveBeenCalledTimes(1)
      if (outcome !== 'rate_limit') {
        await vi.advanceTimersByTimeAsync(2499)
        expect(pages.getPageToken).toHaveBeenCalledTimes(1)
        await vi.advanceTimersByTimeAsync(1)
        expect(pages.getPageToken).toHaveBeenCalledTimes(2)
      }
      expect(repo.finalizeBatchWithCounts).toHaveBeenCalledOnce()
      expect(vi.getTimerCount()).toBe(0)
      await done
    } finally {
      vi.useRealTimers()
    }
  },
)
