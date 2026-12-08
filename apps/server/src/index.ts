import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { serve } from '@hono/node-server'
import { createApp } from './app'
import { parseEnv } from './config/env'
import { createDb } from './db/client'
import { createBoss } from './jobs/boss'
import { enqueueTarget, ensureQueues } from './jobs/queues'
import { createCipher } from './lib/crypto'
import { createShutdown } from './lib/shutdown'
import { createGraphClient } from './modules/facebook/graph-client'
import { createHealthService } from './modules/health/health.service'
import { createMediaRepository } from './modules/media/media.repository'
import { createMediaService } from './modules/media/media.service'
import { createPageSlotsRepository } from './modules/pages/page-slots.repository'
import { createPagesRepository } from './modules/pages/pages.repository'
import { createPagesService } from './modules/pages/pages.service'
import { createPostsRepository } from './modules/posts/posts.repository'
import { createPostsService } from './modules/posts/posts.service'
import { createTargetsRepository } from './modules/posts/targets.repository'
import { createTargetsService } from './modules/posts/targets.service'
import { createSettingsRepository } from './modules/settings/settings.repository'
import { createSettingsService } from './modules/settings/settings.service'

const envFile = resolve(import.meta.dirname, '../../../.env')
if (existsSync(envFile)) process.loadEnvFile(envFile)
const env = parseEnv(process.env)

const { db, pool, ping } = createDb(env.DATABASE_URL)
const allowedHosts = [
  `127.0.0.1:${env.PORT}`,
  `localhost:${env.PORT}`,
  '127.0.0.1:5173',
  'localhost:5173',
]
const cipher = createCipher(env.TOKEN_ENC_KEY)
const settings = createSettingsService({
  repo: createSettingsRepository(db),
  cipher,
})
const pages = createPagesService({
  repo: createPagesRepository(db),
  slotsRepo: createPageSlotsRepository(db),
  graph: createGraphClient(),
  cipher,
  settings,
})
const postsRepo = createPostsRepository(db)
const boss = createBoss(env.DATABASE_URL)
boss.on('error', (err) => console.error('[boss]', err))
await boss.start()
await ensureQueues(boss)
const enqueue = (targetId: string, at: Date) =>
  enqueueTarget(boss, targetId, at)

const app = createApp({
  health: createHealthService({ pingDb: ping }),
  settings,
  pages,
  media: createMediaService({
    repo: createMediaRepository(db),
    mediaDir: resolve(env.MEDIA_DIR),
  }),
  posts: createPostsService({ posts: postsRepo, pages, settings, enqueue }),
  targets: createTargetsService({
    targets: createTargetsRepository(db),
    posts: postsRepo,
    pages,
    enqueue,
  }),
  allowedHosts,
})

const server = serve(
  { fetch: app.fetch, port: env.PORT, hostname: '127.0.0.1' },
  (info) => {
    console.log(`API lắng nghe tại http://127.0.0.1:${info.port}`)
  },
)

const shutdown = createShutdown({
  closeServer: () =>
    new Promise<void>((res, rej) => {
      server.close((err) => (err ? rej(err) : res()))
      if ('closeIdleConnections' in server) server.closeIdleConnections()
    }),
  stopBoss: () => boss.stop({ graceful: true, timeout: 10_000 }),
  endPool: () => pool.end(),
})
const onSignal = () => void shutdown().then((code) => process.exit(code))
process.on('SIGINT', onSignal)
process.on('SIGTERM', onSignal)
