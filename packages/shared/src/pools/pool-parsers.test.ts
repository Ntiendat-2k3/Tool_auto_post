import { describe, expect, it } from 'vitest'
import {
  extractSeqFromFilename,
  parsePoolBlocks,
  parseSequentialImport,
} from './pool-parsers'

describe('parsePoolBlocks', () => {
  it('tách theo 1 dòng trắng, giữ xuống dòng đơn bên trong block', () => {
    expect(parsePoolBlocks('A1\nA2\n\n  \nB1\r\n\r\nC1')).toEqual([
      'A1\nA2',
      'B1',
      'C1',
    ])
  })

  it('chuẩn hoá CRLF bên trong block, bỏ khoảng trắng thừa và block rỗng', () => {
    expect(
      parsePoolBlocks(
        '\r\n  \t \r\n  Dòng 1\r\nDòng 2  \r\n\r\n\t\r\n  Cuối  \n\n',
      ),
    ).toEqual(['Dòng 1\nDòng 2', 'Cuối'])
    expect(parsePoolBlocks('   \n\n\t  ')).toEqual([])
  })
})

describe('parseSequentialImport', () => {
  it('parse .txt tiền tố N. giữ nhiều dòng', () => {
    const res = parseSequentialImport('1. Dòng 1\nDòng 2\n\n7. Bài số 7', 'txt')
    expect(res).toEqual({
      ok: true,
      items: [
        { seq: 1, text: 'Dòng 1\nDòng 2' },
        { seq: 7, text: 'Bài số 7' },
      ],
    })
  })

  it('bóc BOM UTF-8 trong .txt và chấp nhận tiền tố nhiều dòng', () => {
    const res = parseSequentialImport('\uFEFF03.\nNội dung 3', 'txt')
    expect(res).toEqual({
      ok: true,
      items: [{ seq: 3, text: 'Nội dung 3' }],
    })
  })

  it('parse .csv có BOM, dấu phẩy và xuống dòng trong ngoặc kép', () => {
    const csv = '\uFEFFSTT,NoiDung\n1,"Xin chào, cả nhà\nDòng 2"\n2,Đơn giản'
    const res = parseSequentialImport(csv, 'csv')
    expect(res).toEqual({
      ok: true,
      items: [
        { seq: 1, text: 'Xin chào, cả nhà\nDòng 2' },
        { seq: 2, text: 'Đơn giản' },
      ],
    })
  })

  it('parse .csv hỗ trợ escape "" và CRLF bên trong ngoặc kép', () => {
    const csv =
      '\uFEFF"STT","NoiDung"\r\n1,"Anh ấy nói ""Xin chào""\r\nHết câu"\r\n2,"Bình thường"\r\n'
    const res = parseSequentialImport(csv, 'csv')
    expect(res).toEqual({
      ok: true,
      items: [
        { seq: 1, text: 'Anh ấy nói "Xin chào"\nHết câu' },
        { seq: 2, text: 'Bình thường' },
      ],
    })
  })

  it('parse .csv không cần dòng tiêu đề nếu dòng đầu là số nguyên dương', () => {
    const csv = '1,Bài đầu tiên\n5,Bài thứ năm'
    const res = parseSequentialImport(csv, 'csv')
    expect(res).toEqual({
      ok: true,
      items: [
        { seq: 1, text: 'Bài đầu tiên' },
        { seq: 5, text: 'Bài thứ năm' },
      ],
    })
  })

  it('trả lỗi kèm số block khi .txt thiếu STT nguyên dương hoặc nội dung rỗng', () => {
    const res = parseSequentialImport(
      '1. Hợp lệ\n\nKhông có số\n\n0. Số không\n\n4.   ',
      'txt',
    )
    expect(res.ok).toBe(false)
    if (!res.ok) {
      expect(res.invalidLines).toEqual([2, 3, 4])
      expect(res.message).toBeTruthy()
    }
  })

  it('trả lỗi kèm số dòng chính xác khi .csv có dòng sai sau ô nhiều dòng', () => {
    const csv = [
      'STT,NoiDung',
      '1,"Dòng 1',
      'Dòng 2"',
      '0,Sai số 0',
      'abc,Sai chữ',
      '2,   ',
      ',Thiếu STT',
    ].join('\n')
    const res = parseSequentialImport(csv, 'csv')
    expect(res.ok).toBe(false)
    if (!res.ok) {
      expect(res.invalidLines).toEqual([4, 5, 6, 7])
      expect(res.message).toBeTruthy()
    }
  })

  it('báo lỗi rõ số dòng/block khi trùng STT trong .txt và .csv', () => {
    const txtRes = parseSequentialImport('1. Một\n\n2. Hai\n\n1. Trùng', 'txt')
    expect(txtRes.ok).toBe(false)
    if (!txtRes.ok) {
      expect(txtRes.invalidLines).toEqual([3])
      expect(txtRes.message.toLowerCase()).toContain('trùng')
    }

    const csvRes = parseSequentialImport(
      'STT,NoiDung\n1,Một\n2,Hai\n1,Trùng',
      'csv',
    )
    expect(csvRes.ok).toBe(false)
    if (!csvRes.ok) {
      expect(csvRes.invalidLines).toEqual([4])
      expect(csvRes.message.toLowerCase()).toContain('trùng')
    }
  })

  it('báo lỗi khi .csv có dấu ngoặc kép không đóng', () => {
    const res = parseSequentialImport('STT,NoiDung\n1,"Chưa đóng ngoặc', 'csv')
    expect(res.ok).toBe(false)
    if (!res.ok) {
      expect(res.invalidLines).toEqual([2])
    }
  })
})

describe('extractSeqFromFilename', () => {
  it('lấy số nguyên dương đầu tên tệp (bỏ thư mục)', () => {
    expect(extractSeqFromFilename('C:/inbox/07_phim-hay.mp4')).toBe(7)
    expect(extractSeqFromFilename('D:\\inbox\\008-clip.mov')).toBe(8)
    expect(extractSeqFromFilename('12-clip.mov')).toBe(12)
    expect(extractSeqFromFilename('5.mp4')).toBe(5)
    expect(extractSeqFromFilename('0_khong-hop-le.mp4')).toBeNull()
    expect(extractSeqFromFilename('000.mp4')).toBeNull()
    expect(extractSeqFromFilename('phim-hay.mp4')).toBeNull()
    expect(extractSeqFromFilename('')).toBeNull()
  })
})
