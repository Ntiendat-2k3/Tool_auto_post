/** Chọn cài đặt hiệu lực: trang → nhóm → mặc định chung. */
export function resolveEffective<T>(levels: {
  page?: T | null
  group?: T | null
  global: T
}): T {
  return levels.page ?? levels.group ?? levels.global
}
