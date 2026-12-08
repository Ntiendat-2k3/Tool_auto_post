/**
 * Bốc xoay vòng không lặp: chọn ngẫu nhiên trong các mục có usedRound nhỏ nhất.
 * Bốc hết một lượt (mọi mục cùng round) thì tự quay lại từ đầu vì min tăng lên.
 */
export function pickRotating(
  items: { id: string; usedRound: number }[],
  rng: () => number,
): { id: string; newRound: number } | null {
  if (items.length === 0) return null
  const min = Math.min(...items.map((i) => i.usedRound))
  const candidates = items.filter((i) => i.usedRound === min)
  const idx = Math.min(
    Math.floor(rng() * candidates.length),
    candidates.length - 1,
  )
  const chosen = candidates[idx]
  if (!chosen) return null
  return { id: chosen.id, newRound: min + 1 }
}
