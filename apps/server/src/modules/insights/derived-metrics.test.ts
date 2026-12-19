import { describe, expect, it } from 'vitest'
import { distributionOf, estimateViewsAtLeast } from './derived-metrics'

describe('chỉ số tự tính', () => {
  it('ước tính lượt xem ≥ 3 giây từ biểu đồ giữ chân và tính phân phối theo trung vị', () => {
    // Video 10 giây, 11 mốc (mỗi mốc 1 giây): giây 3 còn 60% người xem.
    const retention = [1, 0.9, 0.7, 0.6, 0.5, 0.5, 0.4, 0.4, 0.3, 0.3, 0.2]
    expect(estimateViewsAtLeast(200, retention, 10, 3)).toBe(120)

    const posts = [
      { pageId: 'p', kind: 'reel', views: 100 },
      { pageId: 'p', kind: 'reel', views: 200 },
      { pageId: 'p', kind: 'reel', views: 400 },
    ]
    const d = distributionOf(posts, posts)
    expect(d.get(posts[2] as (typeof posts)[number])).toBe(2)
  })
})
