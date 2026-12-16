import { stripHashtags } from '../spintax/render-spintax'
import type { LinkFormatRule } from './pool.schema'

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function normalizeDomain(domain: string): string {
  return domain
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/+$/, '')
}

function parseHttpUrl(raw: string): URL | null {
  const trimmed = raw.trim()
  if (!trimmed || /\s/.test(trimmed)) return null
  try {
    const parsed = new URL(trimmed)
    if (
      (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') ||
      parsed.hostname.length === 0
    ) {
      return null
    }
    return parsed
  } catch {
    return null
  }
}

/** Kiểm tra một dòng có phải URL `http://` hoặc `https://` hợp lệ hay không. */
export function isValidHttpUrl(line: string): boolean {
  return parseHttpUrl(line) !== null
}

/**
 * Tách domain (bỏ `www.`) và đoạn tiền tố cố định trước slug cuối từ một URL mẫu
 * để gợi ý quy tắc phục hồi link trong tên tệp.
 */
export function suggestLinkRuleFromUrl(url: string): LinkFormatRule | null {
  const parsed = parseHttpUrl(url)
  if (!parsed) return null

  const domain = parsed.hostname.toLowerCase().replace(/^www\./, '')
  if (!domain) return null

  const segments = parsed.pathname.split('/').filter(Boolean)
  if (parsed.search) {
    const queryMatch = parsed.search.match(/^\?([^=&]+=)/)
    if (queryMatch?.[1]) {
      const queryPrefix = `?${queryMatch[1]}`
      const prefix =
        segments.length > 0
          ? `${segments.join('/')}${queryPrefix}`
          : queryPrefix
      return { domain, prefix, includeSubdomains: true }
    }
  }

  const prefix = segments.length > 1 ? segments.slice(0, -1).join('/') : ''
  return { domain, prefix, includeSubdomains: true }
}

const SCHEME_START_RE = /(?<=^|[\s([])https?/gi
const TRAILING_PUNCT_RE = /([.,;:!?)\]]+)$/

type CompiledRule = {
  domain: string
  includeSubdomains: boolean
  hasPrefix: boolean
  cleanPrefixLength: number
  restoredPrefix: string
  ruleIndex: number
  stickyRegex: RegExp
}

type CandidateMatch = {
  rule: CompiledRule
  matchEnd: number
  scheme: string
  sub: string | undefined
  matchedPrefix: string | undefined
  rawSlug: string
}

function compileRule(
  rule: LinkFormatRule,
  ruleIndex: number,
): CompiledRule | null {
  const domain = normalizeDomain(rule.domain)
  if (!domain) return null

  const rawPrefix = rule.prefix.trim()
  const queryIndex = rawPrefix.indexOf('?')
  let prefixPattern = ''
  let restoredPrefix = '/'
  let cleanPrefixLength = 0

  if (queryIndex !== -1) {
    const pathPart = rawPrefix.slice(0, queryIndex).replace(/^\/+|\/+$/g, '')
    const queryPart = rawPrefix.slice(queryIndex)
    const pathPattern = pathPart
      ? `${pathPart.split('/').map(escapeRegex).join('\\/?')}\\/?`
      : ''
    prefixPattern = `${pathPattern}\\??${escapeRegex(queryPart.slice(1))}`
    restoredPrefix = `${pathPart ? `/${pathPart}` : ''}${queryPart}`
    cleanPrefixLength = `${pathPart}${queryPart}`.length
  } else {
    const pathPart = rawPrefix.replace(/^\/+|\/+$/g, '')
    if (pathPart !== '') {
      prefixPattern = pathPart.split('/').map(escapeRegex).join('\\/?')
      restoredPrefix = `/${pathPart}/`
      cleanPrefixLength = pathPart.length
    }
  }

  const subGroup = rule.includeSubdomains
    ? '(?:([a-z0-9-]+(?:\\.[a-z0-9-]+)*)\\.)?'
    : ''
  const prefixGroup = prefixPattern ? `(?:(${prefixPattern}))?` : ''
  // Chặn `.label` ngay sau domain (như shopee.vn.evil.com) nhưng vẫn cho dấu chấm cuối câu (`phim.sbs.`).
  const stickyRegex = new RegExp(
    `(https?)${subGroup}${escapeRegex(domain)}(?!\\.[a-z0-9-])${prefixGroup}([^\\s]*)`,
    'yi',
  )

  return {
    domain,
    includeSubdomains: rule.includeSubdomains,
    hasPrefix: prefixPattern !== '',
    cleanPrefixLength,
    restoredPrefix,
    ruleIndex,
    stickyRegex,
  }
}

function extractCandidate(
  rule: CompiledRule,
  match: RegExpExecArray,
  matchEnd: number,
): CandidateMatch {
  let idx = 1
  const scheme = (match[idx++] as string).toLowerCase()
  const sub = rule.includeSubdomains
    ? (match[idx++] as string | undefined)
    : undefined
  const matchedPrefix = rule.hasPrefix
    ? (match[idx++] as string | undefined)
    : undefined
  const rawSlug = match[idx++] as string

  return {
    rule,
    matchEnd,
    scheme,
    sub,
    matchedPrefix,
    rawSlug,
  }
}

function compareCandidates(a: CandidateMatch, b: CandidateMatch): number {
  const domainDiff = b.rule.domain.length - a.rule.domain.length
  if (domainDiff !== 0) return domainDiff

  const aHasPrefix = a.matchedPrefix !== undefined
  const bHasPrefix = b.matchedPrefix !== undefined
  if (aHasPrefix !== bHasPrefix) return aHasPrefix ? -1 : 1

  const matchedPrefixDiff =
    (b.matchedPrefix?.length ?? 0) - (a.matchedPrefix?.length ?? 0)
  if (matchedPrefixDiff !== 0) return matchedPrefixDiff

  const rulePrefixDiff = b.rule.cleanPrefixLength - a.rule.cleanPrefixLength
  if (rulePrefixDiff !== 0) return rulePrefixDiff

  const subDiff =
    Number(a.rule.includeSubdomains) - Number(b.rule.includeSubdomains)
  if (subDiff !== 0) return subDiff

  return a.rule.ruleIndex - b.rule.ruleIndex
}

function formatRestoredLink(candidate: CandidateMatch): string {
  const { rule, scheme, sub, matchedPrefix, rawSlug } = candidate
  const punctMatch = rawSlug.match(TRAILING_PUNCT_RE)
  const trailingPunct = punctMatch?.[1] ?? ''
  const slugWithoutPunct = trailingPunct
    ? rawSlug.slice(0, -trailingPunct.length)
    : rawSlug

  const host = sub ? `${sub.toLowerCase()}.${rule.domain}` : rule.domain
  const cleanSlug = slugWithoutPunct.replace(/^\/+/, '')
  const basePrefix = matchedPrefix ? rule.restoredPrefix : '/'
  const prefixOut = cleanSlug ? basePrefix : basePrefix.replace(/\/+$/, '')

  return `${scheme}://${host}${prefixOut}${cleanSlug}${trailingPunct}`
}

/**
 * Dựng lại URL `http(s)://...` từ chuỗi bị lược bỏ `:`, `/`, `?` (như tên tệp trên Windows)
 * theo danh sách quy tắc domain; giữ nguyên URL đã hợp lệ sẵn.
 */
export function restoreLinksInText(
  text: string,
  rules: LinkFormatRule[],
): string {
  if (rules.length === 0 || !text) return text

  const compiled = rules
    .map((rule, index) => compileRule(rule, index))
    .filter((entry): entry is CompiledRule => entry !== null)
  if (compiled.length === 0) return text

  const schemeSearch = new RegExp(SCHEME_START_RE.source, 'gi')
  const parts: string[] = []
  let cursor = 0

  for (
    let schemeMatch = schemeSearch.exec(text);
    schemeMatch !== null;
    schemeMatch = schemeSearch.exec(text)
  ) {
    const pos = schemeMatch.index
    if (pos < cursor) continue

    let best: CandidateMatch | null = null
    for (const rule of compiled) {
      rule.stickyRegex.lastIndex = pos
      const match = rule.stickyRegex.exec(text)
      if (!match) continue

      const candidate = extractCandidate(
        rule,
        match,
        rule.stickyRegex.lastIndex,
      )
      if (!best || compareCandidates(candidate, best) < 0) {
        best = candidate
      }
    }

    if (!best) continue

    parts.push(text.slice(cursor, pos), formatRestoredLink(best))
    cursor = best.matchEnd
    schemeSearch.lastIndex = cursor
  }

  if (cursor === 0) return text
  parts.push(text.slice(cursor))
  return parts.join('')
}

const TRAILING_HASHTAGS_RE = /((?:^|\s+)(?:#[^\s#]+\s*)+)$/

/**
 * Ghép `link` vào `caption`: thay tất cả `{link}` tại chỗ nếu có, ngược lại chèn
 * `link` ngay trước khối `#hashtag` cuối bài (hoặc cuối caption nếu không có hashtag).
 */
export function composeCaptionWithLink(
  caption: string,
  link: string | null,
  inline: boolean,
): string {
  if (!link) return caption
  if (caption.includes('{link}')) return caption.replaceAll('{link}', link)

  const match = caption.match(TRAILING_HASHTAGS_RE)
  const rawBody =
    match && match.index !== undefined ? caption.slice(0, match.index) : caption
  const body = rawBody.trimEnd()
  const hashtags = match?.[1]?.trim() ?? ''

  const head = body ? `${body}${inline ? ' ' : '\n'}${link}` : link
  return hashtags ? `${head}\n${hashtags}` : head
}

/**
 * Chuẩn hoá tên tệp (hỗ trợ cả đường dẫn Unix `/` và Windows `\`, browser-safe)
 * thành caption: bỏ thư mục, bỏ phần mở rộng cuối, đổi `_` và `-` ngoài URL thành khoảng trắng.
 */
export function captionFromFilename(
  rawName: string,
  rules: LinkFormatRule[] = [],
): string {
  const file = rawName.split(/[/\\]/).pop() ?? ''
  const dotIndex = file.lastIndexOf('.')
  const base =
    file === '.' || file === '..'
      ? file
      : dotIndex > 0
        ? file.slice(0, dotIndex)
        : file
  const spacedUnderscores = base.replace(/_+/g, ' ')
  const restored =
    rules.length > 0
      ? restoreLinksInText(spacedUnderscores, rules)
      : spacedUnderscores
  return restored
    .split(/(https?:\/\/\S+)/gi)
    .map((part, i) => (i % 2 === 1 ? part : part.replace(/-+/g, ' ')))
    .join('')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Lấy nội dung bình luận từ tên tệp (khôi phục link nếu có, rồi cắt bỏ `#hashtag`). */
export function commentTextFromFilename(
  rawName: string,
  rules: LinkFormatRule[] = [],
): string {
  return stripHashtags(captionFromFilename(rawName, rules))
}

/** Chuẩn hoá tên tệp ảnh comment thành nhãn chữ (bỏ thư mục, đuôi mở rộng, chuẩn hoá `_`/`-`). */
export function imageLabelFromFilename(rawName: string): string {
  return captionFromFilename(rawName, [])
}
