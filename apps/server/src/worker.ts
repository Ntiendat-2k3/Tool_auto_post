import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { parseEnv } from './config/env'
import { createBoss } from './jobs/boss'

const envFile = resolve(import.meta.dirname, '../../../.env')
if (existsSync(envFile)) process.loadEnvFile(envFile)
const env = parseEnv(process.env)

const SHUTDOWN_TIMEOUT_MS = 15_000

const boss = createBoss(env.DATABASE_URL)
boss.on('error', (error) => {
  console.error('pg-boss lỗi:', error)
})

await boss.start()
console.log('pg-boss started')

let stopping = false
async function shutdown(signal: string) {
  if (stopping) return
  stopping = true
  console.log(`Nhận ${signal}, đang tắt worker...`)
  setTimeout(() => process.exit(1), SHUTDOWN_TIMEOUT_MS).unref()
  try {
    await boss.stop({ graceful: true })
    process.exit(0)
  } catch (error) {
    console.error('Tắt pg-boss thất bại:', error)
    process.exit(1)
  }
}

process.on('SIGINT', () => void shutdown('SIGINT'))
process.on('SIGTERM', () => void shutdown('SIGTERM'))
