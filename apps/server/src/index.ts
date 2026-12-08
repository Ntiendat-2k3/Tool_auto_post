import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { serve } from '@hono/node-server'
import { createApp } from './app'
import { parseEnv } from './config/env'
import { createDb } from './db/client'
import { createCipher } from './lib/crypto'
import { createGraphClient } from './modules/facebook/graph-client'
import { createHealthService } from './modules/health/health.service'
import { createMediaRepository } from './modules/media/media.repository'
import { createMediaService } from './modules/media/media.service'
import { createPageSlotsRepository } from './modules/pages/page-slots.repository'
import { createPagesRepository } from './modules/pages/pages.repository'
import { createPagesService } from './modules/pages/pages.service'
import { createSettingsRepository } from './modules/settings/settings.repository'
import { createSettingsService } from './modules/settings/settings.service'

const envFile = resolve(import.meta.dirname, '../../../.env')
if (existsSync(envFile)) process.loadEnvFile(envFile)
const env = parseEnv(process.env)

const { db, ping } = createDb(env.DATABASE_URL)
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
const app = createApp({
  health: createHealthService({ pingDb: ping }),
  settings,
  pages: createPagesService({
    repo: createPagesRepository(db),
    slotsRepo: createPageSlotsRepository(db),
    graph: createGraphClient(),
    cipher,
    settings,
  }),
  media: createMediaService({
    repo: createMediaRepository(db),
    mediaDir: resolve(env.MEDIA_DIR),
  }),
  allowedHosts,
})

serve({ fetch: app.fetch, port: env.PORT, hostname: '127.0.0.1' }, (info) => {
  console.log(`API lắng nghe tại http://127.0.0.1:${info.port}`)
})
