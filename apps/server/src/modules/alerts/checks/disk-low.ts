import type { Check } from './types'

export const DISK_LOW = 'disk_low'
export const DISK_LOW_BYTES = 5 * 1024 ** 3

export const diskLow: Check = async (ctx) => {
  const s = await ctx.statfs(ctx.dataDir)
  const free = s.bavail * s.bsize
  if (free >= DISK_LOW_BYTES) return []
  return [
    {
      code: DISK_LOW,
      scope: '',
      severity: 'major',
      message: `Ổ đĩa chứa dữ liệu chỉ còn ${(free / 1024 ** 3).toFixed(1)} GB (dưới 5 GB)`,
      fixHint: 'Dọn file cũ hoặc bật tự dọn file đã đăng trong Cài đặt',
      fixPath: '/settings',
    },
  ]
}
