import type { PostKind, PublishMode } from '@tap/shared'
import { describeError } from '../lib/describe-error'
import type { TokensService } from '../modules/accounts/tokens.service'
import { type GraphClient, GraphError } from '../modules/facebook/graph-client'
import { scrubToken } from '../modules/facebook/graph-error'
import type {
  PublishInput,
  PublishResult,
} from '../modules/facebook/publishers'
import {
  FB_COMMENT_DELAY_MS,
  FB_CONFIRM_DELAY_MS,
  FB_SCHEDULE_MAX_DAYS,
  FB_SCHEDULE_MIN_LEAD_MS,
  type PostCommentInput,
  PublishError,
  ScheduleWindowError,
  UnsupportedScheduleError,
} from '../modules/facebook/publishers'
import {
  type PublishRepository,
  type PublishTarget,
  UNKNOWN_OUTCOME_CODE,
} from '../modules/posts/publish.repository'
import type { TargetCommentsRepository } from '../modules/posts/target-comments.repository'
import type { RulesRepository } from '../modules/rules/rules.repository'
import type { PacingSource } from '../modules/scheduling/pacing'
import { deliverTargetComments } from './deliver-comments'
import { UNKNOWN_OUTCOME_MESSAGE } from './recover-stuck'
import { isOverdue, rescheduleOverdueOfPage } from './reschedule-missed'

const SKEW_MS = 30_000
const MIN = 60_000
const DAY = 24 * 60 * MIN
const RETRY_MINUTES = [1, 5, 15]
/** Ghi chú target có loại bài Facebook không hẹn giờ được (đăng theo kiểu tool). */
export const FB_UNSUPPORTED_NOTE = 'fb_schedule_unsupported'
/** Ghi chú target đẩy lịch lên Facebook bị lỗi: sẽ đăng theo kiểu tool lúc đến giờ. */
export const FB_PUSH_FAILED_NOTE = 'fb_push_failed'

type PageStatus = 'active' | 'disabled' | 'token_invalid'

export type PublishTargetDeps = {
  targets: PublishRepository
  rules: Pick<RulesRepository, 'getEffectiveRule'>
  pages: {
    getStatus(id: string): Promise<PageStatus | null>
    getPublishMode(id: string): Promise<PublishMode | null>
    getPageToken(id: string): Promise<string>
    check(id: string): Promise<unknown>
    /** Đặt trang `token_invalid` khi mọi page token đều hỏng. */
    markTokenInvalid?(id: string): Promise<void>
  }
  /** Có ⇒ đăng bài chính theo vòng xoay token và chuyển token khi lỗi. */
  tokens?: Pick<TokensService, 'pickToken' | 'markUsed' | 'markInvalid'>
  settings: {
    getSchedulingParams(): Promise<{
      spacingMinMinutes: number
      spacingMaxMinutes: number
      missedGraceHours: number
      missedPolicy: 'shift_next_slot' | 'mark_missed'
      globalGapMinutes: number
    }>
  }
  graph: GraphClient
  publish: (graph: GraphClient, input: PublishInput) => Promise<PublishResult>
  scheduleOnFb: (
    graph: GraphClient,
    input: PublishInput & { at: Date },
  ) => Promise<{ fbPostId: string; permalink: string | null }>
  /** Job theo sau khi đã hẹn trên Facebook. */
  fbJobs: {
    dueComment(targetId: string, at: Date): Promise<void>
    confirm(targetId: string, at: Date): Promise<void>
  }
  postComment: (
    graph: GraphClient,
    objectId: string,
    pageToken: string,
    input: PostCommentInput,
  ) => Promise<{ id: string }>
  targetComments?: Pick<
    TargetCommentsRepository,
    'listForTarget' | 'claimAndMark' | 'hasPendingOrFailed'
  >
  commentGapMs?: number
  sleep?: (ms: number) => Promise<void>
  enqueue: (targetId: string, at: Date) => Promise<void>
  /** Giãn cách toàn hệ thống và độ lệch giờ khi dời bài quá hạn. */
  pacing?: PacingSource
  /** Báo Telegram khi target failed; không bao giờ ném lỗi. */
  notifyFailed?: (target: {
    id: string
    pageId: string
    message: string
  }) => Promise<void>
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

function withNote(note: string | null, tag: string): string {
  if (note?.split(' ').includes(tag)) return note
  return note ? `${note} ${tag}` : tag
}

function withoutNote(note: string | null, tag: string): string | null {
  if (!note) return note
  const rest = note
    .split(' ')
    .filter((w) => w !== '' && w !== tag)
    .join(' ')
  return rest === '' ? null : rest
}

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
    try {
      await deps.notifyFailed?.({ id, pageId, message: patch.message })
    } catch (err) {
      log(`báo Telegram lỗi: ${describeError(err)}`)
    }
  }

  async function buildInput(
    target: PublishTarget,
    content: string,
    token: string,
  ): Promise<PublishInput> {
    const mediaRows = await targets.mediaOf(target.postId)
    return {
      pageId: target.pageId,
      pageToken: token,
      kind: target.kind as PostKind,
      content,
      linkUrl: target.linkUrl ?? undefined,
      media: mediaRows.map((m) => ({
        path: deps.resolveMediaPath(m.path),
        mime: m.mime,
      })),
    }
  }

  type TokenRun<T> =
    | { ok: true; value: T; accountId: string | null; token: string }
    | { ok: false; err: unknown; exhausted: boolean }

  /**
   * Chạy `run` với page token theo vòng xoay. Lỗi token ⇒ đánh token đó hỏng rồi thử
   * ngay token kế tiếp; lỗi quyền ⇒ thử token kế tiếp nhưng không đánh hỏng (có thể do
   * trang/bài, không do token). `exhausted` = hết token và mọi lần thử đều lỗi token.
   */
  async function runWithTokens<T>(
    pageId: string,
    run: (token: string) => Promise<T>,
  ): Promise<TokenRun<T>> {
    if (!deps.tokens) {
      try {
        const token = await pages.getPageToken(pageId)
        return { ok: true, value: await run(token), accountId: null, token }
      } catch (err) {
        return { ok: false, err, exhausted: false }
      }
    }
    const tried = new Set<string>()
    let lastTokenErr: unknown = null
    let lastPermErr: unknown = null
    for (;;) {
      let picked: { token: string; accountId: string | null }
      try {
        picked = await deps.tokens.pickToken(pageId, tried)
      } catch (err) {
        if (lastPermErr)
          return { ok: false, err: lastPermErr, exhausted: false }
        return lastTokenErr
          ? { ok: false, err: lastTokenErr, exhausted: true }
          : { ok: false, err, exhausted: false }
      }
      try {
        const value = await run(picked.token)
        return { ok: true, value, ...picked }
      } catch (err) {
        const cause =
          err instanceof PublishError
            ? err.cause
            : err instanceof GraphError
              ? err
              : null
        const tokenFail =
          cause !== null &&
          (cause.kind === 'token' || cause.kind === 'permission')
        if (!tokenFail || picked.accountId === null)
          return { ok: false, err, exhausted: false }
        tried.add(picked.accountId)
        if (cause.kind === 'permission') {
          lastPermErr = err
          log(
            `trang ${pageId}: tài khoản ${picked.accountId} bị từ chối quyền, thử token khác`,
          )
          continue
        }
        await deps.tokens.markInvalid(
          pageId,
          picked.accountId,
          scrubToken(cause.message, [picked.token]),
        )
        log(
          `trang ${pageId}: token của tài khoản ${picked.accountId} hỏng, thử token khác`,
        )
        lastTokenErr = err
      }
    }
  }

  /** Ghi lượt dùng token; lỗi chỉ ghi log (bài đã đăng xong). */
  async function markUsedSafe(pageId: string, accountId: string | null) {
    try {
      await deps.tokens?.markUsed(pageId, accountId)
    } catch (e) {
      log(`ghi lượt dùng token trang ${pageId} lỗi: ${describeError(e)}`)
    }
  }

  /** Hết token sau lỗi token: đặt trang `token_invalid` (lỗi chỉ ghi log). */
  async function onTokensExhausted(pageId: string) {
    try {
      await pages.markTokenInvalid?.(pageId)
    } catch (e) {
      log(`đặt token_invalid trang ${pageId} lỗi: ${describeError(e)}`)
    }
  }

  /**
   * Phân loại lỗi đăng/đẩy lịch. Lỗi mơ hồ ở bước cuối ⇒ failed, không thử lại.
   * `requeue(at)` đưa target về queued để thử lại lúc `at`.
   */
  async function onPublishError(
    err: unknown,
    target: PublishTarget,
    attempts: number,
    requeue: (at: Date) => Promise<void>,
    opts: { exhausted?: boolean } = {},
  ): Promise<void> {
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
      if (!opts.exhausted) {
        try {
          await pages.check(target.pageId)
        } catch (checkErr) {
          log(
            `kiểm tra token trang ${target.pageId} lỗi: ${describeError(checkErr)}`,
          )
        }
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
      await requeue(at)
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
  }

  /**
   * Trang chế độ `facebook`, target chưa đến hạn: đẩy lịch lên Facebook nếu giờ đăng
   * cách hiện tại hơn 10 phút và nằm trong khoảng Facebook cho phép. Ngoài khoảng đó
   * thì để nguyên `queued`: gần quá thì job đúng giờ đăng kiểu `tool`, xa quá thì
   * job hằng ngày `push-fb-schedule` đẩy sau.
   */
  async function pushToFacebook(target: PublishTarget, t0: Date) {
    const lead = target.scheduledAt.getTime() - t0.getTime()
    if (lead <= FB_SCHEDULE_MIN_LEAD_MS) return
    if (target.note?.includes(FB_UNSUPPORTED_NOTE)) return
    if ((await pages.getPublishMode(target.pageId)) !== 'facebook') return
    const maxDays = FB_SCHEDULE_MAX_DAYS[target.kind]
    if (maxDays === undefined) {
      // Loại bài không hẹn được: ghi chú rồi để job đúng giờ đăng kiểu tool.
      await targets.update(target.id, ['queued'], {
        note: withNote(target.note, FB_UNSUPPORTED_NOTE),
      })
      log(
        `target ${target.id} (trang ${target.pageId}) không hẹn được trên Facebook, đăng kiểu tool`,
      )
      return
    }
    if (lead > maxDays * DAY) return
    // Trang không active: để job đúng giờ xử lý như kiểu tool.
    if ((await pages.getStatus(target.pageId)) !== 'active') return

    const claimed = await targets.update(target.id, ['queued'], {
      status: 'publishing',
      publishingStartedAt: t0,
    })
    if (!claimed) return
    const current = (await targets.getTarget(target.id)) ?? target
    const attempts = target.attempts + 1
    const pushed = await runWithTokens(target.pageId, async (token) =>
      deps.scheduleOnFb(graph, {
        ...(await buildInput(target, current.renderedContent ?? '', token)),
        at: current.scheduledAt,
      }),
    )
    if (!pushed.ok) {
      const err = pushed.err
      if (pushed.exhausted) await onTokensExhausted(target.pageId)
      if (err instanceof UnsupportedScheduleError) {
        await targets.update(target.id, ['publishing'], {
          status: 'queued',
          publishingStartedAt: null,
          note: withNote(current.note, FB_UNSUPPORTED_NOTE),
        })
        log(
          `target ${target.id} (trang ${target.pageId}) không hẹn được trên Facebook, đăng kiểu tool`,
        )
        return
      }
      if (err instanceof ScheduleWindowError) {
        // Chưa có bài hẹn trên Facebook: trả về queued, job đúng giờ đăng kiểu tool.
        await targets.update(target.id, ['publishing'], {
          status: 'queued',
          publishingStartedAt: null,
        })
        log(
          `target ${target.id} (trang ${target.pageId}) không hẹn được (${err.message}), đăng kiểu tool`,
        )
        return
      }
      const pe = err instanceof PublishError ? err : null
      if (
        pe &&
        pe.phase === 'final' &&
        isOneOf(pe.cause.kind, WRITE_CAUSE_KINDS)
      ) {
        // Không rõ Facebook đã nhận bài hẹn chưa: failed để tránh đăng trùng.
        await onPublishError(err, target, attempts, async () => {})
        return
      }
      // Đẩy lịch sớm bị lỗi: chưa đến giờ đăng nên không failed, không tính lượt.
      // Trả về queued kèm ghi chú; job đúng giờ sẽ đăng theo kiểu tool.
      if (pe?.cause.kind === 'token' && !pushed.exhausted) {
        try {
          await pages.check(target.pageId)
        } catch (checkErr) {
          log(
            `kiểm tra token trang ${target.pageId} lỗi: ${describeError(checkErr)}`,
          )
        }
      }
      await targets.update(target.id, ['publishing'], {
        status: 'queued',
        publishingStartedAt: null,
        note: withNote(current.note, FB_PUSH_FAILED_NOTE),
      })
      log(
        `target ${target.id} (trang ${target.pageId}) đẩy lịch lỗi (${describeError(err)}), đăng kiểu tool lúc đến giờ`,
      )
      return
    }

    // Đã hẹn trên Facebook: lỗi từ đây không được dẫn tới đẩy lại.
    const result = pushed.value
    const scheduledAt = current.scheduledAt
    const hasPendingComments =
      Boolean(current.renderedComment) ||
      ((await deps.targetComments?.hasPendingOrFailed(target.id)) ?? false)
    const commentDueAt = hasPendingComments
      ? new Date(scheduledAt.getTime() + FB_COMMENT_DELAY_MS)
      : null
    await targets.update(target.id, ['publishing'], {
      status: 'scheduled_on_fb',
      fbPostId: result.fbPostId,
      permalink: result.permalink,
      fbScheduledAt: now(),
      publishedByAccountId: pushed.accountId,
      commentDueAt,
      attempts,
      note: withoutNote(current.note, FB_PUSH_FAILED_NOTE),
      errorCode: null,
      errorMessage: null,
    })
    await markUsedSafe(target.pageId, pushed.accountId)
    log(`target ${target.id} (trang ${target.pageId}) đã hẹn trên Facebook`)
    try {
      if (commentDueAt) await deps.fbJobs.dueComment(target.id, commentDueAt)
      await deps.fbJobs.confirm(
        target.id,
        new Date(scheduledAt.getTime() + FB_CONFIRM_DELAY_MS),
      )
    } catch (err) {
      log(`target ${target.id} gửi job theo sau lỗi: ${describeError(err)}`)
    }
  }

  async function handle(targetId: string): Promise<void> {
    const t0 = now()
    // 1. Chỉ xử lý target queued đã đến hạn (job cũ/trùng rơi vào đây).
    // Chưa đến hạn: trang chế độ `facebook` thì thử đẩy lịch lên Facebook.
    const target = await targets.getTarget(targetId)
    if (target?.status !== 'queued') return
    if (target.scheduledAt.getTime() > t0.getTime() + SKEW_MS) {
      await pushToFacebook(target, t0)
      return
    }

    const params = await settings.getSchedulingParams()

    // 2. Trễ quá hạn ⇒ dời sang khung kế tiếp (shift_next_slot) hoặc missed.
    // shift_next_slot dời cùng lúc mọi bài quá hạn của trang theo thứ tự giờ gốc.
    const graceMs = params.missedGraceHours * 3_600_000
    if (isOverdue(target, t0, graceMs)) {
      if (params.missedPolicy === 'shift_next_slot') {
        await rescheduleOverdueOfPage(
          {
            targets,
            rules: deps.rules,
            now,
            enqueue,
            log,
            pacing: deps.pacing,
            rng,
          },
          target,
          graceMs,
        )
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

    // 4b. Giãn cách với bài vừa đăng của trang khác. Bài tới đây luôn đăng theo
    // kiểu tool (bài đã hẹn trên Facebook có trạng thái scheduled_on_fb).
    if (params.globalGapMinutes > 0) {
      const elsewhere = await targets.lastPublishedElsewhere(target.pageId)
      if (
        elsewhere &&
        elsewhere.getTime() + params.globalGapMinutes * MIN > t0.getTime()
      ) {
        const at = new Date(
          t0.getTime() +
            (params.globalGapMinutes + rng() * params.globalGapMinutes) * MIN,
        )
        if (await targets.update(target.id, ['queued'], { scheduledAt: at })) {
          await enqueue(target.id, at)
          log(
            `target ${target.id} (trang ${target.pageId}) dời giờ giãn cách giữa các trang`,
          )
        }
        return
      }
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
    // 6. Đăng (xoay vòng token, token hỏng thì thử token khác ngay).
    const run = await runWithTokens(target.pageId, async (token) => {
      const input = await buildInput(
        target,
        current.renderedContent ?? '',
        token,
      )
      return { input, result: await deps.publish(graph, input) }
    })
    if (!run.ok) {
      // 7. Phân loại lỗi.
      if (run.exhausted) await onTokensExhausted(target.pageId)
      await onPublishError(
        run.err,
        target,
        attempts,
        async (at) => {
          await targets.update(target.id, ['publishing'], {
            status: 'queued',
            attempts,
            scheduledAt: at,
          })
          await enqueue(target.id, at)
        },
        { exhausted: run.exhausted },
      )
      return
    }
    const { input, result } = run.value

    // Đã đăng xong: lỗi ghi DB từ đây không được dẫn tới đăng lại.
    await targets.update(target.id, ['publishing'], {
      status: 'published',
      fbPostId: result.fbPostId,
      permalink: result.permalink,
      publishedAt: now(),
      attempts,
      errorCode: null,
      errorMessage: null,
      publishedByAccountId: run.accountId,
    })
    log(`target ${target.id} (trang ${target.pageId}) published`)
    await markUsedSafe(target.pageId, run.accountId)
    await deliverTargetComments(
      {
        graph,
        postComment: deps.postComment,
        targetComments: deps.targetComments,
        targets,
        targetStatuses: ['published'],
        resolveMediaPath: deps.resolveMediaPath,
        sleep: deps.sleep,
        commentGapMs: deps.commentGapMs,
        now,
        log,
      },
      {
        targetId: target.id,
        pageId: target.pageId,
        fbPostId: result.commentObjectId,
        pageToken: input.pageToken,
        legacyRenderedComment: current.renderedComment,
      },
    )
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
