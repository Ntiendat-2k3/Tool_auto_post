export type SequentialItemInput = {
  seq: number
  text: string
}

export type SequentialParseResult =
  | { ok: true; items: SequentialItemInput[] }
  | { ok: false; invalidLines: number[]; message: string }

const CSV_HEADER_NAMES = new Set([
  'stt',
  'số thứ tự',
  'so thu tu',
  'thứ tự',
  'thu tu',
  'no',
  'no.',
  'number',
  'id',
  '#',
  'seq',
  'sequence',
  'index',
])

function stripBom(rawText: string): string {
  return rawText.replace(/^\uFEFF/, '')
}

function parsePositiveInt(raw: string): number | null {
  const trimmed = raw.trim()
  if (!/^\d+$/.test(trimmed)) return null
  const value = Number(trimmed)
  return Number.isSafeInteger(value) && value >= 1 ? value : null
}

/**
 * Tách nội dung thô thành các mục theo 1 dòng trắng (kể cả dòng chỉ có khoảng trắng),
 * giữ nguyên xuống dòng đơn bên trong mỗi mục và bỏ các mục rỗng.
 */
export function parsePoolBlocks(rawText: string): string[] {
  const normalized = rawText.replace(/\r\n?/g, '\n')
  return normalized
    .split(/\n(?:[ \t]*\n)+/)
    .map((block) => block.trim())
    .filter((block) => block !== '')
}

type CsvRow = {
  fields: string[]
  startLine: number
  unclosedQuote: boolean
}

function parseCsvRows(text: string): CsvRow[] {
  const normalized = text.replace(/\r\n?/g, '\n')
  if (normalized === '') return []

  const rows: CsvRow[] = []
  let fields: string[] = []
  let field = ''
  let inQuotes = false
  let atFieldStart = true
  let line = 1
  let startLine = 1

  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i] as string

    if (inQuotes) {
      if (ch === '"') {
        if (normalized[i + 1] === '"') {
          field += '"'
          i++
        } else {
          inQuotes = false
        }
      } else {
        if (ch === '\n') {
          line++
        }
        field += ch
      }
      continue
    }

    if (atFieldStart && ch === '"') {
      inQuotes = true
      atFieldStart = false
      continue
    }

    if (ch === ',') {
      fields.push(field)
      field = ''
      atFieldStart = true
      continue
    }

    if (ch === '\n') {
      fields.push(field)
      rows.push({ fields, startLine, unclosedQuote: false })
      fields = []
      field = ''
      atFieldStart = true
      line++
      startLine = line
      continue
    }

    field += ch
    atFieldStart = false
  }

  if (inQuotes || fields.length > 0 || field !== '') {
    fields.push(field)
    rows.push({ fields, startLine, unclosedQuote: inQuotes })
  }

  return rows
}

type SequentialCandidate = {
  line: number
  seq: number | null
  text: string
  unclosedQuote?: boolean
}

function collectSequentialItems(
  candidates: SequentialCandidate[],
  unitLabel: 'block' | 'dòng',
): SequentialParseResult {
  const items: SequentialItemInput[] = []
  const seenSeq = new Set<number>()
  const invalidFormatLines: number[] = []
  const duplicateLines: number[] = []
  const duplicateSeqs: number[] = []

  for (const entry of candidates) {
    if (entry.unclosedQuote || entry.seq === null || entry.text === '') {
      invalidFormatLines.push(entry.line)
      continue
    }
    if (seenSeq.has(entry.seq)) {
      duplicateLines.push(entry.line)
      duplicateSeqs.push(entry.seq)
      continue
    }
    seenSeq.add(entry.seq)
    items.push({ seq: entry.seq, text: entry.text })
  }

  if (invalidFormatLines.length === 0 && duplicateLines.length === 0) {
    return { ok: true, items }
  }

  const invalidLines = [...invalidFormatLines, ...duplicateLines].sort(
    (a, b) => a - b,
  )
  const parts: string[] = []
  if (invalidFormatLines.length > 0) {
    parts.push(
      `Thiếu STT nguyên dương (>= 1) hoặc nội dung rỗng ở ${unitLabel}: ${invalidFormatLines.join(', ')}`,
    )
  }
  if (duplicateLines.length > 0) {
    const uniqueSeqs = [...new Set(duplicateSeqs)].join(', ')
    parts.push(
      `Trùng STT (${uniqueSeqs}) ở ${unitLabel}: ${duplicateLines.join(', ')}`,
    )
  }

  return {
    ok: false,
    invalidLines,
    message: parts.join('. '),
  }
}

/**
 * Parse danh sách mục đánh STT từ nội dung `.txt` (dạng `N. Nội dung` cách nhau bằng 1 dòng trắng)
 * hoặc `.csv` (`STT,NoiDung`, bóc BOM UTF-8, hỗ trợ quoted fields RFC-4180).
 */
export function parseSequentialImport(
  rawText: string,
  format: 'txt' | 'csv',
): SequentialParseResult {
  const cleanText = stripBom(rawText)

  if (format === 'txt') {
    const blocks = parsePoolBlocks(cleanText)
    const candidates: SequentialCandidate[] = blocks.map((block, index) => {
      const match = block.match(/^(\d+)\.\s*([\s\S]*)$/)
      if (!match) {
        return { line: index + 1, seq: null, text: '' }
      }
      return {
        line: index + 1,
        seq: parsePositiveInt(match[1] ?? ''),
        text: (match[2] ?? '').trim(),
      }
    })
    return collectSequentialItems(candidates, 'block')
  }

  const rows = parseCsvRows(cleanText)
  const candidates: SequentialCandidate[] = []
  let startIndex = 0

  const firstRow = rows[0]
  if (firstRow && !firstRow.unclosedQuote) {
    const col0 = (firstRow.fields[0] ?? '').trim()
    if (!/^\d+$/.test(col0) && CSV_HEADER_NAMES.has(col0.toLowerCase())) {
      startIndex = 1
    }
  }

  for (let i = startIndex; i < rows.length; i++) {
    const row = rows[i]
    if (!row) continue
    const isBlankLine =
      !row.unclosedQuote &&
      row.fields.length === 1 &&
      (row.fields[0] ?? '').trim() === ''
    if (isBlankLine) continue

    candidates.push({
      line: row.startLine,
      seq: row.unclosedQuote ? null : parsePositiveInt(row.fields[0] ?? ''),
      text: (row.fields[1] ?? '').trim(),
      unclosedQuote: row.unclosedQuote,
    })
  }

  return collectSequentialItems(candidates, 'dòng')
}

/** Trích số thứ tự nguyên dương ở đầu tên tệp (bỏ phần đường dẫn thư mục). */
export function extractSeqFromFilename(filename: string): number | null {
  const base = filename.split(/[/\\]/).pop() ?? ''
  const match = base.match(/^0*([1-9]\d*)(?:[^0-9]|$)/)
  if (!match?.[1]) return null
  const seq = Number(match[1])
  return Number.isSafeInteger(seq) ? seq : null
}
