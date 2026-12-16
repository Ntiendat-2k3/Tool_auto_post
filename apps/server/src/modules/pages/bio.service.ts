import {
  type ApplyBulkBioBody,
  type ApplySinglePageBioBody,
  BIO_MAX_LENGTH,
  renderSpintax,
} from '@tap/shared'
import type { BioBatchJob } from '../../jobs/queues'
import { HttpError } from '../../lib/http-error'
import type { PoolsRepository } from '../pools/pools.repository'
import type { BioRepository } from './bio.repository'

type Input =
  | ApplyBulkBioBody
  | (ApplySinglePageBioBody & { scope: 'page'; pageId: string })
export function createBioService({
  repo,
  pools,
  enqueueBioBatch,
  rng = Math.random,
  now = () => new Date(),
}: {
  repo: BioRepository
  pools: Pick<PoolsRepository, 'get' | 'listItems'>
  enqueueBioBatch: (job: BioBatchJob) => Promise<void>
  rng?: () => number
  now?: () => Date
}) {
  async function enqueue(job: BioBatchJob) {
    try {
      await enqueueBioBatch(job)
    } catch {
      const message = 'Không thể đưa mẻ tiểu sử vào hàng đợi'
      await repo.recoverEnqueueFailure(job, message)
      throw new HttpError(503, 'bio_enqueue_failed', message)
    }
  }
  async function getBatch(id: string) {
    const batch = await repo.getBatch(id)
    if (!batch)
      throw new HttpError(404, 'not_found', 'Không tìm thấy mẻ tiểu sử')
    return batch
  }
  return {
    getBatch,
    listBatches: (limit = 20) => repo.listBatches(limit),
    async startBatch(input: Input) {
      const groupId = input.scope === 'group' ? (input.groupId ?? null) : null
      const ids =
        input.scope === 'page'
          ? [input.pageId]
          : input.scope === 'pages'
            ? (input.pageIds ?? [])
            : []
      const pages = await repo.activePages(ids, groupId)
      if (!pages.length)
        throw new HttpError(
          400,
          'no_active_pages',
          'Không có trang đang hoạt động',
        )
      const poolId = input.mode === 'pool' ? (input.poolId ?? null) : null
      let texts = [input.about ?? '']
      if (input.mode === 'pool') {
        if (!poolId || (await pools.get(poolId))?.kind !== 'bio')
          throw new HttpError(400, 'invalid_pool', 'Kho tiểu sử không hợp lệ')
        texts = (await pools.listItems(poolId)).map((i) => i.text ?? '')
        if (!texts.length)
          throw new HttpError(400, 'empty_pool', 'Kho tiểu sử trống')
      }
      const context = { now: now() }
      const targets = pages.map(({ id, name }, i) => {
        const nextAbout = renderSpintax(
          texts[i % texts.length] ?? '',
          rng,
          context,
        )
        if (!nextAbout.trim() || nextAbout.length > BIO_MAX_LENGTH)
          throw new HttpError(
            400,
            'bio_too_long',
            `Tiểu sử phải có từ 1 đến ${BIO_MAX_LENGTH} ký tự`,
          )
        return { pageId: id, pageName: name, nextAbout }
      })
      const batch = await repo.createBatchWithItems(
        { scope: input.scope, mode: input.mode, groupId, poolId },
        targets,
      )
      await enqueue({ batchId: batch.id, action: 'apply' })
      return batch
    },
    async undoBatch(batchId: string) {
      if (!(await repo.transitionToUndoQueued(batchId))) {
        const batch = await getBatch(batchId)
        if (batch.status === 'queued' || batch.status === 'running')
          throw new HttpError(409, 'busy', 'Mẻ đang xử lý')
        throw new HttpError(
          400,
          'nothing_to_undo',
          'Không có tiểu sử để hoàn tác',
        )
      }
      await enqueue({ batchId, action: 'undo' })
      return getBatch(batchId)
    },
  }
}
export type BioService = ReturnType<typeof createBioService>
