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

type CompiledRule = {
  domain: string
  includeSubdomains: boolean
  hasPrefix: boolean
  restoredPrefix: string
  regex: RegExp
}

function compileRule(rule: LinkFormatRule): CompiledRule | null {
  const domain = normalizeDomain(rule.domain)
  if (!domain) return null

  const rawPrefix = rule.prefix.trim()
  const queryIndex = rawPrefix.indexOf('?')
  let prefixPattern = ''
  let restoredPrefix = '/'

  if (queryIndex !== -1) {
    const pathPart = rawPrefix.slice(0, queryIndex).replace(/^\/+|\/+$/g, '')
    const queryPart = rawPrefix.slice(queryIndex)
    const pathPattern = pathPart
      ? `${pathPart.split('/').map(escapeRegex).join('\\/?')}\\/?`
      : ''
    prefixPattern = `${pathPattern}\\??${escapeRegex(queryPart.slice(1))}`
    restoredPrefix = `${pathPart ? `/${pathPart}` : ''}${queryPart}`
  } else {
    const pathPart = rawPrefix.replace(/^\/+|\/+$/g, '')
    if (pathPart !== '') {
      prefixPattern = pathPart.split('/').map(escapeRegex).join('\\/?')
      restoredPrefix = `/${pathPart}/`
    }
  }

  const subGroup = rule.includeSubdomains
    ? '(?:([a-z0-9-]+(?:\\.[a-z0-9-]+)*)\\.)?'
    : ''
  const prefixGroup = prefixPattern ? `(?:(${prefixPattern}))?` : ''
  const regex = new RegExp(
    `(?<![a-z0-9/])(https?)${subGroup}${escapeRegex(domain)}${prefixGroup}([^\\s]+)`,
    'gi',
  )

  return {
    domain,
    includeSubdomains: rule.includeSubdomains,
    hasPrefix: prefixPattern !== '',
    restoredPrefix,
    regex,
  }
}

/**
 * Dựng lại URL `http(s)://...` từ chuỗi bị lược bỏ `:`, `/`, `?` (như tên tệp trên Windows)
 * theo danh sách quy tắc domain; giữ nguyên URL đã hợp lệ sẵn.
 */
export function restoreLinksInText(
  text: string,
  rules: LinkFormatRule[],
): string {
  if (rules.length === 0) return text

  const compiled = [...rules]
    .sort((a, b) => {
      const domainDiff =
        normalizeDomain(b.domain).length - normalizeDomain(a.domain).length
      if (domainDiff !== 0) return domainDiff
      const subDiff = Number(a.includeSubdomains) - Number(b.includeSubdomains)
      if (subDiff !== 0) return subDiff
      return b.prefix.trim().length - a.prefix.trim().length
    })
    .map(compileRule)
    .filter((entry): entry is CompiledRule => entry !== null)

  let result = text
  for (const rule of compiled) {
    result = result.replace(rule.regex, (...args) => {
      let idx = 1
      const scheme = (args[idx++] as string).toLowerCase()
      const sub = rule.includeSubdomains
        ? (args[idx++] as string | undefined)
        : undefined
      const matchedPrefix = rule.hasPrefix
        ? (args[idx++] as string | undefined)
        : undefined
      const rawSlug = args[idx++] as string

      const host = sub ? `${sub.toLowerCase()}.${rule.domain}` : rule.domain
      const cleanSlug = rawSlug.replace(/^\/+/, '')
      const prefixOut = matchedPrefix ? rule.restoredPrefix : '/'
      return `${scheme}://${host}${prefixOut}${cleanSlug}`
    })
  }
  return result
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
