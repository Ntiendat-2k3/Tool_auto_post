import { drizzle } from 'drizzle-orm/node-postgres'
import pg from 'pg'

export function createDb(url: string) {
  const pool = new pg.Pool({ connectionString: url })
  // Kết nối rảnh bị đứt (vd. DB dừng) không được làm sập tiến trình.
  pool.on('error', (err) => {
    console.error('[db] lỗi kết nối:', err.message)
  })
  const db = drizzle(pool)
  async function ping(): Promise<void> {
    await pool.query('select 1')
  }
  return { db, pool, ping }
}
