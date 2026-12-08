const GROUP_PREFIX = 'group_'

/** Bỏ các ký tự không dùng được trong tên thư mục Windows. */
export function sanitizeName(name: string): string {
  return name.replace(/[<>:"/\\|?*]/g, '').trim()
}

export function pageFolderName(name: string, id: string): string {
  return `${sanitizeName(name)}_${id}`
}

export function groupFolderName(name: string): string {
  return `${GROUP_PREFIX}${sanitizeName(name)}`
}

/** Đọc ngược tên thư mục con của thư mục nhập; không khớp mẫu nào thì null. */
export function parseFolderName(
  dir: string,
): { type: 'page'; id: string } | { type: 'group'; name: string } | null {
  if (dir.startsWith(GROUP_PREFIX) && dir.length > GROUP_PREFIX.length)
    return { type: 'group', name: dir.slice(GROUP_PREFIX.length) }
  const m = /^.*_(\d+)$/.exec(dir)
  return m?.[1] ? { type: 'page', id: m[1] } : null
}
