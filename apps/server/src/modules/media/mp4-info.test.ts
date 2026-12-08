import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { readMp4Info } from './mp4-info'

function box(type: string, payload: Buffer, large = false): Buffer {
  if (large) {
    const h = Buffer.alloc(16)
    h.writeUInt32BE(1, 0)
    h.write(type, 4, 'latin1')
    h.writeBigUInt64BE(BigInt(16 + payload.length), 8)
    return Buffer.concat([h, payload])
  }
  const h = Buffer.alloc(8)
  h.writeUInt32BE(8 + payload.length, 0)
  h.write(type, 4, 'latin1')
  return Buffer.concat([h, payload])
}

function mvhd(version: 0 | 1, timescale: number, duration: number): Buffer {
  if (version === 0) {
    const p = Buffer.alloc(100)
    p.writeUInt32BE(timescale, 12)
    p.writeUInt32BE(duration, 16)
    return box('mvhd', p)
  }
  const p = Buffer.alloc(112)
  p[0] = 1
  p.writeUInt32BE(timescale, 20)
  p.writeBigUInt64BE(BigInt(duration), 24)
  return box('mvhd', p)
}

function tkhd(version: 0 | 1, w: number, h: number, rot?: 90 | 270): Buffer {
  const p = Buffer.alloc(version === 0 ? 84 : 96)
  p[0] = version
  if (rot) {
    const mo = version === 0 ? 40 : 52
    const s = rot === 90 ? 1 : -1
    p.writeInt32BE(0, mo)
    p.writeInt32BE(s * 65536, mo + 4)
    p.writeInt32BE(-s * 65536, mo + 12)
    p.writeInt32BE(0, mo + 16)
  }
  p.writeUInt32BE(w * 65536, p.length - 8)
  p.writeUInt32BE(h * 65536, p.length - 4)
  return box('tkhd', p)
}

const ftyp = box('ftyp', Buffer.from('isom\0\0\0\0isom', 'latin1'))

let dir: string
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'mp4info-'))
})
afterAll(async () => {
  await rm(dir, { recursive: true, force: true })
})

async function write(name: string, buf: Buffer) {
  const p = join(dir, name)
  await writeFile(p, buf)
  return p
}

describe('readMp4Info', () => {
  it('đọc mvhd + tkhd phiên bản 0', async () => {
    const moov = box(
      'moov',
      Buffer.concat([mvhd(0, 1000, 15000), box('trak', tkhd(0, 1080, 1920))]),
    )
    const p = await write('a.mp4', Buffer.concat([ftyp, moov]))
    expect(await readMp4Info(p)).toEqual({
      durationSec: 15,
      width: 1080,
      height: 1920,
    })
  })

  it('đọc phiên bản 1 và box size 64-bit; bỏ qua track không có kích thước', async () => {
    const moov = box(
      'moov',
      Buffer.concat([
        mvhd(1, 600, 6000),
        box('trak', tkhd(1, 0, 0)),
        box('trak', tkhd(1, 720, 1280)),
      ]),
      true,
    )
    const mdat = box('mdat', Buffer.alloc(50))
    const p = await write('b.mp4', Buffer.concat([ftyp, mdat, moov]))
    expect(await readMp4Info(p)).toEqual({
      durationSec: 10,
      width: 720,
      height: 1280,
    })
  })

  it('xoay 90 độ trong ma trận tkhd thì đổi chỗ rộng/cao', async () => {
    for (const [v, rot] of [
      [0, 90],
      [1, 270],
    ] as const) {
      const moov = box(
        'moov',
        Buffer.concat([
          mvhd(0, 1000, 15000),
          box('trak', tkhd(v, 1920, 1080, rot)),
        ]),
      )
      const p = await write(`r${v}.mp4`, Buffer.concat([ftyp, moov]))
      expect(await readMp4Info(p)).toEqual({
        durationSec: 15,
        width: 1080,
        height: 1920,
      })
    }
  })

  it('file rác hoặc cắt dở trả null', async () => {
    expect(
      await readMp4Info(await write('c.mp4', Buffer.alloc(64, 7))),
    ).toBeNull()
    expect(await readMp4Info(await write('d.mp4', Buffer.alloc(0)))).toBeNull()
    const moov = box('moov', mvhd(0, 1000, 15000))
    const p = await write('e.mp4', Buffer.concat([ftyp, moov.subarray(0, 30)]))
    expect(await readMp4Info(p)).toBeNull()
    expect(await readMp4Info(join(dir, 'khong-co.mp4'))).toBeNull()
  })
})
