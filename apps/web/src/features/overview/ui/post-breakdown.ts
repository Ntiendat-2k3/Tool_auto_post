/** Phần trăm làm tròn 1 chữ số (như app Facebook). */
const pct1 = (v: number) => Math.round(v * 10) / 10

export type Share = { key: string; label: string; pct: number }

/** Phần trăm của hai phần trong tổng của chúng; thiếu số hoặc tổng 0 ⇒ null. */
export function share(
  a: number | null,
  b: number | null,
): [number, number] | null {
  if (a == null || b == null || a + b <= 0) return null
  return [pct1((a / (a + b)) * 100), pct1((b / (a + b)) * 100)]
}

/** `n` mục lớn nhất theo tỉ trọng, phần còn lại gộp "Khác". */
export function topShares(
  map: Record<string, number>,
  label: (key: string) => string,
  n = 3,
): Share[] {
  const total = Object.values(map).reduce((s, v) => s + v, 0)
  if (total <= 0) return []
  const sorted = Object.entries(map).sort((x, y) => y[1] - x[1])
  const out: Share[] = sorted
    .slice(0, n)
    .map(([k, v]) => ({
      key: k,
      label: label(k),
      pct: pct1((v / total) * 100),
    }))
  const rest = sorted.slice(n).reduce((s, [, v]) => s + v, 0)
  if (rest > 0)
    out.push({ key: 'other', label: 'Khác', pct: pct1((rest / total) * 100) })
  return out
}

const GENDER: Record<string, string> = {
  M: 'Nam',
  F: 'Nữ',
  U: 'Không xác định',
}

/**
 * Tách khoá Facebook dạng "M.25-34" thành tỉ trọng giới tính và nhóm tuổi.
 * Có khoá không đúng dạng thì không đoán: `genders` null, nhóm tuổi hiện khoá gốc.
 */
export function ageGender(
  map: Record<string, number>,
): { genders: Share[] | null; ages: Share[] } | null {
  const entries = Object.entries(map)
  if (entries.length === 0) return null
  const parsed = entries.map(([k, v]) => {
    const m = /^([MFU])\.(.+)$/.exec(k)
    return m ? { g: m[1] as string, age: m[2] as string, v } : null
  })
  if (parsed.some((x) => x === null)) {
    return { genders: null, ages: topShares(map, (k) => k) }
  }
  const byGender: Record<string, number> = {}
  const byAge: Record<string, number> = {}
  for (const x of parsed as { g: string; age: string; v: number }[]) {
    byGender[x.g] = (byGender[x.g] ?? 0) + x.v
    byAge[x.age] = (byAge[x.age] ?? 0) + x.v
  }
  return {
    genders: topShares(byGender, (k) => GENDER[k] ?? k, 3),
    ages: topShares(byAge, (k) => k),
  }
}

let names: Intl.DisplayNames | null = null
/** "VN" → "Việt Nam (VN)"; mã không phải 2 chữ cái giữ nguyên. */
export function countryLabel(code: string): string {
  if (!/^[A-Z]{2}$/.test(code)) return code
  try {
    names ??= new Intl.DisplayNames(['vi'], { type: 'region' })
    const n = names.of(code)
    return n && n !== code ? `${n} (${code})` : code
  } catch {
    return code
  }
}
