import type { ContentPost } from '@tap/shared'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { PostBreakdown } from './PostBreakdown'

afterEach(cleanup)

const base = {
  kind: 'reel',
  views: 1900,
  views3s: 645,
  viewsFromFollowers: 1729,
  viewsFromNonFollowers: 171,
  viewsByDistribution: { page_owned: 600, shared: 45 },
  viewTimeByAgeGender: { 'M.25-34': 75, 'F.18-24': 25 },
  viewTimeByCountry: null,
} as unknown as ContentPost

it('hiện tỉ lệ theo dõi, lượt xem ≥3 giây, nhân khẩu học ghi rõ theo thời gian xem', () => {
  render(<PostBreakdown r={base} />)
  expect(screen.getByText('91%')).toBeTruthy()
  expect(screen.getByText('9%')).toBeTruthy()
  expect(screen.getByText('645')).toBeTruthy()
  expect(
    screen.getByText('Độ tuổi & giới tính (theo thời gian xem)'),
  ).toBeTruthy()
  expect(screen.getByText('25-34')).toBeTruthy()
  expect(screen.getByText('Trang tự đăng')).toBeTruthy()
  // Quốc gia chưa có số: ghi rõ "Chưa có dữ liệu" kèm lý do, không hiện 0%.
  expect(screen.getByText('Chưa có dữ liệu')).toBeTruthy()
  expect(
    screen.getByText(
      'Facebook chỉ trả khi bài có khoảng 100 người xem trở lên',
    ),
  ).toBeTruthy()
})
