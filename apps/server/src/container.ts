import { stat, statfs, unlink } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { and, eq, inArray } from 'drizzle-orm'
import type { Env } from './config/env'
import { createDb } from './db/client'
import { media } from './db/schema'
import { createCipher } from './lib/crypto'
import { describeError } from './lib/describe-error'
import { createAccountsRepository } from './modules/accounts/accounts.repository'
import { createAccountsService } from './modules/accounts/accounts.service'
import {
  createScheduledRecheckRepo,
  recheckScheduledAfterTokenLoss,
} from './modules/accounts/recheck-scheduled'
import { createTokensService } from './modules/accounts/tokens.service'
import {
  createAlertsRepository,
  createCheckQueries,
} from './modules/alerts/alerts.repository'
import { createAlertsService } from './modules/alerts/alerts.service'
import { buildChecks } from './modules/alerts/checks'
import { createRaiseAlert } from './modules/alerts/raise-alert'
import { createGraphClient } from './modules/facebook/graph-client'
import { createInsightsRepository } from './modules/insights/insights.repository'
import { createInsightsSync } from './modules/insights/insights.sync'
import {
  createCleanupRepo,
  resolveContainedPath,
  unreferencedMediaCondition,
} from './modules/media/cleanup'
import { createMediaRepository } from './modules/media/media.repository'
import { createBioRepository } from './modules/pages/bio.repository'
import { createPagesRepository } from './modules/pages/pages.repository'
import { createPagesService } from './modules/pages/pages.service'
import { createCaptionAiService } from './modules/pools/caption-ai.service'
import { createLinkFormatService } from './modules/pools/link-format.service'
import { createPoolsRepository } from './modules/pools/pools.repository'
import { createPoolsService } from './modules/pools/pools.service'
import {
  createFbScheduleSync,
  type FbJobs,
} from './modules/posts/fb-schedule-sync'
import { createPostsRepository } from './modules/posts/posts.repository'
import { createPublishRepository } from './modules/posts/publish.repository'
import { createTargetCommentsRepository } from './modules/posts/target-comments.repository'
import { createTargetsRepository } from './modules/posts/targets.repository'
import { createRulesRepository } from './modules/rules/rules.repository'
import { createRulesService } from './modules/rules/rules.service'
import type { PacingSource } from './modules/scheduling/pacing'
import { createSettingsRepository } from './modules/settings/settings.repository'
import { createSettingsService } from './modules/settings/settings.service'
import { createNotifier } from './modules/telegram/notifier'
import { createTelegramClient } from './modules/telegram/telegram-client'

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Dựng phần dùng chung cho API (index.ts) và worker (worker.ts).
 * `jobs` (chỉ API): bật đồng bộ bài hẹn trên Facebook khi sửa/huỷ/đổi chế độ trang.
 */
export function createContainer(env: Env, jobs?: FbJobs) {
  const { db, pool, ping } = createDb(env.DATABASE_URL)
  const cipher = createCipher(env.TOKEN_ENC_KEY)
  const poolsRepo = createPoolsRepository(db)
  const graph = createGraphClient()
  const settingsRepo = createSettingsRepository(db)
  const settings = createSettingsService({
    repo: settingsRepo,
    envGeminiKey: env.GEMINI_API_KEY,
    cipher,
  })
  const linkFormat = createLinkFormatService({ repo: settingsRepo })
  const rulesRepo = createRulesRepository(db)
  const pagesRepo = createPagesRepository(db)
  const targetComments = createTargetCommentsRepository(db)
  const targetsRepo = createTargetsRepository(db, { targetComments })
  const fbSync = jobs
    ? createFbScheduleSync({
        graph,
        targets: targetsRepo,
        pages: {
          getPageToken: (id) => pages.getPageToken(id),
          getPublishMode: (id) => pages.getPublishMode(id),
        },
        jobs,
        targetComments,
      })
    : undefined
  const accountsRepo = createAccountsRepository(db)
  /** Worker gán `enqueue` sau khi pg-boss chạy (API nhận qua `jobs`). */
  const tokenHooks: { enqueue?: (id: string, at: Date) => Promise<void> } = {
    enqueue: jobs?.enqueue,
  }
  const tokens = createTokensService({
    repo: accountsRepo,
    pages: pagesRepo,
    cipher,
    graph,
    settings,
    // notifier được tạo bên dưới; chỉ gọi lúc chạy.
    notify: (text) => notifier.notifyText(text),
    onInvalid: async (pageId, accountId) => {
      const enqueue = tokenHooks.enqueue
      if (!enqueue) return
      try {
        const r = await recheckScheduledAfterTokenLoss(
          {
            targets: createScheduledRecheckRepo(db),
            pickToken: (p, ex) => tokens.pickToken(p, ex),
            graph,
            enqueue,
            now: () => new Date(),
            log: (m) => console.log(`[accounts] ${m}`),
          },
          pageId,
          accountId,
        )
        if (r.requeued > 0)
          console.log(
            `[accounts] trang ${pageId}: ${r.requeued} bài hẹn bị mất, đã đưa về hàng chờ`,
          )
      } catch (e) {
        console.log(`[accounts] kiểm tra bài hẹn lỗi: ${describeError(e)}`)
      }
    },
  })
  const pages = createPagesService({
    repo: pagesRepo,
    rules: rulesRepo,
    graph,
    cipher,
    settings,
    tokens,
    adminsByPage: () => accountsRepo.adminsByPage(),
    onPublishModeChange: fbSync
      ? (change) => fbSync.onPublishModeChange(change)
      : undefined,
    onImported: (longToken, fbAccounts, ids) =>
      accounts
        .linkImported(longToken, fbAccounts, ids)
        .catch((e) =>
          console.log(
            `[accounts] liên kết trang vừa nhập lỗi: ${describeError(e)}`,
          ),
        ),
  })
  const accounts = createAccountsService({
    onTokenInvalid: (p, a, err) => tokens.markInvalid(p, a, err),
    repo: accountsRepo,
    pages: pagesRepo,
    graph,
    cipher,
    settings,
  })
  const alertsRepo = createAlertsRepository(db)
  const mediaDir = resolve(env.MEDIA_DIR)
  const cleanupRepo = createCleanupRepo(db)

  async function deleteUnreferencedMedia(mediaIds: string[]): Promise<void> {
    const uniqueIds = [...new Set(mediaIds)].filter((id) => UUID_RE.test(id))
    if (uniqueIds.length === 0) return

    const rows = await db
      .select({ id: media.id, path: media.path })
      .from(media)
      .where(and(inArray(media.id, uniqueIds), unreferencedMediaCondition(db)))

    for (const row of rows) {
      let canDeleteRow = !row.path
      if (row.path) {
        const abs = resolveContainedPath(mediaDir, row.path)
        if (abs) {
          try {
            await unlink(abs)
            canDeleteRow = true
          } catch (err) {
            if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
              canDeleteRow = true
            } else {
              console.warn(`[media] không xoá được ${abs}: ${String(err)}`)
            }
          }
        } else {
          console.warn(
            `[media] bỏ qua đường dẫn ngoài thư mục media: ${row.path}`,
          )
        }
      }
      if (canDeleteRow) {
        await db
          .delete(media)
          .where(and(eq(media.id, row.id), unreferencedMediaCondition(db)))
      }
    }
  }
  const insightsRepo = createInsightsRepository(db)
  const insightsSync = createInsightsSync({
    graph,
    repo: insightsRepo,
    listPages: async () => {
      const out: { id: string; token: string }[] = []
      for (const id of await insightsRepo.activePageIds()) {
        if ((await pages.getStatus(id)) !== 'active') continue
        try {
          out.push({ id, token: await pages.getPageToken(id) })
        } catch {
          // Trang chưa có token: bỏ qua.
        }
      }
      return out
    },
    log: (msg) => console.log(`[insights] ${msg}`),
  })
  const insights = {
    overview: (days: number) => insightsRepo.overview(days, new Date()),
    content: (days: number, pageId: string | null) =>
      insightsRepo.content(days, pageId, new Date()),
    syncNow: () => {
      insightsSync
        .run()
        .catch((e) => console.error('[insights] đồng bộ lỗi:', e))
    },
  }
  const checkQueries = createCheckQueries(db)
  const makeTelegramClient = (token: string) =>
    createTelegramClient({ fetch, token })
  const notifier = createNotifier({
    settings,
    client: makeTelegramClient,
    alerts: {
      raise: createRaiseAlert(alertsRepo),
      lastSeen: (code) => alertsRepo.lastSeenOpen(code),
      resolve: (code) => alertsRepo.resolveByCode(code, new Date()),
    },
    pageName: async (id) => (await pagesRepo.getMany([id]))[0]?.name ?? null,
    log: (msg) => console.log(`[telegram] ${msg}`),
  })
  const alerts = createAlertsService({
    notifyAlerts: notifier.notifyAlerts,
    repo: alertsRepo,
    checks: () =>
      buildChecks({
        now: new Date(),
        queries: checkQueries,
        rules: rulesRepo,
        settings,
        dataDir: dirname(mediaDir),
        statfs,
        dirExists: async (p) =>
          (await stat(p).catch(() => null))?.isDirectory() ?? false,
      }),
    log: (msg) => console.log(`[alerts] ${msg}`),
  })
  const postsRepo = createPostsRepository(db)
  /** Nguồn giãn cách toàn hệ thống và độ lệch cho mọi chỗ lập lịch. */
  const pacing: PacingSource = {
    busyAll: postsRepo.busyAll,
    getSchedulingParams: settings.getSchedulingParams,
  }

  return {
    insights,
    insightsSync,
    makeTelegramClient,
    notifier,
    db,
    pool,
    ping,
    cipher,
    graph,
    settings,
    linkFormat,
    pages,
    postsRepo,
    pacing,
    accountsRepo,
    pagesRepo,
    accounts,
    tokenHooks,
    tokens,
    publishRepo: createPublishRepository(db),
    targetComments,
    targetsRepo,
    fbSync,
    alerts,
    raiseAlert: createRaiseAlert(alertsRepo),
    rulesRepo,
    rules: createRulesService({
      repo: rulesRepo,
      existingOwnerIds: async (_type, ids) =>
        (await pagesRepo.getMany(ids)).map((p) => p.id),
      busyByPage: postsRepo.busyByPage,
      pacing,
    }),
    bioRepo: createBioRepository(db),
    poolsRepo,
    captionAi: createCaptionAiService({ settings, pools: poolsRepo }),
    pools: createPoolsService({
      repo: poolsRepo,
      existingOwnerIds: async (_type, ids) =>
        (await pagesRepo.getMany(ids)).map((p) => p.id),
      deleteUnreferencedMedia,
    }),
    mediaRepo: createMediaRepository(db),
    cleanupRepo,
    deleteUnreferencedMedia,
    mediaDir,
  }
}
