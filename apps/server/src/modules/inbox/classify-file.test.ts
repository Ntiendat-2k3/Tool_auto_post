import { describe, expect, it } from 'vitest'
import { classifyFile } from './classify-file'

describe('classifyFile', () => {
  it('mp4 dọc 9:16 dài 30 giây là reel', () => {
    const info = { width: 1080, height: 1920, durationSec: 30 }
    expect(classifyFile('a.mp4', 'video/mp4', info)).toBe('reel')
  })

  it('mp4 ngang là video', () => {
    const info = { width: 1920, height: 1080, durationSec: 30 }
    expect(classifyFile('a.mp4', 'video/mp4', info)).toBe('video')
  })

  it('gif thì bỏ qua', () => {
    expect(classifyFile('a.gif', 'image/gif', null)).toBeNull()
  })
})
