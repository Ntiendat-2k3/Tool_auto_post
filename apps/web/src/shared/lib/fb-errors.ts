/**
 * Dịch lỗi Facebook (tiếng Anh, kèm mã #) sang câu tiếng Việt có cách sửa.
 * Lỗi không nhận ra thì giữ nguyên để không mất thông tin.
 */
const RULES: { test: RegExp; vi: string }[] = [
  {
    test: /format that we don't support|unsupported (video )?format/i,
    vi: 'Facebook không nhận định dạng file này. Thử lại, hoặc xuất lại video MP4 (H.264).',
  },
  {
    test: /\(#200\)|sufficient permissions|permission/i,
    vi: 'Token của trang thiếu quyền. Nhập lại token có đủ quyền ở Fanpage.',
  },
  {
    test: /session has expired|error validating access token|\(#190\)|invalid oauth/i,
    vi: 'Token hết hạn hoặc bị thu hồi. Nhập lại token ở Fanpage.',
  },
  {
    test: /\(#368\)|abusive|temporarily blocked/i,
    vi: 'Facebook tạm chặn hành động này (nghi spam). Giãn lịch đăng rồi thử lại sau.',
  },
  {
    test: /\(#(4|17|32|613)\)|rate limit|too many calls/i,
    vi: 'Facebook đang giới hạn số lần gọi. Thử lại sau ít phút.',
  },
  {
    test: /\(#100\).*(not exist|missing)|object .* does not exist/i,
    vi: 'Bài hoặc trang không còn tồn tại trên Facebook.',
  },
]

export function translateFbError(raw: string): string {
  // Giữ tiền tố tiếng Việt máy chủ đã thêm ("Không đăng được bình luận: …").
  const m = /^([^:]*[À-ỹ][^:]*):\s*(.+)$/u.exec(raw)
  const prefix = m?.[1]
  const body = m?.[2] ?? raw
  const rule = RULES.find((r) => r.test.test(body))
  if (!rule) return raw
  return prefix ? `${prefix}: ${rule.vi}` : rule.vi
}

/** Phần lý do (bỏ tiền tố), dùng để gom các lỗi giống nhau. */
export function fbErrorReason(raw: string): string {
  const t = translateFbError(raw)
  const i = t.indexOf(': ')
  return i >= 0 ? t.slice(i + 2) : t
}
