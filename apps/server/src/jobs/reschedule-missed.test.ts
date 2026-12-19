import { NATURAL_DEFAULTS } from '@tap/shared'
import { describe, expect, it, vi } from 'vitest'
import type {
  PageScheduleRow,
  PublishRepository,
  PublishTarget,
} from '../modules/posts/publish.repository'
import { rescheduleOverdueOfPage } from './reschedule-missed'

const vn = (s: string) => new Date(`${s}:00+07:00`)

describe('rescheduleOverdueOfPage', () => {
  it('quy tắc tự nhiên: giờ cũ của bài quá hạn không chiếm hạn mức hôm nay', async () => {
    const x: PublishTarget = {
      id: 'x',
      postId: 'px',
      pageId: 'p1',
      kind: 'text',
      linkUrl: null,
      scheduledAt: vn('2026-12-20T08:00'),
      originalScheduledAt: vn('2026-12-20T08:00'),
      status: 'queued',
      attempts: 0,
      renderedContent: 'a',
      renderedComment: null,
      note: null,
      fbPostId: null,
      commentDueAt: null,
    }
    const y: PageScheduleRow = {
      id: 'y',
      status: 'queued',
      scheduledAt: vn('2026-12-20T20:00'),
      originalScheduledAt: vn('2026-12-20T20:00'),
      note: null,
    }
    const moved: Record<string, Date> = {}
    const targets = {
      scheduleRowsOfPage: async () => [{ ...x }, { ...y }],
      update: async (
        id: string,
        _s: unknown,
        patch: { scheduledAt?: Date },
      ) => {
        if (patch.scheduledAt) moved[id] = patch.scheduledAt
        return true
      },
    } as unknown as PublishRepository
    await rescheduleOverdueOfPage(
      {
        targets,
        rules: {
          getEffectiveRule: async () => ({
            ...NATURAL_DEFAULTS,
            postsPerDay: { min: 2, max: 2 },
          }),
        },
        now: () => vn('2026-12-20T10:00'),
        enqueue: vi.fn(async () => {}),
        log: () => {},
        rng: () => 0,
        pacing: {
          // busyAll vẫn trả giờ cũ 08:00 của bài quá hạn.
          busyAll: async () => [
            { pageId: 'p1', at: x.scheduledAt },
            { pageId: 'p1', at: y.scheduledAt },
          ],
          getSchedulingParams: async () => ({
            globalGapMinutes: 4,
            jitterMinutes: 0,
          }),
        },
      },
      x,
      60 * 60_000,
    )
    expect(moved.x?.toISOString().slice(0, 10)).toBe('2026-12-20')
  })
})
