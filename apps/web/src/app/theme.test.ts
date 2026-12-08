import { describe, expect, it } from 'vitest'
import { alpha, buildTheme, PALETTE, STATUS_COLOR } from './theme'

describe('buildTheme', () => {
  it('theme sáng dùng đúng màu và bo góc', () => {
    const t = buildTheme('light')
    expect(t.token?.borderRadiusLG).toBe(10)
    expect(t.token?.borderRadius).toBe(8)
    expect(t.token?.fontFamily).toContain('Be Vietnam Pro')
    expect(t.token?.colorBgLayout).toBe('#F3F0E9')
    expect(t.token?.colorBgElevated).toBe('#FBF9F5')
    expect(t.components?.Button?.borderRadius).toBe(999)
  })
  it('theme tối khác thuật toán và nền', () => {
    expect(buildTheme('dark').token?.colorBgLayout).toBe('#131218')
    expect(buildTheme('dark').algorithm).not.toBe(buildTheme('light').algorithm)
    expect(PALETTE.dark.accentText).toBe('#F2A86F')
    expect(PALETTE.light.accentText).toBe('#A6501A')
  })
})

describe('STATUS_COLOR và alpha', () => {
  it('ánh xạ trạng thái sang màu', () => {
    expect(STATUS_COLOR.queued).toBe('amber')
    expect(STATUS_COLOR.published).toBe('mint')
    expect(STATUS_COLOR.draft).toBe('muted')
  })
  it('alpha 14% thành hex 8 chữ số', () => {
    expect(alpha('#86CFB4')).toBe('#86CFB424')
  })
})
