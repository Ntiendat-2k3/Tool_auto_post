import type { PostKind } from '@tap/shared'
import { describeError } from '../lib/describe-error'
import { type GraphClient, GraphError } from '../modules/facebook/graph-client'
import type {
  PublishInput,
  PublishResult,
} from '../modules/facebook/publishers'
import { PublishError } from '../modules/facebook/publishers'
import {
  type PublishRepository,
  UNKNOWN_OUTCOME_CODE,
} from '../modules/posts/publish.repository'
import type { RulesRepository } from '../modules/rules/rules.repository'
import { UNKNOWN_OUTCOME_MESSAGE } from './recover-stuck'
import { MAX_SHIFTS, rescheduleMissed, shiftCount } from './reschedule-missed'

const SKEW_MS = 30_000
const MIN = 60_000
const RETRY_MINUTES = [1, 5, 15]

type PageStatus = 'active' | 'disabled' | 'token_invalid'

export type PublishTargetDeps = {
  targets: PublishRepository
  rules: Pick<RulesRepository, 'getEffectiveRule'>
  pages: {
    getStatus(id: string): Promise<PageStatus | null>
    getPageToken(id: string): Promise<string>
    check(id: string): Promise<unknown>
  }
  settings: {
    getSchedulingParams(): Promise<{
      spacingMinMinutes: number
      spacingMaxMinutes: number
      missedGraceHours: number
      missedPolicy: 'shift_next_slot' | 'mark_missed'
    }>
  }
  graph: GraphClient
  publish: (graph: GraphClient, input: PublishInput) => Promise<PublishResult>
  postComment: (
    graph: GraphClient,
    objectId: string,
    pageToken: string,
    message: string,
  ) => Promise<void>
  enqueue: (targetId: string, at: Date) => Promise<void>
  now: () => Date
  rng: () => number
  log: (msg: string) => void
  /** Tập id target đang xử lý trong tiến trình (để sweep không coi là kẹt). */
  inFlight?: Set<string>
  /** Thư mục gốc để đổi path media tương đối thành tuyệt đối. */
  resolveMediaPath: (relative: string) => string
}

export const MSG_TOKEN_INVALID = 'Token trang hỏng, hãy nhập lại'
export const MSG_PAGE_DISABLED = 'Trang đang tắt'

const WRITE_CAUSE_KINDS = ['network', 'server', 'transient'] as const

function isOneOf(kind: string, list: readonly string[]) {
  return list.includes(kind)
}

export function createPublishTargetHandler(deps: PublishTargetDeps) {
  const { targets, pages, settings, graph, enqueue, now, rng, log } = deps

  async function fail(
    id: string,
    pageId: string,
    patch: { attempts?: number; code: string; message: string },
  ) {
    await targets.update(id, ['queued', 'publishing'], {
      status: 'failed',
      attempts: patch.attempts,
      errorCode: patch.code,
      errorMessage: patch.message,
    })
    log(`target ${id} (trang ${pageId}) failed: ${patch.code}`)
  }

  async function handle(targetId: string): Promise<void> {
    const t0 = now()
    // 1. Chỉ xử lý target queued đã đến hạn (job cũ/trùng rơi vào đây).
    const target = await targets.getTarget(targetId)
    if (target?.status !== 'queued') return
    if (target.scheduledAt.getTime() > t0.getTime() + SKEW_MS) return

    const params = await settings.getSchedulingParams()

    // 2. Trễ quá hạn ⇒ dời sang khung kế tiếp (shift_next_slot) hoặc missed.
    // Từ lần dời thứ hai, hạn trễ tính từ scheduled_at mới để không dời mãi.
    const shifts = shiftCount(target.note)
    const lateFrom =
      shifts === 0 ? target.originalScheduledAt : target.scheduledAt
    if (
      t0.getTime() - lateFrom.getTime() >
      params.missedGraceHours * 3_600_000
    ) {
      if (
        params.missedPolicy === 'shift_next_slot' &&
        shifts < MAX_SHIFTS &&
        (await rescheduleMissed(
          { targets, rules: deps.rules, now, enqueue },
          target,
        ))
      ) {
        log(`target ${target.id} (trang ${target.pageId}) quá hạn, dời khung`)
        return
      }
      await targets.update(target.id, ['queued'], { status: 'missed' })
      log(`target ${target.id} (trang ${target.pageId}) missed`)
      return
    }

    // 3. Trang không active ⇒ failed, không gọi graph.
    const pageStatus = await pages.getStatus(target.pageId)
    if (pageStatus !== 'active') {
      const message =
        pageStatus === 'token_invalid' ? MSG_TOKEN_INVALID : MSG_PAGE_DISABLED
      await fail(target.id, target.pageId, {
        code: pageStatus === 'token_invalid' ? 'token' : 'page_disabled',
        message,
      })
      return
    }

    // 4. Giãn cách giữa hai bài của cùng trang.
    const last = await targets.lastPublishedAt(target.pageId)
    if (
      last &&
      last.getTime() + params.spacingMinMinutes * MIN > t0.getTime()
    ) {
      const gap =
        params.spacingMinMinutes +
        rng() * (params.spacingMaxMinutes - params.spacingMinMinutes)
      const at = new Date(last.getTime() + gap * MIN)
      if (await targets.update(target.id, ['queued'], { scheduledAt: at })) {
        await enqueue(target.id, at)
        log(`target ${target.id} (trang ${target.pageId}) dời giờ giãn cách`)
      }
      return
    }

    // 5. Chiếm target: queued -> publishing.
    const claimed = await targets.update(
      target.id,
      ['queued'],
      { status: 'publishing', publishingStartedAt: t0 },
      { scheduledAtLte: new Date(t0.getTime() + SKEW_MS) },
    )
    if (!claimed) return
    // Đọc lại sau khi chiếm: bản sửa nội dung lưu giữa bước 1 và 5 phải được đăng.
    const current = (await targets.getTarget(target.id)) ?? target

    const attempts = target.attempts + 1
    let token: string
    let result: PublishResult
    try {
      token = await pages.getPageToken(target.pageId)
      const mediaRows = await targets.mediaOf(target.postId)
      const input: PublishInput = {
        pageId: target.pageId,
        pageToken: token,
        kind: target.kind as PostKind,
        content: current.renderedContent ?? '',
        linkUrl: target.linkUrl ?? undefined,
        media: mediaRows.map((m) => ({
          path: deps.resolveMediaPath(m.path),
          mime: m.mime,
        })),
      }
      // 6. Đăng.
      result = await deps.publish(graph, input)
    } catch (err) {
      // 7. Phân loại lỗi.
      const pe =
        err instanceof PublishError
          ? err
          : new PublishError(
              'prepare',
              err instanceof GraphError
                ? err
                : new GraphError(
                    'other',
                    err instanceof Error ? err.message : String(err),
                  ),
            )
      const cause = pe.cause
      const code = String(cause.code ?? cause.kind)

      if (pe.phase === 'final' && isOneOf(cause.kind, WRITE_CAUSE_KINDS)) {
        await fail(target.id, target.pageId, {
          attempts,
          code: UNKNOWN_OUTCOME_CODE,
          message: UNKNOWN_OUTCOME_MESSAGE,
        })
        return
      }
      if (cause.kind === 'token') {
        try {
          await pages.check(target.pageId)
        } catch (checkErr) {
          log(
            `kiểm tra token trang ${target.pageId} lỗi: ${describeError(checkErr)}`,
          )
        }
        await fail(target.id, target.pageId, {
          attempts,
          code,
          message: MSG_TOKEN_INVALID,
        })
        return
      }
      if (cause.kind === 'permission') {
        await fail(target.id, target.pageId, {
          attempts,
          code,
          message: `Thiếu quyền: ${cause.fbMessage ?? cause.message}`,
        })
        return
      }
      const retryable =
        cause.kind === 'rate_limit' ||
        (pe.phase === 'prepare' && isOneOf(cause.kind, WRITE_CAUSE_KINDS))
      if (retryable && attempts <= RETRY_MINUTES.length) {
        const at = new Date(
          now().getTime() + (RETRY_MINUTES[attempts - 1] ?? 15) * MIN,
        )
        await targets.update(target.id, ['publishing'], {
          status: 'queued',
          attempts,
          scheduledAt: at,
        })
        await enqueue(target.id, at)
        log(
          `target ${target.id} (trang ${target.pageId}) retry ${attempts}: ${cause.kind}`,
        )
        return
      }
      await fail(target.id, target.pageId, {
        attempts,
        code,
        message: cause.fbMessage ?? cause.message,
      })
      return
    }

    // Đã đăng xong: lỗi ghi DB từ đây không được dẫn tới đăng lại.
    await targets.update(target.id, ['publishing'], {
      status: 'published',
      fbPostId: result.fbPostId,
      permalink: result.permalink,
      publishedAt: now(),
      attempts,
      errorCode: null,
      errorMessage: null,
    })
    log(`target ${target.id} (trang ${target.pageId}) published`)
    if (current.renderedComment) {
      try {
        await deps.postComment(
          graph,
          result.commentObjectId,
          token,
          current.renderedComment,
        )
      } catch (err) {
        const detail =
          err instanceof GraphError
            ? (err.fbMessage ?? err.kind)
            : 'lỗi không rõ'
        await targets.update(target.id, ['published'], {
          commentWarning: `Không đăng được bình luận: ${detail}`,
        })
        log(`target ${target.id} comment lỗi`)
      }
    }
  }

  return async function run(targetId: string): Promise<void> {
    deps.inFlight?.add(targetId)
    try {
      await handle(targetId)
    } finally {
      deps.inFlight?.delete(targetId)
    }
  }
}
