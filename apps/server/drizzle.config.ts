import { resolve } from 'node:path'
import { defineConfig } from 'drizzle-kit'

process.loadEnvFile(resolve(import.meta.dirname, '../../.env'))

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema',
  out: './src/db/migrations',
  dbCredentials: { url: process.env.DATABASE_URL ?? '' },
})
