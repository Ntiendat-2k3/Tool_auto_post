import type { Check } from './types'

export const RECENT_FAILURES = 'recent_failures'

export const recentFailures: Check = async (ctx) => {
  const n = await ctx.queries.failedSince(
    new Date(ctx.now.getTime() - 24 * 3_600_000),
  )
  if (n === 0) return []
  return [
    {
      code: RECENT_FAILURES,
      scope: '',
      severity: 'major',
      message: `Có ${n} bài đăng lỗi trong 24 giờ qua`,
      fixHint: 'Xem lý do lỗi ở danh sách bài và đăng lại',
      fixPath: '/posts',
    },
  ]
}
