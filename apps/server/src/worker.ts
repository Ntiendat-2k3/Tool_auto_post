import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import type { PgBoss } from 'pg-boss'
import { parseEnv } from './config/env'
import { createContainer } from './container'
import { createBoss } from './jobs/boss'
import { createPublishTargetHandler } from './jobs/publish-target'
import { enqueueTarget, ensureQueues, PUBLISH_TARGET } from './jobs/queues'
import { SWEEP_INTERVAL_MS, sweep } from './jobs/sweep'
import { describeError } from './lib/describe-error'
import { createShutdown } from './lib/shutdown'
import { postComment, publish } from './modules/facebook/publishers'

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
      const enqueue = (id: string, at: Date) => enqueueTarget(started, id, at)
      const now = () => new Date()
      const inFlight = new Set<string>()
      const handle = createPublishTargetHandler({
        targets: c.publishRepo,
        rules: c.rulesRepo,
        pages: c.pages,
        settings: c.settings,
        graph: c.graph,
        publish,
        postComment,
        enqueue,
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
      const timer = setInterval(() => void runSweep(), SWEEP_INTERVAL_MS)
      log('đã sẵn sàng')
      return { boss: started, timer }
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

let current: { boss: PgBoss; timer: NodeJS.Timeout } | undefined
const shutdown = createShutdown({
  closeServer: async () => {
    if (current) clearInterval(current.timer)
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
