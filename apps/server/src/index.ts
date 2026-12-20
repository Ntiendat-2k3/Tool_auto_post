import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { serve } from '@hono/node-server'
import { createApp } from './app'
import { parseEnv } from './config/env'
import { createContainer } from './container'
import { createBoss } from './jobs/boss'
import {
  enqueueBackfillComment,
  enqueueBioBatch,
  enqueueConfirm,
  enqueueDueComment,
  enqueueTarget,
  ensureQueues,
} from './jobs/queues'
import { describeError } from './lib/describe-error'
import { createShutdown } from './lib/shutdown'
import { createHealthService } from './modules/health/health.service'
import { createInboxRecentStore } from './modules/inbox/inbox.repository'
import { createInboxService } from './modules/inbox/inbox.service'
import { readPageSkill } from './modules/inbox/page-skill'
import { createVideoImportsRepository } from './modules/inbox/video-imports.repository'
import { videoCaptioner } from './modules/inbox/video-library'
import {
  createVideoListRepository,
  removeLibraryVideos,
} from './modules/inbox/video-list.repository'
import { createMediaCleanup } from './modules/media/cleanup'
import { createMediaService } from './modules/media/media.service'
import { createBioService } from './modules/pages/bio.service'
import { createPostsService } from './modules/posts/posts.service'
import { createTargetsService } from './modules/posts/targets.service'

const envFile = resolve(import.meta.dirname, '../../../.env')
if (existsSync(envFile)) process.loadEnvFile(envFile)
const env = parseEnv(process.env)

const allowedHosts = [
  `127.0.0.1:${env.PORT}`,
  `localhost:${env.PORT}`,
  '127.0.0.1:5173',
  'localhost:5173',
]
// API chỉ gửi job: tắt giám sát/lịch của pg-boss (worker lo phần đó).
const boss = createBoss(env.DATABASE_URL, { supervise: false, schedule: false })
boss.on('error', (err) => console.error('[boss]', describeError(err)))
await boss.start()
await ensureQueues(boss)
const enqueue = (targetId: string, at: Date) =>
  enqueueTarget(boss, targetId, at)

const {
  accounts,
  db,
  pool,
  ping,
  bioRepo,
  poolsRepo,
  captionAi,
  settings,
  linkFormat,
  pages,
  rules,
  pools,
  alerts,
  insights,
  makeTelegramClient,
  rulesRepo,
  postsRepo,
  pacing,
  targetComments,
  targetsRepo,
  fbSync,
  mediaRepo,
  cleanupRepo,
  mediaDir,
} = createContainer(env, {
  enqueue,
  dueComment: (id, at) => enqueueDueComment(boss, id, at),
  confirm: (id, at) => enqueueConfirm(boss, id, at),
})

const postsService = createPostsService({
  posts: postsRepo,
  pages,
  rules: rulesRepo,
  pools,
  pacing,
  enqueue,
})

const targetsService = createTargetsService({
  targets: targetsRepo,
  posts: postsRepo,
  pages,
  enqueue,
  enqueueBackfill: (id, at) => enqueueBackfillComment(boss, id, at),
  rules: rulesRepo,
  busyByPage: postsRepo.busyByPage,
  pacing,
  fbSync,
  targetComments,
  pools,
  linkFormat,
})

const mediaService = createMediaService({ repo: mediaRepo, mediaDir })
const app = createApp({
  accounts,
  insights,
  captionAi,
  bio: createBioService({
    repo: bioRepo,
    pools: poolsRepo,
    enqueueBioBatch: (job) => enqueueBioBatch(boss, job),
  }),
  inbox: createInboxService({
    imports: createVideoImportsRepository(db),
    listVideos: createVideoListRepository(db),
    removeVideos: (ids) => removeLibraryVideos(db, ids),
    captionVideo: videoCaptioner(captionAi, mediaService, async (pageId) =>
      readPageSkill((await settings.get()).inboxDir, pageId),
    ),
    targets: targetsService,
    settings,
    pages,
    pools,
    linkFormat,
    posts: {
      create: postsService.create,
      busyByPage: postsRepo.busyByPage,
      sameVideoHistory: postsRepo.sameVideoHistory,
    },
    mediaDir,
    recent: createInboxRecentStore(db),
  }),
  alerts,
  telegram: { settings, client: makeTelegramClient },
  health: createHealthService({ pingDb: ping }),
  settings,
  pages,
  rules,
  pools,
  linkFormat,
  media: mediaService,
  mediaCleanup: createMediaCleanup({
    repo: cleanupRepo,
    mediaDir,
    settings,
    log: (m) => console.log(`[media] ${m}`),
  }),
  posts: postsService,
  targets: targetsService,
  allowedHosts,
  webDistDir: resolve(import.meta.dirname, '../../web/dist'),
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
const onSignal = () => {
  // Chốt chặn: nếu tắt êm quá 15 giây thì thoát cứng.
  setTimeout(() => process.exit(1), 15_000).unref()
  void shutdown().then((code) => process.exit(code))
}
process.on('SIGINT', onSignal)
process.on('SIGTERM', onSignal)
