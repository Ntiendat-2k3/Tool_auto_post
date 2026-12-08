import { open } from 'node:fs/promises'

export type Mp4Info = { durationSec: number; width: number; height: number }

const MAX_MOOV = 64 * 1024 * 1024

type Box = { type: string; payloadStart: number; end: number }

function parseHeader(buf: Buffer, pos: number, limit: number): Box | null {
  if (pos + 8 > limit) return null
  let size = buf.readUInt32BE(pos)
  const type = buf.toString('latin1', pos + 4, pos + 8)
  let header = 8
  if (size === 1) {
    if (pos + 16 > limit) return null
    const big = buf.readBigUInt64BE(pos + 8)
    if (big > BigInt(Number.MAX_SAFE_INTEGER)) return null
    size = Number(big)
    header = 16
  } else if (size === 0) {
    size = limit - pos
  }
  if (size < header || pos + size > limit) return null
  return { type, payloadStart: pos + header, end: pos + size }
}

function children(buf: Buffer, from: number, to: number): Box[] {
  const out: Box[] = []
  let pos = from
  while (pos < to) {
    const b = parseHeader(buf, pos, to)
    if (!b) break
    out.push(b)
    pos = b.end
  }
  return out
}

function parseMoov(buf: Buffer): Mp4Info | null {
  let timescale = 0
  let duration = 0
  let video: { width: number; height: number } | null = null
  for (const b of children(buf, 0, buf.length)) {
    if (b.type === 'mvhd' && timescale === 0) {
      const p = buf.subarray(b.payloadStart, b.end)
      if (p.length < 1) return null
      if (p[0] === 1) {
        if (p.length < 32) return null
        timescale = p.readUInt32BE(20)
        const d = p.readBigUInt64BE(24)
        duration = Number(d)
      } else {
        if (p.length < 20) return null
        timescale = p.readUInt32BE(12)
        duration = p.readUInt32BE(16)
      }
    } else if (b.type === 'trak' && !video) {
      for (const t of children(buf, b.payloadStart, b.end)) {
        if (t.type !== 'tkhd') continue
        const p = buf.subarray(t.payloadStart, t.end)
        if (p.length < 1) continue
        const off = p[0] === 1 ? 88 : 76
        if (p.length < off + 8) continue
        const width = p.readUInt32BE(off) / 65536
        const height = p.readUInt32BE(off + 4) / 65536
        if (width > 0 && height > 0) {
          // xoay 90/270 độ (ma trận a,b,c,d): đổi chỗ để ra kích thước hiển thị
          const mo = p[0] === 1 ? 52 : 40
          const a = p.length >= mo + 20 ? p.readInt32BE(mo) : 0
          const b = p.length >= mo + 20 ? p.readInt32BE(mo + 4) : 0
          video =
            Math.abs(b) > Math.abs(a)
              ? { width: height, height: width }
              : { width, height }
        }
      }
    }
  }
  if (!video || timescale <= 0 || !Number.isFinite(duration)) return null
  return { durationSec: duration / timescale, ...video }
}

export async function readMp4Info(path: string): Promise<Mp4Info | null> {
  let fh: Awaited<ReturnType<typeof open>> | undefined
  try {
    fh = await open(path, 'r')
    const fileSize = (await fh.stat()).size
    let pos = 0
    const head = Buffer.alloc(16)
    while (pos + 8 <= fileSize) {
      const { bytesRead } = await fh.read(head, 0, 16, pos)
      if (bytesRead < 8) return null
      let size = head.readUInt32BE(0)
      const type = head.toString('latin1', 4, 8)
      let headerLen = 8
      if (size === 1) {
        if (bytesRead < 16) return null
        size = Number(head.readBigUInt64BE(8))
        headerLen = 16
      } else if (size === 0) {
        size = fileSize - pos
      }
      if (!Number.isSafeInteger(size) || size < headerLen) return null
      if (pos + size > fileSize) return null
      if (type === 'moov') {
        const len = size - headerLen
        if (len > MAX_MOOV) return null
        const buf = Buffer.alloc(len)
        const { bytesRead: n } = await fh.read(buf, 0, len, pos + headerLen)
        if (n !== len) return null
        return parseMoov(buf)
      }
      pos += size
    }
    return null
  } catch {
    return null
  } finally {
    await fh?.close().catch(() => {})
  }
}
