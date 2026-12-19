import { and, eq, isNotNull } from 'drizzle-orm'
import type { createDb } from '../../db/client'
import { postTargets } from '../../db/schema'
import { describeError } from '../../lib/describe-error'
import { type GraphClient, GraphError } from '../facebook/graph-client'
import type { TokensService } from './tokens.service'

type Db = ReturnType<typeof createDb>['db']

/** Mã Graph khi đối tượng không tồn tại (bài hẹn đã bị Facebook gỡ). */
const NOT_FOUND_CODE = 100

export type ScheduledRecheckRepo = {
  scheduledOnFbBy(
    pageId: string,
    accountId: string,
  ): Promise<{ id: string; fbPostId: string }[]>
  /** `scheduled_on_fb` → `queued`, xoá dấu vết bài hẹn. false nếu không đổi. */
  requeue(id: string): Promise<boolean>
}

export function createScheduledRecheckRepo(db: Db): ScheduledRecheckRepo {
  return {
    async scheduledOnFbBy(pageId, accountId) {
      const rows = await db
        .select({ id: postTargets.id, fbPostId: postTargets.fbPostId })
        .from(postTargets)
        .where(
          and(
            eq(postTargets.pageId, pageId),
            eq(postTargets.publishedByAccountId, accountId),
            eq(postTargets.status, 'scheduled_on_fb'),
            isNotNull(postTargets.fbPostId),
          ),
        )
      return rows.map((r) => ({ id: r.id, fbPostId: r.fbPostId ?? '' }))
    },
    async requeue(id) {
      const rows = await db
        .update(postTargets)
        .set({
          status: 'queued',
          fbPostId: null,
          permalink: null,
          fbScheduledAt: null,
          commentDueAt: null,
          publishedByAccountId: null,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(postTargets.id, id),
            eq(postTargets.status, 'scheduled_on_fb'),
          ),
        )
        .returning({ id: postTargets.id })
      return rows.length > 0
    },
  }
}

/**
 * Token của tài khoản vừa hỏng: kiểm tra các bài nó đã hẹn trên Facebook bằng
 * token khác của trang. Bài không còn ⇒ đưa về hàng chờ để tool tự đăng.
 */
export async function recheckScheduledAfterTokenLoss(
  deps: {
    targets: ScheduledRecheckRepo
    pickToken: TokensService['pickToken']
    graph: GraphClient
    enqueue: (id: string, at: Date) => Promise<void>
    now: () => Date
    log: (m: string) => void
  },
  pageId: string,
  accountId: string,
): Promise<{ kept: number; requeued: number }> {
  const out = { kept: 0, requeued: 0 }
  const posts = await deps.targets.scheduledOnFbBy(pageId, accountId)
  if (posts.length === 0) return out
  const { token } = await deps.pickToken(pageId, new Set([accountId]))
  for (const p of posts) {
    try {
      await deps.graph.get(`/${p.fbPostId}`, { fields: 'id' }, token)
      out.kept++
    } catch (e) {
      if (e instanceof GraphError && e.code === NOT_FOUND_CODE) {
        if (await deps.targets.requeue(p.id)) {
          await deps.enqueue(p.id, deps.now())
          out.requeued++
        }
      } else {
        out.kept++
        deps.log(`kiểm tra bài hẹn ${p.id} lỗi: ${describeError(e)}`)
      }
    }
  }
  return out
}
