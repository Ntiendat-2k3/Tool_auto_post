import { spawn } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { copyFile, mkdir, readdir, rename, rm, stat } from 'node:fs/promises'
import {
  basename,
  dirname,
  extname,
  join,
  relative,
  resolve,
  sep,
} from 'node:path'
import { pipeline } from 'node:stream/promises'
import { TZDate } from '@date-fns/tz'
import type {
  CreatePost,
  GroupDto,
  PageDto,
  PoolKind,
  ScheduleRule,
  SettingsResponse,
} from '@tap/shared'
import { describeError } from '../../lib/describe-error'
import type { MediaStore } from '../media/media.repository'
import { checkMedia, extForMime, type MediaPurpose } from '../media/media-rules'
import { readMp4Info } from '../media/mp4-info'
import { planSchedule } from '../scheduling/plan-schedule'
import { classifyFile, type InboxKind, mimeFromPath } from './classify-file'
import { distribute } from './distribute'
import {
  groupFolderName,
  pageFolderName,
  parseFolderName,
  sanitizeName,
} from './folder-names'
import type { InboxRecent, InboxRecentStore } from './inbox.repository'

const TZ = 'Asia/Ho_Chi_Minh'
const DUPLICATE_DIR = '_trung'
const FAILED_DIR = '_loi'
const SKIPPED_DIR = '_bo_qua'

export type InboxOverview = {
  dir: string
  folders: {
    name: string
    pageOrGroup: 'page' | 'group'
    pendingFiles: number
  }[]
  recent: InboxRecent[]
}

const PURPOSE: Record<InboxKind, MediaPurpose> = {
  reel: 'reel',
  video: 'video',
  photos: 'image',
}

/** `canh_chua_ngay_mua.mp4` ⇒ `canh chua ngay mua`. */
function captionFromFilename(path: string): string {
  const base = basename(path, extname(path))
  return base.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim()
}

async function sha256Of(path: string): Promise<string> {
  const h = createHash('sha256')
  await pipeline(createReadStream(path), h)
  return h.digest('hex')
}

/** rename; khác ổ đĩa (EXDEV) thì chép rồi xoá. */
async function moveFile(from: string, to: string): Promise<void> {
  await mkdir(dirname(to), { recursive: true })
  try {
    await rename(from, to)
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'EXDEV') throw e
    await copyFile(from, to)
    await rm(from, { force: true })
  }
}

/** Mở thư mục bằng explorer.exe (chạy tách rời, không chờ). */
function openInExplorer(dir: string): void {
  spawn('explorer.exe', [dir], { detached: true, stdio: 'ignore' })
    .on('error', () => {})
    .unref()
}

async function listFiles(dir: string): Promise<string[]> {
  const out: string[] = []
  for (const e of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
    const p = join(dir, e.name)
    if (e.isDirectory()) out.push(...(await listFiles(p)))
    else if (e.isFile()) out.push(p)
  }
  return out
}

export function createInboxService(deps: {
  settings: {
    get(): Promise<Pick<SettingsResponse, 'inboxDir' | 'inboxCaptionSource'>>
  }
  pages: { list(): Promise<PageDto[]> }
  groups: { list(): Promise<GroupDto[]> }
  rules: { getEffectiveRule(pageId: string): Promise<ScheduleRule | null> }
  pools: { pick(pageId: string, kind: PoolKind): Promise<string | null> }
  media: Pick<MediaStore, 'insert' | 'findBySha256' | 'remove'>
  posts: {
    create(
      input: CreatePost,
      opts?: { draft?: boolean },
    ): Promise<{ postId: string; targetIds: string[] }>
    busyByPage(pageIds: string[]): Promise<Record<string, Date[]>>
  }
  mediaDir: string
  /** Mở thư mục bằng trình quản lý file (mặc định explorer.exe). */
  openFolder?: (dir: string) => void | Promise<void>
  now?: () => Date
  rng?: () => number
  /** Nơi lưu kết quả gần đây, dùng chung giữa worker và API. */
  recent: InboxRecentStore
  log?: (msg: string) => void
}) {
  const now = deps.now ?? (() => new Date())
  const rng = deps.rng ?? Math.random
  const log = deps.log ?? (() => {})
  const root = resolve(deps.mediaDir)
  async function record(file: string, result: string) {
    log(`${file}: ${result}`)
    await deps.recent
      .add({ file, result, at: now().toISOString() })
      .catch((e) => log(`không ghi được kết quả: ${describeError(e)}`))
    return result
  }

  /** Chuyển file ra khỏi cây thư mục trang/nhóm để lần quét sau không xử lý lại. */
  async function park(
    from: string,
    inboxDir: string,
    sub: string,
    name: string,
  ): Promise<string | null> {
    try {
      await moveFile(from, join(inboxDir, sub, `${now().getTime()}_${name}`))
      return null
    } catch (e) {
      return describeError(e)
    }
  }

  async function inboxRoot(): Promise<string> {
    return resolve((await deps.settings.get()).inboxDir)
  }

  function newRelPath(mime: string): string {
    const d = new TZDate(now(), TZ)
    const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
    return `${ym}/${randomUUID()}.${extForMime(mime)}`
  }

  /** `pending` = số target queued/publishing/scheduled_on_fb của trang (busyByPage). */
  async function pickPage(
    candidates: PageDto[],
    filePath: string,
  ): Promise<string | null> {
    if (candidates.length === 0) return null
    const busy = await deps.posts.busyByPage(candidates.map((p) => p.id))
    const chosen = distribute(
      [filePath],
      candidates.map((p) => ({ id: p.id, pending: busy[p.id]?.length ?? 0 })),
    )
    return Object.keys(chosen)[0] ?? null
  }

  async function plan(pageId: string): Promise<Date | null> {
    const rule = await deps.rules.getEffectiveRule(pageId)
    if (!rule) return null
    const busy = (await deps.posts.busyByPage([pageId]))[pageId] ?? []
    const last = busy.length
      ? new Date(Math.max(...busy.map((d) => d.getTime())))
      : null
    const [planned] = planSchedule({
      mode: 'rule',
      pageIds: [pageId],
      now: now(),
      spacing: { minMinutes: 0, maxMinutes: 0 },
      slotsByPage: {},
      rulesByPage: { [pageId]: rule },
      lastByPage: { [pageId]: last },
      busyByPage: { [pageId]: busy },
      rng,
    })
    return planned?.scheduledAt ?? null
  }

  async function ingestFile(filePath: string): Promise<string> {
    const settings = await deps.settings.get()
    const rel = relative(resolve(settings.inboxDir), resolve(filePath))
    const parts = rel.split(sep)
    const folder = parseFolderName(parts[0] ?? '')
    if (parts.length < 2 || parts[0] === '..' || !folder)
      return await record(
        filePath,
        'bỏ qua: không nằm trong thư mục trang/nhóm',
      )

    const pages = await deps.pages.list()
    let candidates: PageDto[]
    if (folder.type === 'page') {
      candidates = pages.filter((p) => p.id === folder.id)
    } else {
      const group = (await deps.groups.list()).find(
        (g) => sanitizeName(g.name) === folder.name,
      )
      candidates = pages.filter((p) => group && p.groupId === group.id)
    }
    candidates = candidates.filter((p) => p.status === 'active')
    if (candidates.length === 0)
      return await record(
        filePath,
        'bỏ qua: không có trang hoạt động cho thư mục này',
      )

    const mime = mimeFromPath(filePath)
    const info =
      mime === 'video/mp4' || mime === 'video/quicktime'
        ? await readMp4Info(filePath)
        : null
    const kind = classifyFile(filePath, mime, info)
    if (!kind) {
      const err = await park(
        filePath,
        resolve(settings.inboxDir),
        SKIPPED_DIR,
        basename(filePath),
      )
      return await record(
        filePath,
        `bỏ qua: định dạng không hỗ trợ${err ? ` (không chuyển được file: ${err})` : ''}`,
      )
    }

    const sha256 = await sha256Of(filePath)
    if (await deps.media.findBySha256(sha256)) {
      const err = await park(
        filePath,
        resolve(settings.inboxDir),
        DUPLICATE_DIR,
        basename(filePath),
      )
      return await record(
        filePath,
        `bỏ qua: trùng nội dung với file đã nhập${err ? ` (không chuyển được file: ${err})` : ''}`,
      )
    }

    const size = (await stat(filePath)).size
    const check = checkMedia({ mime, size, info }, PURPOSE[kind])
    if (!check.ok) {
      const err = await park(
        filePath,
        resolve(settings.inboxDir),
        SKIPPED_DIR,
        basename(filePath),
      )
      return await record(
        filePath,
        `lỗi: ${check.error}${err ? ` (không chuyển được file: ${err})` : ''}`,
      )
    }

    const pageId = await pickPage(candidates, filePath)
    if (!pageId) return await record(filePath, 'bỏ qua: không chọn được trang')
    const scheduledAt = await plan(pageId)

    const relPath = newRelPath(mime)
    const dest = join(root, relPath)
    await moveFile(filePath, dest)
    const row = await deps.media.insert({
      path: relPath,
      mime,
      size,
      kind: kind === 'photos' ? 'image' : 'video',
      width: info?.width ?? null,
      height: info?.height ?? null,
      durationSec: info?.durationSec ?? null,
      sha256,
      source: 'inbox',
    })
    try {
      const fromName = captionFromFilename(filePath)
      const content =
        settings.inboxCaptionSource === 'empty'
          ? ''
          : settings.inboxCaptionSource === 'filename'
            ? fromName
            : ((await deps.pools.pick(pageId, 'caption')) ?? fromName)
      const comment = await deps.pools.pick(pageId, 'comment')
      const draft = scheduledAt === null
      await deps.posts.create(
        {
          kind,
          content,
          mediaIds: [row.id],
          pageIds: [pageId],
          schedule: draft ? { mode: 'now' } : { mode: 'slots' },
          targets: [
            {
              pageId,
              scheduledAt: (scheduledAt ?? now()).toISOString(),
              renderedContent: content,
              renderedComment: comment,
            },
          ],
        },
        draft ? { draft: true } : undefined,
      )
      return await record(
        filePath,
        draft
          ? 'đã nhập: bản nháp (trang chưa có quy tắc)'
          : 'đã nhập: đã hẹn lịch',
      )
    } catch (e) {
      // Không trả file về cây trang/nhóm (chokidar sẽ bắt lại, vòng lặp nóng): đưa vào _loi.
      await deps.media.remove(row.id).catch(() => {})
      const err = await park(
        dest,
        resolve(settings.inboxDir),
        FAILED_DIR,
        basename(filePath),
      )
      return await record(
        filePath,
        `lỗi: ${describeError(e)} (file chuyển sang ${FAILED_DIR})${err ? `; không chuyển được file: ${err}` : ''}`,
      )
    }
  }

  return {
    /** Tạo thư mục cho mọi trang active và mọi nhóm; không xoá thư mục thừa. */
    async syncFolders(): Promise<void> {
      const dir = await inboxRoot()
      await mkdir(dir, { recursive: true })
      for (const p of await deps.pages.list()) {
        if (p.status === 'active')
          await mkdir(join(dir, pageFolderName(p.name, p.id)), {
            recursive: true,
          })
      }
      for (const g of await deps.groups.list())
        await mkdir(join(dir, groupFolderName(g.name)), { recursive: true })
    },

    /** Nhập một file; lỗi được ghi vào `recent` chứ không ném ra ngoài. */
    async ingest(filePath: string): Promise<string> {
      try {
        return await ingestFile(filePath)
      } catch (e) {
        return await record(filePath, `lỗi: ${describeError(e)}`)
      }
    },

    /** Mọi file đang nằm trong các thư mục trang/nhóm (bỏ `_trung` và thư mục lạ). */
    async pendingFiles(): Promise<string[]> {
      const dir = await inboxRoot()
      const out: string[] = []
      for (const e of await readdir(dir, { withFileTypes: true }).catch(
        () => [],
      )) {
        if (e.isDirectory() && parseFolderName(e.name))
          out.push(...(await listFiles(join(dir, e.name))))
      }
      return out
    },

    async overview(): Promise<InboxOverview> {
      const dir = await inboxRoot()
      const folders: InboxOverview['folders'] = []
      for (const e of await readdir(dir, { withFileTypes: true }).catch(
        () => [],
      )) {
        const parsed = e.isDirectory() ? parseFolderName(e.name) : null
        if (!parsed) continue
        folders.push({
          name: e.name,
          pageOrGroup: parsed.type,
          pendingFiles: (await listFiles(join(dir, e.name))).length,
        })
      }
      return { dir, folders, recent: await deps.recent.list() }
    },

    async open(): Promise<void> {
      const dir = await inboxRoot()
      await mkdir(dir, { recursive: true })
      await (deps.openFolder ?? openInExplorer)(dir)
    },

    inboxRoot,
  }
}

export type InboxService = ReturnType<typeof createInboxService>
