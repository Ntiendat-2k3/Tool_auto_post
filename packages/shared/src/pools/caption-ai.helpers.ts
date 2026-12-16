import type { CaptionTextCase } from './caption-ai.schema'

const protectedToken =
  /https?:\/\/\S+|#[\p{L}\p{M}\p{N}_]+|\[(?:r[0-8]?|n|w|d|t)\]|\\[\s\S]/giu

function findSpintaxClose(text: string, open: number): number {
  let depth = 1
  let hasOption = false
  for (let index = open + 1; index < text.length; index++) {
    const char = text[index]
    if (char === '\\') index++
    else if (char === '{') depth++
    else if (char === '|' && depth === 1) hasOption = true
    else if (char === '}' && --depth === 0) return hasOption ? index : -1
  }
  return -1
}

function transformText(
  text: string,
  textCase: Exclude<CaptionTextCase, 'preserve'>,
): string {
  if (textCase === 'AA') return text.toUpperCase()
  const lower = text.toLowerCase()
  if (textCase === 'aa') return lower
  return lower.replace(
    /(^|[^\p{L}\p{M}\p{N}])(\p{L})/gu,
    (_, boundary: string, letter: string) => boundary + letter.toUpperCase(),
  )
}

export function applyCaptionTextCase(
  text: string,
  textCase: CaptionTextCase,
): string {
  if (textCase === 'preserve') return text

  const token = new RegExp(
    `${protectedToken.source}|\\{(?:caption|link)\\}|\\{`,
    protectedToken.flags,
  )
  let result = ''
  let start = 0
  for (let match = token.exec(text); match; match = token.exec(text)) {
    if (match[0] === '{') {
      const close = findSpintaxClose(text, match.index)
      if (close < 0) continue
      token.lastIndex = close + 1
    }
    result += transformText(text.slice(start, match.index), textCase)
    result += text.slice(match.index, token.lastIndex)
    start = token.lastIndex
  }
  return result + transformText(text.slice(start), textCase)
}

export function normalizeForDedup(text: string): string {
  return text.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase()
}

export function hasSpintaxSyntax(text: string): boolean {
  const hasOption: boolean[] = []
  for (let index = 0; index < text.length; index++) {
    const char = text[index]
    if (char === '\\') index++
    else if (char === '{') hasOption.push(false)
    else if (char === '}' && hasOption.pop()) return true
    else if (char === '|' && hasOption.length > 0)
      hasOption[hasOption.length - 1] = true
  }
  return false
}
