import { describe, expect, it } from 'vitest'
import { allowedActions } from './target-actions'

describe('allowedActions', () => {
  it('trả về thao tác đúng cho từng trạng thái', () => {
    expect(allowedActions('queued')).toEqual(['edit', 'reschedule', 'cancel'])
    expect(allowedActions('failed')).toEqual(['edit', 'retry', 'cancel'])
    expect(allowedActions('missed')).toEqual(['edit', 'retry', 'cancel'])
    expect(allowedActions('published')).toEqual(['open'])
    expect(allowedActions('draft')).toEqual(['edit', 'cancel'])
    expect(allowedActions('scheduled_on_fb')).toEqual([
      'edit',
      'reschedule',
      'cancel',
      'open',
    ])
    expect(allowedActions('publishing')).toEqual([])
    expect(allowedActions('cancelled')).toEqual([])
  })
})
