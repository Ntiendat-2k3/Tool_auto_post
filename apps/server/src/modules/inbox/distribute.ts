/**
 * Chia lần lượt từng file cho trang có `pending` nhỏ nhất (tăng `pending` sau mỗi lần gán).
 * Hoà thì chọn theo `id` tăng dần.
 */
export function distribute(
  files: string[],
  pages: { id: string; pending: number }[],
): Record<string, string[]> {
  const out: Record<string, string[]> = {}
  const state = pages
    .map((p) => ({ ...p }))
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  if (state.length === 0) return out
  for (const file of files) {
    let best = state[0]
    if (!best) break
    for (const p of state) if (p.pending < best.pending) best = p
    best.pending += 1
    const list = out[best.id] ?? []
    list.push(file)
    out[best.id] = list
  }
  return out
}
