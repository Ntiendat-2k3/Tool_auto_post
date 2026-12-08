import { drizzle } from 'drizzle-orm/node-postgres'
import pg from 'pg'
import * as schema from './schema'

export function createDb(url: string) {
  const pool = new pg.Pool({
    connectionString: url,
    connectionTimeoutMillis: 5000,
  })
  // Kết nối rảnh bị đứt (vd. DB dừng) không được làm sập tiến trình.
  pool.on('error', (err) => {
    console.error('[db] lỗi kết nối:', err.message)
  })
  const db = drizzle(pool, { schema })
  async function ping(): Promise<void> {
    await pool.query('select 1')
  }
  return { db, pool, ping }
}
