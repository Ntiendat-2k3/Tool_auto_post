import type { TargetDto } from '@tap/shared'
import { describe, expect, it } from 'vitest'
import { toCsv } from './export-csv'

const row: TargetDto = {
  id: 't1',
  postId: 'p1',
  pageId: 'pg',
  pageName: 'Trang A',
  kind: 'text',
  scheduledAt: '2026-12-08T01:00:00.000Z',
  originalScheduledAt: '2026-12-08T01:00:00.000Z',
  status: 'queued',
  attempts: 0,
  renderedContent: 'Nói "chào"\nnhé',
  renderedComment: null,
  fbPostId: null,
  permalink: null,
  errorCode: null,
  errorMessage: null,
  commentWarning: null,
  note: null,
  publishedAt: null,
}

describe('toCsv', () => {
  it('có BOM, escape ngoặc kép, giữ xuống dòng, giờ theo giờ Việt Nam', () => {
    const csv = toCsv([row])
    expect(csv.startsWith('\uFEFF')).toBe(true)
    expect(csv).toContain('"Nói ""chào""\nnhé"')
    expect(csv).toContain('08/12/2026 08:00')
  })
})
