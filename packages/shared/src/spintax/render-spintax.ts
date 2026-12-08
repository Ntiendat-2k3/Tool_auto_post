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

/** Render spintax `{a|b}` (hỗ trợ lồng nhau, escape bằng `\`). Ngoặc lệch thì coi là chữ thường. */
export function renderSpintax(
  text: string,
  rng: () => number = Math.random,
): string {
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
      const options = splitOptions(text.slice(i + 1, close))
      const picked = options[
        Math.min(Math.floor(rng() * options.length), options.length - 1)
      ] as string
      out += renderSpintax(picked, rng)
      i = close
    } else {
      out += ch
    }
  }
  return out
}
