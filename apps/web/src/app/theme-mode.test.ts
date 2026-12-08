import { beforeEach, describe, expect, it } from 'vitest'
import {
  initialMode,
  readStoredMode,
  setMode,
  THEME_STORAGE_KEY,
} from './theme-mode'

describe('initialMode', () => {
  it('chưa lưu thì theo prefers-color-scheme', () => {
    expect(initialMode(null, true)).toBe('dark')
    expect(initialMode(null, false)).toBe('light')
  })
  it('giá trị đã lưu thắng prefers-color-scheme', () => {
    expect(initialMode('light', true)).toBe('light')
    expect(initialMode('dark', false)).toBe('dark')
  })
  it('giá trị rác thì theo prefersDark', () => {
    expect(initialMode('xanh', true)).toBe('dark')
    expect(initialMode('xanh', false)).toBe('light')
  })
})

describe('setMode', () => {
  beforeEach(() => localStorage.clear())

  it('ghi localStorage và thuộc tính trên <html>', () => {
    setMode('light')
    expect(localStorage.getItem('tap.theme')).toBe('light')
    expect(THEME_STORAGE_KEY).toBe('tap.theme')
    expect(readStoredMode()).toBe('light')
    expect(document.documentElement.style.colorScheme).toBe('light')
    expect(document.documentElement.dataset.theme).toBe('light')
  })
})
