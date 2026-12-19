import type { AccountStatus, PageTokenStatus } from '@tap/shared'

export type TokenRow = {
  pageId: string
  accountId: string
  /** Đã mã hoá. */
  accessToken: string
  status: PageTokenStatus
  lastUsedAt: Date | null
  accountStatus: AccountStatus
}

/**
 * Token dùng lâu nhất chưa dùng (chưa dùng lần nào đứng trước), hoà thì ngẫu
 * nhiên. Bỏ token invalid, tài khoản bị tắt và token trong `exclude`.
 */
export function chooseToken(
  rows: TokenRow[],
  rng: () => number,
  exclude: Set<string> = new Set(),
): TokenRow | null {
  const usable = rows.filter(
    (r) =>
      r.status === 'active' &&
      r.accountStatus !== 'disabled' &&
      !exclude.has(r.accountId),
  )
  if (usable.length === 0) return null
  const key = (r: TokenRow) => r.lastUsedAt?.getTime() ?? -Infinity
  const oldest = Math.min(...usable.map(key))
  const tied = usable.filter((r) => key(r) === oldest)
  return tied[Math.floor(rng() * tied.length)] ?? tied[0] ?? null
}
