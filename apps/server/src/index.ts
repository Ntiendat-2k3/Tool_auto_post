import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { serve } from '@hono/node-server'
import { createApp } from './app'
import { parseEnv } from './config/env'
import { createDb } from './db/client'
import { createHealthService } from './modules/health/health.service'

const envFile = resolve(import.meta.dirname, '../../../.env')
if (existsSync(envFile)) process.loadEnvFile(envFile)
const env = parseEnv(process.env)

const { ping } = createDb(env.DATABASE_URL)
const app = createApp({ health: createHealthService({ pingDb: ping }) })

serve({ fetch: app.fetch, port: env.PORT, hostname: '127.0.0.1' }, (info) => {
  console.log(`API lắng nghe tại http://127.0.0.1:${info.port}`)
})
