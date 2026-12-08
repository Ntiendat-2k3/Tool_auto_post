import { describe, expect, it } from 'vitest'
import {
  groupFolderName,
  pageFolderName,
  parseFolderName,
} from './folder-names'

describe('folder-names', () => {
  it('ghép tên trang và đọc ngược lại', () => {
    expect(pageFolderName('Gỗ & Nhà', '123')).toBe('Gỗ & Nhà_123')
    expect(parseFolderName('Gỗ & Nhà_123')).toEqual({ type: 'page', id: '123' })
  })

  it('bỏ các ký tự không hợp lệ trong tên', () => {
    expect(pageFolderName('A/B:C*D?EF', '9')).toBe('ABCDEF_9')
    expect(groupFolderName('Nhóm: bếp?')).toBe('group_Nhóm bếp')
  })

  it('đọc thư mục nhóm; thư mục lạ thì null', () => {
    expect(parseFolderName('group_Bếp')).toEqual({ type: 'group', name: 'Bếp' })
    expect(parseFolderName('linh-tinh')).toBeNull()
  })
})
