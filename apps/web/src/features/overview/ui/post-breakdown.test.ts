import { describe, expect, it } from 'vitest'
import { ageGender, countryLabel, share, topShares } from './post-breakdown'

describe('post-breakdown', () => {
  it('share: phần trăm theo tổng hai phần, thiếu số thì null', () => {
    expect(share(1729, 171)).toEqual([91, 9])
    expect(share(0, 0)).toBeNull()
    expect(share(null, 5)).toBeNull()
  })

  it('topShares: 3 mục lớn nhất + Khác, phần trăm theo tổng', () => {
    expect(
      topShares({ VN: 85, US: 2, MX: 1.5, TH: 6, JP: 5.5 }, (k) => k),
    ).toEqual([
      { key: 'VN', label: 'VN', pct: 85 },
      { key: 'TH', label: 'TH', pct: 6 },
      { key: 'JP', label: 'JP', pct: 5.5 },
      { key: 'other', label: 'Khác', pct: 3.5 },
    ])
  })

  it('ageGender: tách giới tính và nhóm tuổi từ khoá "M.25-34"', () => {
    const r = ageGender({ 'M.25-34': 60, 'F.25-34': 20, 'U.18-24': 20 })
    expect(r?.genders).toEqual([
      { key: 'M', label: 'Nam', pct: 60 },
      { key: 'F', label: 'Nữ', pct: 20 },
      { key: 'U', label: 'Không xác định', pct: 20 },
    ])
    expect(r?.ages).toEqual([
      { key: '25-34', label: '25-34', pct: 80 },
      { key: '18-24', label: '18-24', pct: 20 },
    ])
  })

  it('ageGender: khoá không đúng định dạng thì hiện nguyên, không đoán', () => {
    const r = ageGender({ abc: 3, 'M.25-34': 1 })
    expect(r?.genders).toBeNull()
    expect(r?.ages.map((a) => a.label)).toEqual(['abc', 'M.25-34'])
  })

  it('countryLabel: mã 2 chữ thành tên, mã lạ giữ nguyên', () => {
    expect(countryLabel('VN')).toMatch(/Việt Nam/)
    expect(countryLabel('XYZ1')).toBe('XYZ1')
  })
})
