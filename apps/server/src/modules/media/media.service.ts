import { randomUUID } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import { mkdir, rm, stat } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import type { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { TZDate } from '@date-fns/tz'
import busboy from 'busboy'
import { HttpError } from '../../lib/http-error'
import type { MediaRepository } from './media.repository'
import {
  checkMedia,
  extForMime,
  kindFor,
  type MediaPurpose,
  maxSizeFor,
} from './media-rules'
import { readMp4Info } from './mp4-info'

const TZ = 'Asia/Ho_Chi_Minh'

class UploadAborted extends Error {}

export type UploadResult = {
  id: string
  kind: 'image' | 'video'
  width: number | null
  height: number | null
  durationSec: number | null
  warnings: string[]
}

type Received = {
  rel: string
  abs: string
  mime: string
  truncated: boolean
}

export function createMediaService(deps: {
  repo: MediaRepository
  mediaDir: string
  now?: () => Date
}) {
  const root = resolve(deps.mediaDir)
  const now = deps.now ?? (() => new Date())

  function newRelPath(mime: string): string {
    const d = new TZDate(now(), TZ)
    const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
    return `${ym}/${randomUUID()}.${extForMime(mime)}`
  }

  // Nhận đúng một file từ multipart, ghi thẳng ra đĩa. Mọi lỗi/ngắt giữa chừng
  // đều xoá file dở trước khi báo lỗi.
  function receive(
    contentType: string,
    body: Readable,
    limit: number,
  ): Promise<Received[]> {
    return new Promise((resolveP, rejectP) => {
      let bb: busboy.Busboy
      try {
        bb = busboy({
          headers: { 'content-type': contentType },
          limits: { files: 2, fileSize: limit, fields: 20, parts: 40 },
        })
      } catch {
        rejectP(
          new HttpError(400, 'invalid_input', 'Yêu cầu không phải multipart'),
        )
        return
      }
      const files: Received[] = []
      const writes: Promise<void>[] = []
      let settled = false

      const cleanup = () =>
        Promise.all(files.map((f) => rm(f.abs, { force: true }))).catch(
          () => {},
        )
      const fail = (err: Error) => {
        if (settled) return
        settled = true
        body.unpipe(bb)
        body.resume()
        bb.destroy()
        Promise.allSettled(writes)
          .then(() => cleanup())
          .then(() => rejectP(err))
      }

      bb.on('file', (_name, stream, info) => {
        if (files.length >= 1) {
          files.push({
            rel: '',
            abs: '',
            mime: info.mimeType,
            truncated: false,
          })
          stream.resume()
          return
        }
        const rec: Received = {
          rel: newRelPath(info.mimeType),
          abs: '',
          mime: info.mimeType,
          truncated: false,
        }
        rec.abs = join(root, rec.rel)
        files.push(rec)
        stream.on('limit', () => {
          rec.truncated = true
        })
        writes.push(
          mkdir(dirname(rec.abs), { recursive: true })
            .then(() => pipeline(stream, createWriteStream(rec.abs)))
            .catch((e) => {
              stream.resume()
              fail(e instanceof Error ? e : new Error(String(e)))
            }),
        )
      })
      bb.on('error', () =>
        fail(
          new HttpError(400, 'invalid_input', 'Dữ liệu multipart không hợp lệ'),
        ),
      )
      bb.on('close', () => {
        if (settled) return
        Promise.all(writes).then(() => {
          if (settled) return
          settled = true
          // file thừa (rel rỗng) không có trên đĩa nên rm là no-op
          resolveP(files)
        })
      })
      body.on('error', () => fail(new UploadAborted('Upload bị ngắt')))
      body.on('close', () => {
        if (!body.readableEnded) fail(new UploadAborted('Upload bị ngắt'))
      })
      body.pipe(bb)
    })
  }

  return {
    async upload(input: {
      contentType: string | undefined
      body: Readable
      purpose: MediaPurpose
    }): Promise<UploadResult> {
      if (!input.contentType?.toLowerCase().startsWith('multipart/form-data')) {
        throw new HttpError(400, 'invalid_input', 'Cần gửi multipart/form-data')
      }
      let files: Received[]
      try {
        files = await receive(
          input.contentType,
          input.body,
          maxSizeFor(input.purpose),
        )
      } catch (e) {
        if (!(e instanceof UploadAborted)) throw e
        throw new HttpError(400, 'upload_aborted', 'Upload bị ngắt giữa chừng')
      }
      const file = files[0]
      const drop = async () => {
        if (file?.abs) await rm(file.abs, { force: true })
      }
      if (files.length !== 1 || !file) {
        await drop()
        throw new HttpError(
          400,
          'invalid_input',
          'Mỗi lần chỉ tải lên đúng một file',
        )
      }
      if (file.truncated) {
        await drop()
        throw new HttpError(413, 'too_large', 'File vượt quá giới hạn cho phép')
      }
      try {
        const size = (await stat(file.abs)).size
        const isVideo = input.purpose !== 'image'
        const info =
          isVideo &&
          (file.mime === 'video/mp4' || file.mime === 'video/quicktime')
            ? await readMp4Info(file.abs)
            : null
        const check = checkMedia({ mime: file.mime, size, info }, input.purpose)
        if (!check.ok) {
          await drop()
          throw new HttpError(
            400,
            'invalid_media',
            check.error ?? 'File không hợp lệ',
          )
        }
        const row = await deps.repo.insert({
          path: file.rel,
          mime: file.mime,
          size,
          kind: kindFor(input.purpose),
          width: info?.width ?? null,
          height: info?.height ?? null,
          durationSec: info?.durationSec ?? null,
        })
        return {
          id: row.id,
          kind: row.kind,
          width: row.width,
          height: row.height,
          durationSec: row.durationSec,
          warnings: check.warnings,
        }
      } catch (e) {
        await drop()
        throw e
      }
    },

    async openFile(id: string) {
      const row = await deps.repo.get(id)
      if (!row) throw new HttpError(404, 'not_found', 'Không tìm thấy media')
      if (!row.path)
        throw new HttpError(404, 'not_found', 'File media đã được dọn')
      const abs = resolve(root, row.path)
      let size: number
      try {
        size = (await stat(abs)).size
      } catch {
        throw new HttpError(404, 'not_found', 'Không tìm thấy file media')
      }
      return { stream: createReadStream(abs), mime: row.mime, size }
    },
  }
}

export type MediaService = ReturnType<typeof createMediaService>
