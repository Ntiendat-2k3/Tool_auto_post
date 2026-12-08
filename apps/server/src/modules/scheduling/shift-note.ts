/** Ghi chú `shifted:<n>`: số lần bài quá hạn đã được dời sang khung kế tiếp. */
const SHIFT_NOTE = /shifted:(\d+)/

/** Số lần đã dời, đọc từ `note` dạng `shifted:<n>`. */
export function shiftCount(note: string | null): number {
  const m = note ? SHIFT_NOTE.exec(note) : null
  return m ? Number(m[1]) : 0
}

/** Ghi số lần dời vào `note`, giữ các ghi chú khác. */
export function withShiftCount(note: string | null, n: number): string {
  const tag = `shifted:${n}`
  if (!note) return tag
  return SHIFT_NOTE.test(note)
    ? note.replace(SHIFT_NOTE, tag)
    : `${note} ${tag}`
}

/** Bỏ `shifted:<n>` khỏi `note` (khi người dùng đặt lại giờ đăng hoặc đăng lại). */
export function clearShiftNote(note: string | null): string | null {
  if (!note) return note
  const rest = note.replace(SHIFT_NOTE, '').replace(/\s+/g, ' ').trim()
  return rest === '' ? null : rest
}
