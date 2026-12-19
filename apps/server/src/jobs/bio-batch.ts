import { HttpError } from '../lib/http-error'
import type { GraphClient } from '../modules/facebook/graph-client'
import { GraphError, scrubToken } from '../modules/facebook/graph-error'
import {
  fetchPageAbout,
  updatePageAbout,
} from '../modules/facebook/publishers/page-bio'
import type { BioRepository } from '../modules/pages/bio.repository'
import type { PagesService } from '../modules/pages/pages.service'
import type { BioBatchJob } from './queues'
export function createBioBatchHandler({
  repo,
  pages,
  graph,
  stepDelayMs = 2500,
}: {
  stepDelayMs?: number
  repo: BioRepository
  pages: Pick<PagesService, 'getPageToken' | 'markTokenInvalid' | 'check'>
  graph: Pick<GraphClient, 'get' | 'post'>
}) {
  return async (job: BioBatchJob) => {
    const items = await repo.claimQueuedBatch(job)
    if (!items) return
    const undo = job.action === 'undo'
    for (const [index, item] of items.entries()) {
      if (index > 0 && stepDelayMs > 0)
        await new Promise<void>((resolve) => setTimeout(resolve, stepDelayMs))
      const about = undo ? item.previousAbout : item.nextAbout
      if (about === null) {
        await repo.updateItem(item, {
          status: 'undo_failed',
          errorMessage: 'Không có dữ liệu tiểu sử gốc để hoàn tác',
        })
        continue
      }
      let token = ''
      let previousAbout: string | null = null
      try {
        token = await pages.getPageToken(item.pageId)
        if (!undo)
          previousAbout = await fetchPageAbout(graph, item.pageId, token)
        await updatePageAbout(graph, item.pageId, token, about)
      } catch (error) {
        const kind = error instanceof GraphError ? error.kind : null
        // Trang có thể còn token của quản trị viên khác: kiểm tra lại từng token.
        if (kind === 'token') {
          try {
            await pages.check(item.pageId)
          } catch {}
        }
        const message =
          error instanceof GraphError || error instanceof HttpError
            ? error.message
            : 'Không thể cập nhật tiểu sử'
        await repo.updateItem(item, {
          status: undo ? 'undo_failed' : 'failed',
          errorMessage: scrubToken(message, [token]),
        })
        if (kind === 'rate_limit') {
          await repo.failRemaining(job, 'Facebook giới hạn tần suất yêu cầu')
          break
        }
        continue
      }
      await repo.updateItem(
        item,
        undo ? { status: 'undone' } : { status: 'succeeded', previousAbout },
      )
    }
    await repo.finalizeBatchWithCounts(job)
  }
}
