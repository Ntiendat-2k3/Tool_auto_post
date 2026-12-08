import type { TargetDto } from '@tap/shared'

const BOM = '\uFEFF'
const HEADER = [
  'Giờ hẹn',
  'Trang',
  'Loại',
  'Trạng thái',
  'Nội dung',
  'Link bài',
  'Lỗi',
  'Đăng lúc',
]
const VN_OFFSET_MS = 7 * 3_600_000

/** ISO UTC -> `dd/MM/yyyy HH:mm` theo giờ Việt Nam (Asia/Ho_Chi_Minh, UTC+7 cố định). */
export function formatVn(iso: string | null): string {
  if (!iso) return ''
  const d = new Date(new Date(iso).getTime() + VN_OFFSET_MS)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`
}

function cell(v: string): string {
  return /[",\r\n]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v
}

export function toCsv(rows: TargetDto[]): string {
  const lines = [
    HEADER,
    ...rows.map((r) => [
      formatVn(r.scheduledAt),
      r.pageName,
      r.kind,
      r.status,
      r.renderedContent,
      r.permalink ?? '',
      r.errorMessage ?? '',
      formatVn(r.publishedAt),
    ]),
  ]
  return `${BOM + lines.map((l) => l.map(cell).join(',')).join('\r\n')}\r\n`
}

/** Tên file `hang-doi-yyyyMMdd.csv` theo ngày giờ Việt Nam. */
export function csvFilename(now: Date): string {
  const d = new Date(now.getTime() + VN_OFFSET_MS)
  const p = (n: number) => String(n).padStart(2, '0')
  return `hang-doi-${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}.csv`
}
