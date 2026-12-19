/** Chọn cài đặt hiệu lực: trang → mặc định chung. */
export function resolveEffective<T>(levels: { page?: T | null; global: T }): T {
  return levels.page ?? levels.global
}
