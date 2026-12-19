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
})
