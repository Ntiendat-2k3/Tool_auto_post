import { PgBoss } from 'pg-boss'

export function createBoss(url: string): PgBoss {
  return new PgBoss(url)
}
