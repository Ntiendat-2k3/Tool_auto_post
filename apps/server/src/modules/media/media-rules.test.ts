import { describe, expect, it } from 'vitest'
import { checkMedia } from './media-rules'

const MB = 1024 * 1024

describe('checkMedia', () => {
  it('reel 120 giây bị từ chối', () => {
    const r = checkMedia(
      {
        mime: 'video/mp4',
        size: MB,
        info: { durationSec: 120, width: 1080, height: 1920 },
      },
      'reel',
    )
    expect(r.ok).toBe(false)
    expect(r.error).toBeTruthy()
  })

  it('reel ngang bị từ chối', () => {
    const r = checkMedia(
      {
        mime: 'video/mp4',
        size: MB,
        info: { durationSec: 20, width: 1920, height: 1080 },
      },
      'reel',
    )
    expect(r.ok).toBe(false)
  })

  it('reel hợp lệ', () => {
    const r = checkMedia(
      {
        mime: 'video/mp4',
        size: MB,
        info: { durationSec: 3, width: 1080, height: 1920 },
      },
      'reel',
    )
    expect(r).toEqual({ ok: true, warnings: [] })
  })

  it('reel không đọc được info chỉ cảnh báo', () => {
    const r = checkMedia({ mime: 'video/mp4', size: MB, info: null }, 'reel')
    expect(r.ok).toBe(true)
    expect(r.warnings).toHaveLength(1)
  })

  it('reel không nhận mov', () => {
    expect(
      checkMedia({ mime: 'video/quicktime', size: MB, info: null }, 'reel').ok,
    ).toBe(false)
  })

  it('ảnh 11 MB bị từ chối', () => {
    expect(
      checkMedia({ mime: 'image/png', size: 11 * MB, info: null }, 'image').ok,
    ).toBe(false)
  })

  it('ảnh gif bị từ chối', () => {
    expect(
      checkMedia({ mime: 'image/gif', size: MB, info: null }, 'image').ok,
    ).toBe(false)
  })

  it('video mov hợp lệ, ảnh webp hợp lệ', () => {
    expect(
      checkMedia(
        { mime: 'video/quicktime', size: 500 * MB, info: null },
        'video',
      ).ok,
    ).toBe(true)
    expect(
      checkMedia({ mime: 'image/webp', size: MB, info: null }, 'image').ok,
    ).toBe(true)
  })
})
