import type { Check } from './types'

export const TOKEN_INVALID = 'token_invalid'

export const tokenInvalid: Check = async (ctx) =>
  (await ctx.queries.tokenInvalidPages()).map((p) => ({
    code: TOKEN_INVALID,
    scope: p.id,
    severity: 'blocking',
    message: `Token của trang "${p.name}" đã hỏng, không đăng được`,
    fixHint: 'Nhập lại token người dùng để cấp token mới cho trang',
    fixPath: '/pages',
  }))
