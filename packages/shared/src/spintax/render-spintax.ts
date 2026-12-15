import { ALL_EMOJIS, EMOJI_SETS, type EmojiSetKey } from './emoji-sets'

export { ALL_EMOJIS, EMOJI_SETS, type EmojiSetKey }

export type SpintaxContext = {
  now?: Date
  caption?: string
  link?: string
}

const LETTERS = 'abcdefghijklmnopqrstuvwxyz'

const DATE_FORMATTER = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Ho_Chi_Minh',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
})

const TIME_FORMATTER = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Ho_Chi_Minh',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
})

function pickIndex(length: number, rng: () => number): number {
  return Math.max(0, Math.min(Math.floor(rng() * length), length - 1))
}

function pickOne<T>(items: readonly T[], rng: () => number): T {
  return items[pickIndex(items.length, rng)] as T
}

/** Xoá token `#hashtag` đứng độc lập trên từng dòng và chuẩn hoá khoảng trắng, giữ nguyên ngắt đoạn. */
export function stripHashtags(text: string): string {
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  const cleaned: string[] = []
  for (const line of lines) {
    if (line.trim() === '') {
      cleaned.push('')
      continue
    }
    const stripped = line
      .replace(/(^|[ \t]+)#[\p{L}\p{N}_]+/gu, '')
      .replace(/[ \t]+/g, ' ')
      .trim()
    if (stripped !== '') {
      cleaned.push(stripped)
    }
  }
  return cleaned
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function resolveBracketToken(
  token: string,
  rng: () => number,
  now: Date,
): string | null {
  if (token === 'r') return pickOne(ALL_EMOJIS, rng)
  if (Object.hasOwn(EMOJI_SETS, token)) {
    return pickOne(EMOJI_SETS[token as EmojiSetKey], rng)
  }
  if (token === 'n') return String(pickIndex(10, rng))
  if (token === 'w') return LETTERS[pickIndex(LETTERS.length, rng)] as string
  if (token === 'd') return DATE_FORMATTER.format(now)
  if (token === 't') return TIME_FORMATTER.format(now)
  return null
}

/** Tìm vị trí `}` cân bằng với `{` tại `open`; -1 nếu không có. Bỏ qua ký tự escape. */
function findClose(text: string, open: number): number {
  let depth = 0
  for (let i = open; i < text.length; i++) {
    const ch = text[i]
    if (ch === '\\') i++
    else if (ch === '{') depth++
    else if (ch === '}' && --depth === 0) return i
  }
  return -1
}

/** Tách theo `|` ở cấp ngoài cùng, giữ nguyên escape để bước đệ quy xử lý. */
function splitOptions(inner: string): string[] {
  const options: string[] = []
  let depth = 0
  let start = 0
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i]
    if (ch === '\\') i++
    else if (ch === '{') depth++
    else if (ch === '}') depth--
    else if (ch === '|' && depth === 0) {
      options.push(inner.slice(start, i))
      start = i + 1
    }
  }
  options.push(inner.slice(start))
  return options
}

/**
 * Render spintax `{a|b}` (hỗ trợ lồng nhau, escape bằng `\`),
 * thay token động `[r]`, `[r0..r8]`, `[n]`, `[w]`, `[d]`, `[t]` và placeholder `{caption}`, `{link}`.
 */
export function renderSpintax(
  text: string,
  rng: () => number = Math.random,
  context: SpintaxContext = {},
): string {
  const now = context.now ?? new Date()
  const resolvedContext: SpintaxContext =
    context.now === undefined ? { ...context, now } : context

  let out = ''
  for (let i = 0; i < text.length; i++) {
    const ch = text[i] as string
    if (ch === '\\' && i + 1 < text.length) {
      out += text[++i]
    } else if (ch === '{') {
      const close = findClose(text, i)
      if (close === -1) {
        out += ch
        continue
      }
      const inner = text.slice(i + 1, close)
      if (inner === 'caption') {
        out +=
          resolvedContext.caption !== undefined
            ? stripHashtags(resolvedContext.caption)
            : '{caption}'
        i = close
        continue
      }
      if (inner === 'link') {
        out +=
          resolvedContext.link !== undefined ? resolvedContext.link : '{link}'
        i = close
        continue
      }
      const options = splitOptions(inner)
      const picked = options[pickIndex(options.length, rng)] as string
      out += renderSpintax(picked, rng, resolvedContext)
      i = close
    } else if (ch === '[') {
      const close = text.indexOf(']', i + 1)
      if (close !== -1) {
        const resolved = resolveBracketToken(text.slice(i + 1, close), rng, now)
        if (resolved !== null) {
          out += resolved
          i = close
          continue
        }
      }
      out += ch
    } else {
      out += ch
    }
  }
  return out
}
