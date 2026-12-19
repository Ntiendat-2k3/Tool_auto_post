import { describe, expect, it } from 'vitest'
import {
  applyBulkBioBody,
  applyCaptionTextCase,
  applySinglePageBioBody,
  generateCaptionsBody,
  hasSpintaxSyntax,
  importPoolItemsBody,
  normalizeForDedup,
  undoBioBatchBody,
} from '../index'

const id = 'f083ab24-2567-40cb-9f1a-a6bf0a416b19'

describe('caption AI helpers', () => {
  const tokens =
    '{a|b} {caption} {link} [r] [r8] [n] [w] [d] [t] #Hashtag https://Shopee.vn/Abc'

  it('changes only ordinary text', () => {
    const text = `ĐiỆn THoẠi ${tokens}`
    expect(applyCaptionTextCase(text, 'preserve')).toBe(text)
    expect(applyCaptionTextCase(text, 'AA')).toBe(`ĐIỆN THOẠI ${tokens}`)
    expect(applyCaptionTextCase(text, 'Aa')).toBe(`Điện Thoại ${tokens}`)
    expect(applyCaptionTextCase(text, 'aa')).toBe(`điện thoại ${tokens}`)
  })

  it('changes ordinary text inside literal braces', () => {
    expect(applyCaptionTextCase('mua {hôm nay} {a|b} {link}', 'AA')).toBe(
      'MUA {HÔM NAY} {a|b} {link}',
    )
  })

  it('detects real options and ignores escaped syntax', () => {
    expect(hasSpintaxSyntax('{a|{b|c}}')).toBe(true)
    expect(hasSpintaxSyntax(String.raw`\{escape\} \{a|b\} {a\|b}`)).toBe(false)
    expect(hasSpintaxSyntax(String.raw`\\{a|b}`)).toBe(true)
  })

  it('normalizes Unicode, whitespace and case for comparison', () => {
    expect(normalizeForDedup('  ĐIỆN\n  THOẠI  '.normalize('NFD'))).toBe(
      'điện thoại',
    )
  })
})

describe('wave 3 request schemas', () => {
  it('validates bio text, mode, scope and batch id', () => {
    expect(
      applySinglePageBioBody.safeParse({
        mode: 'single',
        about: 'x'.repeat(255),
      }).success,
    ).toBe(true)
    expect(
      applySinglePageBioBody.safeParse({
        mode: 'single',
        about: 'x'.repeat(256),
      }).success,
    ).toBe(false)
    expect(applySinglePageBioBody.safeParse({ mode: 'pool' }).success).toBe(
      false,
    )
    expect(
      applyBulkBioBody.safeParse({
        scope: 'pages',
        pageIds: [],
        mode: 'pool',
        poolId: id,
      }).success,
    ).toBe(false)
    expect(
      applyBulkBioBody.safeParse({
        scope: 'group',
        groupId: id,
        mode: 'pool',
        poolId: id,
      }).success,
    ).toBe(false)
    expect(undoBioBatchBody.safeParse({ batchId: 'bad' }).success).toBe(false)
  })

  it('sets defaults and checks caption generation bounds', () => {
    expect(generateCaptionsBody.parse({ prompt: ' prompt ' })).toEqual({
      prompt: 'prompt',
      textCase: 'preserve',
      count: 20,
      generateHashtags: false,
      allowSpintax: false,
    })
    expect(generateCaptionsBody.safeParse({ prompt: ' ' }).success).toBe(false)
    expect(
      generateCaptionsBody.safeParse({ prompt: 'prompt', count: 101 }).success,
    ).toBe(false)
    expect(
      generateCaptionsBody.safeParse({ prompt: 'prompt', maxLength: 19 })
        .success,
    ).toBe(false)
  })

  it('accepts either import format and preserves structured multiline text', () => {
    const structured = { items: [{ seq: 1, text: 'one\ntwo' }], mode: 'append' }
    expect(importPoolItemsBody.parse(structured)).toEqual(structured)
    expect(
      importPoolItemsBody.parse({
        rawText: '1|one',
        format: 'txt',
        mode: 'append',
      }),
    ).toEqual({
      rawText: '1|one',
      format: 'txt',
      mode: 'append',
    })
    expect(
      importPoolItemsBody.safeParse({
        items: [{ seq: 0, text: 'one' }],
        mode: 'append',
      }).success,
    ).toBe(false)
  })
})
