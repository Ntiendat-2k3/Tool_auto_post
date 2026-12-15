import { describe, expect, it } from 'vitest'
import { ALL_EMOJIS, EMOJI_SETS } from './emoji-sets'
import { renderSpintax, stripHashtags } from './render-spintax'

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

  it('thay [r], [r0..r8], [n], [w], [d], [t] theo rng và Asia/Ho_Chi_Minh', () => {
    const fixed = new Date('2026-08-27T02:05:03.000Z') // 09:05:03 +07:00
    const out = renderSpintax('[n][w] [d] [t] [r1] [r]', () => 0, {
      now: fixed,
    })
    expect(out).toMatch(/^0a 27\/08\/2026 09:05:03 .+ .+$/)
    expect(EMOJI_SETS.r1).toContain(out.split(' ')[3])
  })

  it('thay {caption} (bỏ hashtag) và {link}, giữ nguyên \\[r] và [HD]', () => {
    const out = renderSpintax('\\[r] [HD] {caption} -> {link}', () => 0, {
      caption: 'Phim hay #phimhay #review',
      link: 'https://s.shopee.vn/abc',
    })
    expect(out).toBe('[r] [HD] Phim hay -> https://s.shopee.vn/abc')
  })

  it('hỗ trợ đủ r0..r8, rng cận 1, múi giờ qua ngày mới, nửa đêm, và {caption}/{link} rỗng hoặc thiếu context', () => {
    const keys = ['r0', 'r1', 'r2', 'r3', 'r4', 'r5', 'r6', 'r7', 'r8'] as const
    for (const key of keys) {
      expect(EMOJI_SETS[key].length).toBeGreaterThanOrEqual(10)
      for (const emoji of EMOJI_SETS[key]) {
        expect(emoji).not.toMatch(/\s/)
        expect(ALL_EMOJIS).toContain(emoji)
      }
      const rendered = renderSpintax(`[${key}]`, () => 0.999)
      expect(EMOJI_SETS[key]).toContain(rendered)
    }

    const crossDay = new Date('2026-08-27T18:30:05.000Z') // 01:30:05 28/08/2026 +07:00
    expect(
      renderSpintax('[n][w] [d] [t]', () => 0.999, { now: crossDay }),
    ).toBe('9z 28/08/2026 01:30:05')

    const midnight = new Date('2026-08-27T17:00:00.000Z') // 00:00:00 28/08/2026 +07:00
    expect(renderSpintax('[d] [t]', () => 0, { now: midnight })).toBe(
      '28/08/2026 00:00:00',
    )

    expect(renderSpintax('{foo} {caption} {link}', () => 0)).toBe(
      'foo {caption} {link}',
    )
    expect(
      renderSpintax('"{caption}" "{link}"', () => 0, { caption: '', link: '' }),
    ).toBe('"" ""')
    expect(
      renderSpintax('{a {caption}|b}', () => 0, {
        caption: 'Tin mới [r] #hot',
      }),
    ).toBe('a Tin mới [r]')
  })
})

describe('stripHashtags', () => {
  it('xoá hashtag và giữ xuống dòng giữa các đoạn', () => {
    expect(stripHashtags('Phim hay #phimhay #review')).toBe('Phim hay')
    expect(stripHashtags('Phim #hay lắm')).toBe('Phim lắm')
    expect(stripHashtags('Dòng 1 #a\n\nDòng 2 #b\n#c')).toBe('Dòng 1\n\nDòng 2')
    expect(stripHashtags('#only #tags')).toBe('')
    expect(stripHashtags('Code C# và https://x.vn#top')).toBe(
      'Code C# và https://x.vn#top',
    )
  })
})
