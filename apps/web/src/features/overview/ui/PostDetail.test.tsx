import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeAll, expect, it, vi } from 'vitest'
import { PostDetail } from './PostDetail'
import { postFixture, stubMatchMedia } from './test-fixtures'

beforeAll(() => vi.stubGlobal('matchMedia', stubMatchMedia()))
afterEach(cleanup)

it('reel: đủ các khối như "Thông tin chi tiết về bài viết" của Facebook', () => {
  render(<PostDetail r={postFixture()} />)
  for (const t of [
    'Lượt xem theo thời gian',
    'Lượt xem trung bình trên mỗi người xem',
    'Tỷ lệ giữ chân đối tượng',
    'Lượt xem trong tối thiểu 3 giây',
    'Phần trăm video đã xem trung bình',
    '1 lượt tương tác',
    'Cảm xúc theo loại',
    'Người theo dõi so với Người chưa theo dõi',
    'Lượt theo dõi',
    'Cách mọi người tìm thấy nội dung của bạn',
    'Người đã xem nội dung của bạn',
  ])
    expect(screen.getByText(t)).toBeTruthy()
  // 18 giây trên video 15 giây ⇒ 100% (không vượt quá 100).
  expect(
    screen.getByText('Phần trăm video đã xem trung bình').closest('div')
      ?.parentElement?.textContent,
  ).toContain('100%')
  expect(screen.getByText('10,0')).toBeTruthy()
})

it('bài ảnh: không có khối dành riêng cho video', () => {
  render(
    <PostDetail
      r={postFixture({ kind: 'photo', lengthSec: null, retention: null })}
    />,
  )
  expect(screen.getByText('Lượt xem theo thời gian')).toBeTruthy()
  expect(screen.queryByText('Tỷ lệ giữ chân đối tượng')).toBeNull()
  expect(screen.queryByText('Người đã xem nội dung của bạn')).toBeNull()
})

it('mốc đầu tiên ghi muộn so với lúc đăng: không vẽ đường giả từ 0, ghi rõ bắt đầu ghi từ đâu', () => {
  render(
    <PostDetail
      r={postFixture({
        createdTime: '2026-12-13T10:00:00.000Z',
        snapshots: [{ at: '2026-12-19T10:00:00.000Z', views: 50, viewers: 9 }],
      })}
    />,
  )
  expect(
    screen.getByText(/Tool bắt đầu ghi từ 6 ngày sau khi đăng/),
  ).toBeTruthy()
})
