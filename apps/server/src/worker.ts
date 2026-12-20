import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import type { PgBoss } from 'pg-boss'
import { parseEnv } from './config/env'
import { createContainer } from './container'
import { ALERTS_CHECK_CRON, alertsCheck } from './jobs/alerts-check'
import { createBackfillCommentHandler } from './jobs/backfill-comment'
import { createBioBatchHandler } from './jobs/bio-batch'
import { createBoss } from './jobs/boss'
import {
  createConfirmFbPublishedHandler,
  MAX_CONFIRM_RECHECKS,
} from './jobs/confirm-fb-published'
import {
  createDailyStats,
  DAILY_SUMMARY_CRON,
  dailySummary,
} from './jobs/daily-summary'
import { startInboxWatcher } from './jobs/inbox-watcher'
import { MEDIA_CLEANUP_CRON, mediaCleanup } from './jobs/media-cleanup'
import { createPostDueCommentHandler } from './jobs/post-due-comment'
import { createPublishTargetHandler } from './jobs/publish-target'
import { PUSH_FB_SCHEDULE_CRON, pushFbSchedule } from './jobs/push-fb-schedule'
import {
  ALERTS_CHECK,
  BACKFILL_COMMENT,
  type BackfillCommentJob,
  BIO_BATCH,
  type BioBatchJob,
  CONFIRM_FB_PUBLISHED,
  type ConfirmJob,
  DAILY_SUMMARY,
  type DueCommentJob,
  enqueueConfirm,
  enqueueDueComment,
  enqueueTarget,
  ensureQueues,
  INSIGHTS_RECENT,
  INSIGHTS_SYNC,
  MEDIA_CLEANUP,
  POST_DUE_COMMENT,
  PUBLISH_TARGET,
  PUSH_FB_SCHEDULE,
} from './jobs/queues'
import { SWEEP_INTERVAL_MS, sweep } from './jobs/sweep'
import { describeError } from './lib/describe-error'
import { createShutdown } from './lib/shutdown'
import { backfillLegacyTokens } from './modules/accounts/backfill-legacy-tokens'
import {
  postComment,
  publish,
  scheduleOnFb,
} from './modules/facebook/publishers'
import { createInboxRecentStore } from './modules/inbox/inbox.repository'
import { createInboxService } from './modules/inbox/inbox.service'
import { readPageSkill } from './modules/inbox/page-skill'
import { createVideoImportsRepository } from './modules/inbox/video-imports.repository'
import { videoCaptioner } from './modules/inbox/video-library'
import {
  INSIGHTS_RECENT_CRON,
  INSIGHTS_SYNC_CRON,
} from './modules/insights/insights.sync'
import { createMediaCleanup } from './modules/media/cleanup'
import { createMediaService } from './modules/media/media.service'
import { createPostsService } from './modules/posts/posts.service'

const envFile = resolve(import.meta.dirname, '../../../.env')
if (existsSync(envFile)) process.loadEnvFile(envFile)
const env = parseEnv(process.env)

const log = (msg: string) => console.log(`[worker] ${msg}`)
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

const c = createContainer(env)

/** Khởi động boss + sweep, thử lại với backoff 1s nhân đôi tới 30s. */
async function startWithBackoff(): Promise<{
  boss: PgBoss
  timer: NodeJS.Timeout
  inbox: { stop(): Promise<void> }
}> {
  let delay = 1_000
  for (;;) {
    let boss: PgBoss | undefined
    try {
      boss = createBoss(env.DATABASE_URL)
      boss.on('error', (err) => console.error('[boss]', describeError(err)))
      await boss.start()
      await ensureQueues(boss)
      const started = boss
      c.tokenHooks.enqueue = (id, at) => enqueueTarget(started, id, at)
      // Trang chỉ có token cũ: chuyển sang page_tokens (không chặn khởi động).
      void backfillLegacyTokens({
        repo: c.accountsRepo,
        pages: c.pagesRepo,
        graph: c.graph,
        cipher: c.cipher,
        settings: c.settings,
        log,
      })
        .then((r) => log(`chuyển token cũ: ${JSON.stringify(r)}`))
        .catch((e) => log(`chuyển token cũ lỗi: ${describeError(e)}`))
      const handleBio = createBioBatchHandler({
        repo: c.bioRepo,
        pages: c.pages,
        graph: c.graph,
      })
      await started.work<BioBatchJob>(BIO_BATCH, async (jobs) => {
        for (const job of jobs) await handleBio(job.data)
      })
      const enqueue = (id: string, at: Date) => enqueueTarget(started, id, at)
      const now = () => new Date()
      const inFlight = new Set<string>()
      const confirmSent = new Map<string, number>()
      const handle = createPublishTargetHandler({
        targets: c.publishRepo,
        rules: c.rulesRepo,
        pages: c.pages,
        settings: c.settings,
        pacing: c.pacing,
        tokens: c.tokens,
        graph: c.graph,
        publish,
        scheduleOnFb,
        fbJobs: {
          dueComment: (id, at) => enqueueDueComment(started, id, at),
          confirm: (id, at) => enqueueConfirm(started, id, at),
        },
        postComment,
        targetComments: c.targetComments,
        enqueue,
        notifyFailed: c.notifier.notifyFailed,
        now,
        rng: Math.random,
        log,
        inFlight,
        resolveMediaPath: (p) => resolve(c.mediaDir, p),
      })
      const runSweep = () =>
        sweep({
          targets: c.publishRepo,
          enqueue,
          now,
          log,
          inFlight: () => [...inFlight],
          notifyFailed: c.notifier.notifyFailed,
          // Kiểm tra một lần (lượt cuối): chưa lên thì cảnh báo, không mở chuỗi kiểm tra mới.
          fbConfirm: {
            targets: c.publishRepo,
            confirm: (id, at) =>
              enqueueConfirm(started, id, at, MAX_CONFIRM_RECHECKS + 1),
            sent: confirmSent,
          },
        }).catch((err) =>
          console.error('[worker] sweep lỗi:', describeError(err)),
        )
      await runSweep()
      await started.work<{ targetId: string }>(
        PUBLISH_TARGET,
        { batchSize: 1 },
        async (jobs) => {
          for (const job of jobs) {
            try {
              await handle(job.data.targetId)
            } catch (err) {
              // Không ném lại: pg-boss không retry (retryLimit 0); sweep lo phần còn lại.
              console.error('[worker] handler lỗi:', describeError(err))
            }
          }
        },
      )
      const handleComment = createPostDueCommentHandler({
        targets: c.publishRepo,
        pages: c.pages,
        settings: c.settings,
        graph: c.graph,
        postComment,
        targetComments: c.targetComments,
        resolveMediaPath: (p) => resolve(c.mediaDir, p),
        now,
        log,
      })
      await started.work<DueCommentJob>(
        POST_DUE_COMMENT,
        { batchSize: 1 },
        async (jobs) => {
          for (const job of jobs) {
            try {
              await handleComment(job.data.targetId)
            } catch (err) {
              console.error('[worker] comment lỗi:', describeError(err))
            }
          }
        },
      )
      const handleBackfillComment = createBackfillCommentHandler({
        targets: c.publishRepo,
        pages: c.pages,
        graph: c.graph,
        postComment,
        targetComments: c.targetComments,
        resolveMediaPath: (p) => resolve(c.mediaDir, p),
        now,
        log,
      })
      await started.work<BackfillCommentJob>(
        BACKFILL_COMMENT,
        { batchSize: 1 },
        async (jobs) => {
          for (const job of jobs) {
            try {
              await handleBackfillComment(job.data.targetId)
            } catch (err) {
              console.error(
                '[worker] backfill-comment lỗi:',
                describeError(err),
              )
            }
          }
        },
      )
      const handleConfirm = createConfirmFbPublishedHandler({
        targets: c.publishRepo,
        pages: c.pages,
        graph: c.graph,
        confirmAgain: (id, at, attempt) =>
          enqueueConfirm(started, id, at, attempt),
        raiseAlert: c.raiseAlert,
        now,
        log,
      })
      await started.work<ConfirmJob>(
        CONFIRM_FB_PUBLISHED,
        { batchSize: 1 },
        async (jobs) => {
          for (const job of jobs) {
            try {
              await handleConfirm(job.data)
            } catch (err) {
              console.error('[worker] xác nhận lỗi:', describeError(err))
            }
          }
        },
      )
      await started.schedule(PUSH_FB_SCHEDULE, PUSH_FB_SCHEDULE_CRON, null, {
        tz: 'Asia/Ho_Chi_Minh',
      })
      await started.work(PUSH_FB_SCHEDULE, async () => {
        try {
          await pushFbSchedule({ targets: c.publishRepo, enqueue, now, log })
        } catch (err) {
          console.error('[worker] push-fb-schedule lỗi:', describeError(err))
        }
      })
      await started.schedule(ALERTS_CHECK, ALERTS_CHECK_CRON, null, {
        tz: 'Asia/Ho_Chi_Minh',
      })
      await started.work(ALERTS_CHECK, async () => {
        try {
          // Gửi Telegram đã nằm trong c.alerts.run (một lần cho mỗi lượt chạy).
          await alertsCheck({ run: c.alerts.run, log })
        } catch (err) {
          console.error('[worker] alerts-check lỗi:', describeError(err))
        }
      })
      await started.schedule(DAILY_SUMMARY, DAILY_SUMMARY_CRON, null, {
        tz: 'Asia/Ho_Chi_Minh',
      })
      const stats = createDailyStats(c.db)
      await started.work(DAILY_SUMMARY, async () => {
        try {
          await c.tokens.checkAll()
        } catch (err) {
          console.error('[worker] kiểm tra token lỗi:', describeError(err))
        }
        try {
          await dailySummary({
            stats,
            notifyDaily: c.notifier.notifyDaily,
            now,
          })
        } catch (err) {
          console.error('[worker] daily-summary lỗi:', describeError(err))
        }
      })
      await started.schedule(INSIGHTS_SYNC, INSIGHTS_SYNC_CRON, null, {
        tz: 'Asia/Ho_Chi_Minh',
      })
      await started.work(INSIGHTS_SYNC, async () => {
        try {
          await c.insightsSync.run()
        } catch (err) {
          console.error('[worker] insights-sync lỗi:', describeError(err))
        }
      })
      await started.schedule(INSIGHTS_RECENT, INSIGHTS_RECENT_CRON, null, {
        tz: 'Asia/Ho_Chi_Minh',
      })
      await started.work(INSIGHTS_RECENT, async () => {
        try {
          await c.insightsSync.runRecent()
        } catch (err) {
          console.error('[worker] insights-recent lỗi:', describeError(err))
        }
      })
      await started.schedule(MEDIA_CLEANUP, MEDIA_CLEANUP_CRON, null, {
        tz: 'Asia/Ho_Chi_Minh',
      })
      const cleanup = createMediaCleanup({
        repo: c.cleanupRepo,
        mediaDir: c.mediaDir,
        settings: c.settings,
        log,
      })
      await started.work(MEDIA_CLEANUP, async () => {
        try {
          await mediaCleanup({ cleanup, log })
        } catch (err) {
          console.error('[worker] media-cleanup lỗi:', describeError(err))
        }
      })
      const postsService = createPostsService({
        posts: c.postsRepo,
        pages: c.pages,
        rules: c.rulesRepo,
        pools: c.pools,
        pacing: c.pacing,
        enqueue,
      })
      const inbox = startInboxWatcher({
        service: createInboxService({
          imports: createVideoImportsRepository(c.db),
          captionVideo: videoCaptioner(
            c.captionAi,
            createMediaService({ repo: c.mediaRepo, mediaDir: c.mediaDir }),
            async (pageId) =>
              readPageSkill((await c.settings.get()).inboxDir, pageId),
          ),
          settings: c.settings,
          pages: c.pages,
          pools: c.pools,
          linkFormat: c.linkFormat,
          posts: {
            create: postsService.create,
            busyByPage: c.postsRepo.busyByPage,
            sameVideoHistory: c.postsRepo.sameVideoHistory,
          },
          mediaDir: c.mediaDir,
          recent: createInboxRecentStore(c.db),
          log,
        }),
        log,
      })
      const timer = setInterval(() => void runSweep(), SWEEP_INTERVAL_MS)
      log('đã sẵn sàng')
      return { boss: started, timer, inbox }
    } catch (err) {
      console.error(
        `[worker] khởi động lỗi, thử lại sau ${delay}ms:`,
        describeError(err),
      )
      await boss?.stop({ graceful: false }).catch(() => {})
      await sleep(delay)
      delay = Math.min(delay * 2, 30_000)
    }
  }
}

let current:
  | { boss: PgBoss; timer: NodeJS.Timeout; inbox: { stop(): Promise<void> } }
  | undefined
const shutdown = createShutdown({
  closeServer: async () => {
    if (current) clearInterval(current.timer)
    await current?.inbox.stop()
  },
  stopBoss: async () => {
    await current?.boss.stop({ graceful: true, timeout: 10_000 })
  },
  endPool: () => c.pool.end(),
})
const onSignal = () => {
  // Chốt chặn: nếu tắt êm quá 15 giây thì thoát cứng.
  setTimeout(() => process.exit(1), 15_000).unref()
  void shutdown().then((code) => process.exit(code))
}
process.on('SIGINT', onSignal)
process.on('SIGTERM', onSignal)

current = await startWithBackoff()
