import { resolve } from 'node:path'
import type { Check } from './types'

export const INBOX_MISSING = 'inbox_missing'

export const inboxMissing: Check = async (ctx) => {
  const { inboxDir } = await ctx.settings.get()
  const dir = resolve(inboxDir)
  if (await ctx.dirExists(dir)) return []
  return [
    {
      code: INBOX_MISSING,
      scope: '',
      severity: 'minor',
      message: `Thư mục nhập không tồn tại: ${dir}`,
      fixHint: 'Tạo thư mục này hoặc đổi đường dẫn ở màn Thư mục nhập',
      fixPath: '/inbox',
    },
  ]
}
