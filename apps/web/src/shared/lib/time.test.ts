import dayjs from 'dayjs'
import { describe, expect, it } from 'vitest'
import { formatVn, isoToPicker, pickerToIso } from './time'

describe('time (Asia/Ho_Chi_Minh)', () => {
  it('chọn 08:00 ngày 2026-12-09 là 01:00Z và hiển thị lại 08:00', () => {
    const iso = pickerToIso(dayjs('2026-12-09T08:00:00'))
    expect(iso).toBe('2026-12-09T01:00:00.000Z')
    expect(formatVn(iso, 'HH:mm')).toBe('08:00')
    expect(isoToPicker(iso).format('YYYY-MM-DD HH:mm')).toBe('2026-12-09 08:00')
  })
})
