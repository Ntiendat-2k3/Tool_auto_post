import { describe, expect, it } from 'vitest'
import { pageFolderName, parseFolderName } from './folder-names'

describe('folder-names', () => {
  it('ghép tên trang và đọc ngược lại', () => {
    expect(pageFolderName('Gỗ & Nhà', '123')).toBe('Gỗ & Nhà_123')
    expect(parseFolderName('Gỗ & Nhà_123')).toEqual({ type: 'page', id: '123' })
  })

  it('bỏ các ký tự không hợp lệ trong tên', () => {
    expect(pageFolderName('A/B:C*D?EF', '9')).toBe('ABCDEF_9')
  })

  it('thư mục nhóm cũ và thư mục lạ thì null', () => {
    expect(parseFolderName('group_Bếp')).toBeNull()
    expect(parseFolderName('linh-tinh')).toBeNull()
  })
})
