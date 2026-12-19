import { describe, expect, it, vi } from 'vitest'
import type { GraphClient } from '../facebook/graph-client'
import { GraphError } from '../facebook/graph-error'
import {
  createInsightsSync,
  type DailyRow,
  type PostRow,
} from './insights.sync'

describe('createInsightsSync', () => {
  it('lưu follower, lượt xem theo ngày (dùng tên chỉ số dự phòng) và số liệu bài/reel', async () => {
    const get = vi.fn(async (path: string, params: Record<string, string>) => {
      if (path === '/p1') return { followers_count: 151 }
      if (path === '/p1/insights') {
        // Tên mới bị từ chối thì dùng tên cũ.
        if (params.metric === 'page_media_view')
          throw new GraphError('other', 'invalid metric', { code: 100 })
        return {
          data: [
            {
              name: params.metric,
              values: [{ value: 40, end_time: '2026-12-18T08:00:00+0000' }],
            },
          ],
        }
      }
      if (path === '/p1/published_posts')
        return {
          data: [
            {
              id: 'p1_9',
              message: 'Video muối tỏi',
              created_time: '2026-12-17T03:00:00+0000',
              full_picture: 'https://x/pic.jpg',
              permalink_url: 'https://fb.com/p1_9',
              status_type: 'added_video',
              attachments: {
                data: [{ media_type: 'video', target: { id: 'v9' } }],
              },
              shares: { count: 2 },
              comments: { summary: { total_count: 5 } },
              reactions: { summary: { total_count: 30 } },
              insights: {
                data: [
                  {
                    name: 'post_media_view',
                    period: 'lifetime',
                    values: [{ value: 984 }],
                  },
                  {
                    name: 'post_total_media_view_unique',
                    period: 'lifetime',
                    values: [{ value: 700 }],
                  },
                ],
              },
            },
          ],
        }
      if (path === '/p1/videos')
        return {
          data: [
            {
              id: 'v9',
              length: 64.4,
              created_time: '2026-12-17T03:00:00+0000',
              video_insights: {
                data: [
                  { name: 'blue_reels_play_count', values: [{ value: 950 }] },
                  {
                    name: 'post_video_avg_time_watched',
                    values: [{ value: 3172 }],
                  },
                  { name: 'post_video_view_time', values: [{ value: 82476 }] },
                  { name: 'post_video_followers', values: [{ value: 3 }] },
                  {
                    name: 'post_video_retention_graph',
                    values: [{ value: { '1': 0.8, '0': 1 } }],
                  },
                ],
              },
            },
          ],
        }
      if (path === '/p1/video_reels')
        return {
          data: [{ id: 'v9', created_time: '2026-12-17T03:00:00+0000' }],
        }
      throw new Error(`unexpected ${path}`)
    })
    const daily: DailyRow[] = []
    const posts: PostRow[] = []
    const setSync = vi.fn(async () => {})
    const sync = createInsightsSync({
      graph: { get } as unknown as GraphClient,
      listPages: async () => [{ id: 'p1', token: 't' }],
      repo: {
        upsertDaily: async (rows) => void daily.push(...rows),
        upsertPosts: async (rows) => void posts.push(...rows),
        addSnapshots: async () => {},
        setSync,
      },
      now: () => new Date('2026-12-19T03:00:00Z'),
    })

    await sync.run()

    expect(daily.find((r) => r.day === '2026-12-19')?.followers).toBe(151)
    const day = daily.find((r) => r.day === '2026-12-18')
    expect(day?.views).toBe(40)
    expect(day?.engagements).toBe(40)
    expect(posts[0]).toMatchObject({
      id: 'p1_9',
      kind: 'reel',
      videoId: 'v9',
      lengthSec: 64.4,
      views: 984,
      viewers: 700,
      plays: 950,
      avgWatchMs: 3172,
      viewTimeMs: 82476,
      followsGained: 3,
      retention: [1, 0.8],
      reactions: 30,
      comments: 5,
      shares: 2,
    })
    expect(setSync).toHaveBeenCalledWith('p1', expect.any(Date), null)
  })

  it('lưu người theo dõi/chưa theo dõi, xem ≥3 giây, nguồn và nhân khẩu học của reel', async () => {
    const life = (name: string, value: unknown) => ({
      name,
      period: 'lifetime',
      values: [{ value }],
    })
    const get = vi.fn(async (path: string, params: Record<string, string>) => {
      if (path === '/p1') return { followers_count: 10 }
      if (path === '/p1/insights') return { data: [] }
      if (path === '/p1/published_posts') {
        const post = {
          id: 'p1_9',
          created_time: '2026-12-17T03:00:00+0000',
          status_type: 'added_video',
          attachments: {
            data: [{ media_type: 'video', target: { id: 'v9' } }],
          },
        }
        if (params.fields?.includes('breakdown(is_from_followers)'))
          return {
            data: [
              {
                ...post,
                insights: {
                  data: [
                    {
                      name: 'post_media_view',
                      period: 'lifetime',
                      values: [
                        { value: 1729, is_from_followers: '1' },
                        { value: 171, is_from_followers: '0' },
                      ],
                    },
                  ],
                },
              },
            ],
          }
        return {
          data: [
            {
              ...post,
              insights: {
                data: [
                  life('post_media_view', 1900),
                  life('post_video_views', 645),
                  {
                    name: 'post_video_views',
                    period: 'day',
                    values: [{ value: 9 }],
                  },
                  life('post_video_views_by_distribution_type', {
                    page_owned: 600,
                    shared: 45,
                  }),
                  life('post_video_view_time_by_age_bucket_and_gender', {
                    'M.25-34': 120000,
                    'F.18-24': 8000,
                  }),
                  life('post_video_view_time_by_country_id', {}),
                ],
              },
            },
          ],
        }
      }
      if (path === '/p1/videos')
        return {
          data: [
            {
              id: 'v9',
              created_time: '2026-12-17T03:00:00+0000',
              video_insights: { data: [life('blue_reels_play_count', 1800)] },
            },
          ],
        }
      if (path === '/p1/video_reels')
        return {
          data: [{ id: 'v9', created_time: '2026-12-17T03:00:00+0000' }],
        }
      throw new Error(`unexpected ${path}`)
    })
    const posts: PostRow[] = []
    const sync = createInsightsSync({
      graph: { get } as unknown as GraphClient,
      listPages: async () => [{ id: 'p1', token: 't' }],
      repo: {
        upsertDaily: async () => {},
        upsertPosts: async (rows) => void posts.push(...rows),
        addSnapshots: async () => {},
        setSync: async () => {},
      },
      now: () => new Date('2026-12-19T03:00:00Z'),
    })

    await sync.run()

    expect(posts[0]).toMatchObject({
      views: 1900,
      views3s: 645,
      viewsFromFollowers: 1729,
      viewsFromNonFollowers: 171,
      viewsByDistribution: { page_owned: 600, shared: 45 },
      viewTimeByAgeGender: { 'M.25-34': 120000, 'F.18-24': 8000 },
      // Facebook trả {} khi chưa đủ người xem: lưu null, không lưu 0%.
      viewTimeByCountry: null,
    })
  })

  it('lỗi tạm thời của Facebook không làm tắt hẳn bộ chỉ số mới; bài video thiếu mã video vẫn có số cấp bài; chỉ lấy giá trị trọn đời', async () => {
    let failOnce = true
    const get = vi.fn(async (path: string, params: Record<string, string>) => {
      if (path === '/p1') return { followers_count: 10 }
      if (path === '/p1/insights') return { data: [] }
      if (path === '/p1/published_posts') {
        if (params.fields?.includes('breakdown')) return { data: [] }
        if (params.fields?.includes('post_video_views') && failOnce) {
          failOnce = false
          throw new GraphError('transient', 'An unexpected error', { code: 2 })
        }
        const life = (name: string, value: unknown) => ({
          name,
          period: 'lifetime',
          values: [{ value }],
        })
        return {
          data: [
            {
              // Video không có attachments.target: vẫn lấy số cấp bài.
              id: 'p1_8',
              created_time: '2026-12-17T03:00:00+0000',
              status_type: 'added_video',
              insights: { data: [life('post_video_views', 40)] },
            },
            {
              id: 'p1_7',
              created_time: '2026-12-16T03:00:00+0000',
              status_type: 'added_video',
              insights: {
                // Chỉ có số theo ngày: không được coi là trọn đời.
                data: [
                  {
                    name: 'post_video_views',
                    period: 'day',
                    values: [{ value: 9 }],
                  },
                ],
              },
            },
          ],
        }
      }
      if (path === '/p1/videos' || path === '/p1/video_reels')
        return { data: [] }
      throw new Error(`unexpected ${path}`)
    })
    const runs: PostRow[][] = []
    const setSync = vi.fn(async () => {})
    const sync = createInsightsSync({
      graph: { get } as unknown as GraphClient,
      listPages: async () => [{ id: 'p1', token: 't' }],
      repo: {
        upsertDaily: async () => {},
        upsertPosts: async (rows) => void runs.push(rows),
        addSnapshots: async () => {},
        setSync,
      },
      now: () => new Date('2026-12-19T03:00:00Z'),
    })

    await sync.run()
    // Lỗi tạm thời: không lưu bài bằng bộ chỉ số dự phòng (sẽ xoá số đã có).
    expect(runs).toEqual([])
    await sync.run()
    const byId = Object.fromEntries((runs.at(-1) ?? []).map((r) => [r.id, r]))
    expect(byId.p1_8?.views3s).toBe(40)
    expect(byId.p1_7?.views3s).toBeNull()
  })

  it('lưu xem ≥3 giây, thời gian xem, xem ≥30 giây, theo dõi/chưa theo dõi theo ngày (lùi 120 ngày qua 2 lần gọi), cảm xúc theo loại, click, xem ≥1 phút và mốc lượt xem', async () => {
    const windows = new Set<string>()
    const get = vi.fn(async (path: string, params: Record<string, string>) => {
      if (path === '/p1') return { followers_count: 10 }
      if (path === '/p1/insights') {
        windows.add(`${params.since}-${params.until}`)
        const end = '2026-12-18T08:00:00+0000'
        if (params.breakdown === 'is_from_followers')
          return {
            data: [
              {
                name: 'page_media_view',
                values: [
                  { value: 4, end_time: end, is_from_followers: '1' },
                  { value: 17, end_time: end, is_from_followers: '0' },
                ],
              },
            ],
          }
        const v: Record<string, number> = {
          page_video_views: 5,
          page_video_view_time: 73000,
          page_video_complete_views_30s: 1,
        }
        return {
          data: [
            {
              name: params.metric,
              values: [{ value: v[params.metric ?? ''] ?? 21, end_time: end }],
            },
          ],
        }
      }
      if (path === '/p1/published_posts') {
        if (params.fields?.includes('breakdown')) return { data: [] }
        const life = (name: string, value: unknown) => ({
          name,
          period: 'lifetime',
          values: [{ value }],
        })
        return {
          data: [
            {
              id: 'p1_9',
              created_time: '2026-12-18T03:00:00+0000',
              status_type: 'added_video',
              insights: {
                data: [
                  life('post_media_view', 10),
                  life('post_total_media_view_unique', 1),
                  life('post_reactions_by_type_total', { like: 1, love: 2 }),
                  life('post_clicks', 4),
                  life('post_video_views_60s_excludes_shorter', 2),
                ],
              },
            },
          ],
        }
      }
      if (path === '/p1/videos' || path === '/p1/video_reels')
        return { data: [] }
      throw new Error(`unexpected ${path}`)
    })
    const daily: DailyRow[] = []
    const posts: PostRow[] = []
    const snaps: { postId: string; at: Date; views: number | null }[] = []
    const sync = createInsightsSync({
      graph: { get } as unknown as GraphClient,
      listPages: async () => [{ id: 'p1', token: 't' }],
      repo: {
        upsertDaily: async (rows) => void daily.push(...rows),
        upsertPosts: async (rows) => void posts.push(...rows),
        addSnapshots: async (rows) => void snaps.push(...rows),
        setSync: async () => {},
      },
      now: () => new Date('2026-12-19T03:00:00Z'),
    })

    await sync.run()

    // 2 cửa sổ, mỗi cửa sổ ≤ 90 ngày, nối liền nhau phủ 120 ngày.
    const spans = [...windows].map((w) => w.split('-').map(Number))
    expect(spans).toHaveLength(2)
    for (const [a, b] of spans)
      expect((b ?? 0) - (a ?? 0)).toBeLessThanOrEqual(90 * 86_400)
    const lo = Math.min(...spans.map((x) => x[0] ?? 0))
    const hi = Math.max(...spans.map((x) => x[1] ?? 0))
    expect(hi - lo).toBe(120 * 86_400)
    const merged = new Map<string, DailyRow>()
    for (const r of daily) merged.set(r.day, { ...merged.get(r.day), ...r })
    expect(merged.get('2026-12-18')).toMatchObject({
      views: 21,
      views3s: 5,
      viewTimeMs: 73000,
      views30s: 1,
      viewsFromFollowers: 4,
      viewsFromNonFollowers: 17,
    })
    expect(posts[0]).toMatchObject({
      reactionsByType: { like: 1, love: 2 },
      clicks: 4,
      views60s: 2,
    })
    expect(snaps).toEqual([
      {
        postId: 'p1_9',
        at: new Date('2026-12-19T03:00:00Z'),
        views: 10,
        viewers: 1,
      },
    ])
  })

  it('đồng bộ nhanh mỗi giờ chỉ ghi mốc lượt xem cho bài ≤ 48 giờ', async () => {
    const get = vi.fn(async (path: string, params: Record<string, string>) => {
      if (path === '/p1/published_posts') {
        expect(Number(params.since)).toBe(
          Date.parse('2026-12-17T03:00:00Z') / 1000,
        )
        return {
          data: [
            {
              id: 'p1_9',
              created_time: '2026-12-18T03:00:00+0000',
              insights: {
                data: [
                  {
                    name: 'post_media_view',
                    period: 'lifetime',
                    values: [{ value: 7 }],
                  },
                  {
                    name: 'post_total_media_view_unique',
                    period: 'lifetime',
                    values: [{ value: 2 }],
                  },
                ],
              },
            },
          ],
        }
      }
      throw new Error(`unexpected ${path}`)
    })
    const snaps: unknown[] = []
    const sync = createInsightsSync({
      graph: { get } as unknown as GraphClient,
      listPages: async () => [{ id: 'p1', token: 't' }],
      repo: {
        upsertDaily: async () => {},
        upsertPosts: async () => {},
        addSnapshots: async (rows) => void snaps.push(...rows),
        setSync: async () => {},
      },
      now: () => new Date('2026-12-19T03:00:00Z'),
    })

    await sync.runRecent()

    expect(snaps).toEqual([
      {
        postId: 'p1_9',
        at: new Date('2026-12-19T03:00:00Z'),
        views: 7,
        viewers: 2,
      },
    ])
  })
})
