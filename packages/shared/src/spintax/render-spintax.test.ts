import { describe, expect, it } from 'vitest'
import { renderSpintax } from './render-spintax'

describe('renderSpintax', () => {
  it('chọn phương án đầu với rng = 0', () => {
    expect(renderSpintax('{Chào|Hello} {bạn|cả nhà}', () => 0)).toBe('Chào bạn')
  })
  it('hỗ trợ lồng nhau', () => {
    expect(renderSpintax('{a {x|y}|b}', () => 0)).toBe('a x')
    expect(renderSpintax('{a {x|y}|b}', () => 0.99)).toBe('b')
  })
  it('giữ ký tự đã escape', () => {
    expect(renderSpintax(String.raw`\{giữ\} \| nguyên`)).toBe('{giữ} | nguyên')
  })
  it('lệch ngoặc trả nguyên chuỗi', () => {
    expect(renderSpintax('{a|b')).toBe('{a|b')
    expect(renderSpintax('a}')).toBe('a}')
  })
  it('chuỗi rỗng', () => {
    expect(renderSpintax('')).toBe('')
  })
})
