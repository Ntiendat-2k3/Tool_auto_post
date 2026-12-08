import { type ConstructorOptions, PgBoss } from 'pg-boss'

export function createBoss(
  url: string,
  opts?: Omit<ConstructorOptions, 'connectionString'>,
): PgBoss {
  return new PgBoss({ connectionString: url, ...opts })
}
