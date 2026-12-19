import { Hono } from 'hono'
import { hostGuard } from './lib/host-guard'
import { errorHandler } from './lib/http-error'
import { serveWeb } from './lib/serve-web'
import { accountsRoutes } from './modules/accounts/accounts.routes'
import type { AccountsService } from './modules/accounts/accounts.service'
import { alertsRoutes } from './modules/alerts/alerts.routes'
import type { AlertsService } from './modules/alerts/alerts.service'
import { healthRoutes } from './modules/health/health.routes'
import type { HealthService } from './modules/health/health.service'
import { inboxRoutes } from './modules/inbox/inbox.routes'
import type { InboxService } from './modules/inbox/inbox.service'
import {
  type InsightsService,
  insightsRoutes,
} from './modules/insights/insights.routes'
import type { MediaCleanup } from './modules/media/cleanup'
import { mediaRoutes } from './modules/media/media.routes'
import type { MediaService } from './modules/media/media.service'
import { bioRoutes } from './modules/pages/bio.routes'
import type { BioService } from './modules/pages/bio.service'
import { pagesRoutes } from './modules/pages/pages.routes'
import type { PagesService } from './modules/pages/pages.service'
import { captionAiRoutes } from './modules/pools/caption-ai.routes'
import type { CaptionAiService } from './modules/pools/caption-ai.service'
import type { LinkFormatService } from './modules/pools/link-format.service'
import { poolsRoutes } from './modules/pools/pools.routes'
import type { PoolsService } from './modules/pools/pools.service'
import { postsRoutes } from './modules/posts/posts.routes'
import type { PostsService } from './modules/posts/posts.service'
import { dashboardRoutes, targetsRoutes } from './modules/posts/targets.routes'
import type { TargetsService } from './modules/posts/targets.service'
import { rulesRoutes } from './modules/rules/rules.routes'
import type { RulesService } from './modules/rules/rules.service'
import { settingsRoutes } from './modules/settings/settings.routes'
import type { SettingsService } from './modules/settings/settings.service'
import { telegramRoutes } from './modules/telegram/telegram.routes'

export function createApp(deps: {
  health: HealthService
  settings: SettingsService
  pages: PagesService
  accounts?: AccountsService
  rules: RulesService
  bio?: BioService
  captionAi?: CaptionAiService
  pools: PoolsService
  linkFormat?: LinkFormatService
  media: MediaService
  mediaCleanup: MediaCleanup
  posts: PostsService
  inbox: InboxService
  targets: TargetsService
  alerts: AlertsService
  insights?: InsightsService
  telegram: Parameters<typeof telegramRoutes>[0]
  allowedHosts: string[]
  webDistDir?: string
}) {
  const app = new Hono()
  app.use('*', hostGuard({ allowedHosts: deps.allowedHosts }))
  app.route('/api/health', healthRoutes(deps.health))
  app.route('/api/settings', settingsRoutes(deps.settings))
  app.route('/api/pages', pagesRoutes(deps.pages, deps.pools))
  app.route('/api/rules', rulesRoutes(deps.rules))
  if (deps.accounts) app.route('/api/accounts', accountsRoutes(deps.accounts))
  if (deps.bio) app.route('/api/page-bio', bioRoutes(deps.bio))
  if (deps.captionAi)
    app.route('/api/caption-ai', captionAiRoutes(deps.captionAi, deps.media))
  app.route('/api/pools', poolsRoutes(deps.pools, deps.linkFormat))
  app.route('/api/inbox', inboxRoutes(deps.inbox))
  app.route('/api/media', mediaRoutes(deps.media, deps.mediaCleanup))
  app.route('/api/posts', postsRoutes(deps.posts))
  app.route('/api/targets', targetsRoutes(deps.targets))
  app.route('/api/alerts', alertsRoutes(deps.alerts))
  app.route('/api/telegram', telegramRoutes(deps.telegram))
  app.route('/api/dashboard', dashboardRoutes(deps.targets))
  if (deps.insights) app.route('/api/overview', insightsRoutes(deps.insights))
  if (deps.webDistDir) serveWeb(app, deps.webDistDir)
  app.notFound((c) =>
    c.json({ error: { code: 'not_found', message: 'Không tìm thấy' } }, 404),
  )
  app.onError(errorHandler)
  return app
}
