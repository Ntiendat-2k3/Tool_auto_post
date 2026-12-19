/** Bỏ các ký tự không dùng được trong tên thư mục Windows. */
export function sanitizeName(name: string): string {
  return name.replace(/[<>:"/\\|?*]/g, '').trim()
}

export function pageFolderName(name: string, id: string): string {
  return `${sanitizeName(name)}_${id}`
}

/** Thư mục nhóm cũ (`group_<tên>`) không còn được hỗ trợ. */
export function isLegacyGroupFolder(dir: string): boolean {
  return dir.startsWith('group_')
}

/** Đọc ngược tên thư mục trang; không khớp mẫu thì null. */
export function parseFolderName(
  dir: string,
): { type: 'page'; id: string } | null {
  if (isLegacyGroupFolder(dir)) return null
  const m = /^.*_(\d+)$/.exec(dir)
  return m?.[1] ? { type: 'page', id: m[1] } : null
}
