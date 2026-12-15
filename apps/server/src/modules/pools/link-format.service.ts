import {
  type LinkFormatRule,
  linkFormatRuleSchema,
  restoreLinksInText,
  suggestLinkRuleFromUrl,
} from '@tap/shared'
import { z } from 'zod'
import type { SettingsRepository } from '../settings/settings.repository'

export const LINK_FORMAT_RULES_KEY = 'linkFormatRules'

const rulesArraySchema = z.array(linkFormatRuleSchema)

function normalizeDomain(domain: string): string {
  return domain
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '')
}

function normalizeRules(rules: LinkFormatRule[]): LinkFormatRule[] {
  const out: LinkFormatRule[] = []
  for (const rule of rules) {
    const domain = normalizeDomain(rule.domain)
    if (!domain) continue
    out.push({
      domain,
      prefix: rule.prefix.trim(),
      includeSubdomains: Boolean(rule.includeSubdomains),
    })
  }
  return out
}

/** Đọc/ghi quy tắc định dạng link theo domain trong bảng `settings`. */
export function createLinkFormatService(deps: { repo: SettingsRepository }) {
  async function getRules(): Promise<LinkFormatRule[]> {
    const kv = await deps.repo.getAll()
    const raw = kv[LINK_FORMAT_RULES_KEY]
    if (!raw) return []
    try {
      const parsed = rulesArraySchema.safeParse(JSON.parse(raw))
      if (!parsed.success) return []
      return normalizeRules(parsed.data)
    } catch {
      return []
    }
  }

  async function saveRules(rules: LinkFormatRule[]): Promise<LinkFormatRule[]> {
    const normalized = normalizeRules(rules)
    await deps.repo.setMany({
      [LINK_FORMAT_RULES_KEY]: JSON.stringify(normalized),
    })
    return normalized
  }

  async function test(
    text: string,
    overrideRules?: LinkFormatRule[],
  ): Promise<{ suggested: LinkFormatRule | null; restored: string }> {
    const rules =
      overrideRules !== undefined
        ? normalizeRules(overrideRules)
        : await getRules()
    return {
      suggested: suggestLinkRuleFromUrl(text),
      restored: restoreLinksInText(text, rules),
    }
  }

  return { getRules, saveRules, test }
}

export type LinkFormatService = ReturnType<typeof createLinkFormatService>
