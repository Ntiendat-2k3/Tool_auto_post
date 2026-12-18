import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import {
  copyFile,
  lstat,
  mkdir,
  readdir,
  rename,
  rm,
  stat,
} from 'node:fs/promises'
import {
  basename,
  dirname,
  isAbsolute,
  join,
  relative,
  resolve,
  sep,
} from 'node:path'

import { TZDate } from '@date-fns/tz'
import {
  type CreatePost,
  captionFromFilename,
  composeCaptionWithLink,
  extractSeqFromFilename,
  type GroupDto,
  type LinkFormatRule,
  type PageDto,
  type PoolDto,
  type PoolKind,
  renderSpintax,
  type ScheduleRule,
  type SettingsResponse,
  type VideoFilters,
  type VideoList,
} from '@tap/shared'
import { describeError } from '../../lib/describe-error'
import type { MediaStore } from '../media/media.repository'
import { checkMedia, extForMime, type MediaPurpose } from '../media/media-rules'
import { readMp4Info } from '../media/mp4-info'
import {
  type CommentResolverPools,
  isCommentResolverPools,
  type ResolvedCommentItem,
  resolvePageComments,
} from '../pools/comment-resolver'
import type { EffectiveContentConfig } from '../pools/pools.repository'
import { hasUnescapedLinkPlaceholder } from '../pools/pools.service'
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
import type { Claim, VideoImportStore } from './video-imports.repository'
import {
  captionFor,
  hasLegacyCaption,
  isCaption,
  isVideo,
  type SavedCaption,
} from './video-library'
import { sha256Of, transferVideo } from './video-transfer'

class MissingComment extends Error {}
class DestinationChanged extends Error {}
const TZ = 'Asia/Ho_Chi_Minh'
const DUPLICATE_DIR = '_trung'
const FAILED_DIR = '_loi'
const SKIPPED_DIR = '_bo_qua'

export type InboxOverview = {
  dir: string
  folders: {
    name: string
    pageOrGroup: 'page' | 'group' | 'root'

    pendingFiles: number
  }[]
  recent: InboxRecent[]
  legacyFiles: string[]
}

const PURPOSE: Record<InboxKind, MediaPurpose> = {
  reel: 'reel',
  video: 'video',
  photos: 'image',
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
  imports: VideoImportStore
  listVideos?: (filters: VideoFilters) => Promise<VideoList>
  captionVideo: (mediaId: string) => Promise<string>
  settings: {
    get(): Promise<Pick<SettingsResponse, 'inboxDir' | 'inboxCaptionSource'>>
  }
  pages: { list(): Promise<PageDto[]> }
  groups: { list(): Promise<GroupDto[]> }
  rules: { getEffectiveRule(pageId: string): Promise<ScheduleRule | null> }
  pools: {
    pick(
      pageId: string,
      kind: PoolKind,
      opts?: { raw?: boolean },
    ): Promise<string | null>
    getEffectiveContentConfig?(pageId: string): Promise<EffectiveContentConfig>
    getEffectivePool?(pageId: string, kind: PoolKind): Promise<PoolDto | null>
    pickSequential?(poolId: string, seq: number): Promise<string | null>
    pickFromPool?(poolId: string): Promise<string | null>
  } & Partial<CommentResolverPools>
  resolvePageComments?: typeof resolvePageComments
  linkFormat?: {
    getRules(): Promise<LinkFormatRule[]>
  }
  media: Pick<MediaStore, 'insert' | 'findBySha256' | 'remove'>
  posts: {
    create(
      input: CreatePost & { sourceFilename?: string | null },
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
    if (filePath.endsWith('.inbox-part') || isCaption(filePath))
      return 'bỏ qua: file caption'
    const video = isVideo(filePath)
    if (
      parts[0] === '..' ||
      isAbsolute(rel) ||
      !(await lstat(filePath)).isFile()
    )
      return 'bỏ qua: không phải file trong thư mục nhập'
    if (video && (await hasLegacyCaption(filePath)))
      return 'bỏ qua: cặp video và caption cũ'
    const rootVideo = video && parts.length === 1
    const folder = parseFolderName(parts[0] ?? '')
    let candidates: PageDto[] = []
    let groupId: string | null = null
    if (!rootVideo) {
      if (parts.length < 2 || !folder)
        return record(filePath, 'bỏ qua: không nằm trong thư mục trang/nhóm')
      const pages = await deps.pages.list()
      if (folder.type === 'page')
        candidates = pages.filter((p) => p.id === folder.id)
      else {
        const group = (await deps.groups.list()).find(
          (g) => sanitizeName(g.name) === folder.name,
        )
        if (group) {
          groupId = group.id
          candidates = pages.filter((p) => p.groupId === group.id)
        }
      }
      candidates = candidates.filter((p) => p.status === 'active')
      if (!candidates.length)
        return record(
          filePath,
          'bỏ qua: không có trang hoạt động cho thư mục này',
        )
    }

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
    if (!video && (await deps.media.findBySha256(sha256)))
      return duplicate(filePath, resolve(settings.inboxDir))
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

    if (rootVideo && kind !== 'photos')
      return receiveVideo(filePath, '', kind, sha256, null, null)
    const pageId = await pickPage(candidates, filePath)
    if (!pageId) return await record(filePath, 'bỏ qua: không chọn được trang')

    const commentConfig = deps.pools.getEffectiveCommentConfig
      ? await deps.pools.getEffectiveCommentConfig(pageId)
      : null

    const skipFile = async (reason: string) => {
      const err = await park(
        filePath,
        resolve(settings.inboxDir),
        SKIPPED_DIR,
        basename(filePath),
      )
      return await record(
        filePath,
        `${reason}${err ? ` (không chuyển được file: ${err})` : ''}`,
      )
    }

    if (
      commentConfig &&
      (commentConfig.imageMode === 'stt' || commentConfig.mode === 'sequential')
    ) {
      const seq = extractSeqFromFilename(filePath)
      if (seq === null) {
        return skipFile('bỏ qua: không tìm thấy STT ở đầu tên tệp')
      }
      if (!commentConfig.pool) {
        return skipFile('bỏ qua: không tìm thấy STT (chưa gắn kho comment)')
      }
      if (deps.pools.getItemBySeq) {
        const commentItem = await deps.pools.getItemBySeq(
          commentConfig.pool.id,
          seq,
        )
        if (!commentItem) {
          return skipFile(
            `bỏ qua: không tìm thấy STT ${seq} trong kho "${commentConfig.pool.name}"`,
          )
        }
      }
    }

    if (kind !== 'photos')
      return receiveVideo(
        filePath,
        parts[0] ?? '',
        kind,
        sha256,
        pageId,
        groupId,
      )
    const contentConfig =
      (await deps.pools.getEffectiveContentConfig?.(pageId)) ?? null
    let prePickedSeqCaption: string | null = null
    if (contentConfig?.mode === 'sequential') {
      if (!contentConfig.pool) {
        return skipFile('bỏ qua: không tìm thấy STT (chưa gắn kho caption)')
      }
      const seq = extractSeqFromFilename(filePath)
      if (seq === null) {
        return skipFile('bỏ qua: không tìm thấy STT ở đầu tên tệp')
      }
      prePickedSeqCaption = deps.pools.pickSequential
        ? await deps.pools.pickSequential(contentConfig.pool.id, seq)
        : null
      if (prePickedSeqCaption === null) {
        return skipFile(
          `bỏ qua: không tìm thấy STT ${seq} trong kho "${contentConfig.pool.name}"`,
        )
      }
    }

    const relPath = newRelPath(mime)
    const dest = join(root, relPath)
    await moveFile(filePath, dest)
    let mediaId: string | undefined
    try {
      const row = await deps.media.insert({
        path: relPath,
        mime,
        size,
        kind: 'image',
        width: null,
        height: null,
        durationSec: null,
        sha256,
        source: 'inbox',
      })
      mediaId = row.id
      return await createPost({
        filePath,
        mediaId,
        pageId,
        kind,
        contentConfig,
        prePickedSeqCaption,
      })
    } catch (e) {
      if (mediaId) await deps.media.remove(mediaId).catch(() => {})
      const skipped = e instanceof MissingComment
      const sub = skipped ? SKIPPED_DIR : FAILED_DIR
      const err = await park(
        dest,
        resolve(settings.inboxDir),
        sub,
        basename(filePath),
      )
      return record(
        filePath,
        (skipped
          ? e.message
          : `lỗi: ${describeError(e)} (file chuyển sang ${sub})`) +
          (err ? ` ${err}` : ''),
      )
    }
  }

  async function completeImport(claim: Claim): Promise<string> {
    const { id, lease, sourcePath: filePath, sha256, pageId, groupId } = claim
    const imports = deps.imports
    const update = (patch: Parameters<VideoImportStore['update']>[2]) =>
      imports.update(id, lease, patch)
    let lost = false
    async function assertLease() {
      if (lost || !(await imports.renew(id, lease)))
        throw new Error('Lượt nhập đã chuyển sang worker khác')
    }
    const timer = setInterval(
      () =>
        void assertLease().catch(() => {
          lost = true
        }),
      30_000,
    )
    try {
      if (claim.postId) {
        await update({ stage: 'linked' })
        return 'đã nhập: bài đã tồn tại'
      }
      const dest = resolve(root, claim.path)
      if (!dest.startsWith(root + sep))
        throw new Error('Đường dẫn media không hợp lệ')
      let mediaId = claim.mediaId
      if (!mediaId) {
        if (await hasLegacyCaption(filePath))
          throw new Error('Phát hiện file caption cũ')
        await transferVideo(filePath, dest, sha256)
        const info = await readMp4Info(dest)
        mediaId = await imports.attachMedia(id, lease, {
          path: claim.path,
          mime: mimeFromPath(dest),
          size: (await stat(dest)).size,
          kind: 'video',
          width: info?.width ?? null,
          height: info?.height ?? null,
          durationSec: info?.durationSec ?? null,
          sha256,
          source: 'inbox',
        })
      } else if (
        !(await lstat(dest)).isFile() ||
        (await sha256Of(dest)) !== sha256
      ) {
        throw new Error('File media không còn nguyên vẹn')
      }
      let caption: SavedCaption
      if (claim.caption && claim.captionSource) {
        caption = {
          text: claim.caption,
          source: claim.captionSource,
          reason: claim.reason,
        }
      } else {
        caption = await captionFor(mediaId, claim.filename, deps.captionVideo)
        await update({
          stage: 'ready',
          caption: caption.text,
          captionSource: caption.source,
          reason: caption.reason,
        })
      }
      const source = caption.source === 'gemini' ? 'Gemini' : 'tên file'
      if (!pageId) {
        await update({ stage: 'stored' })
        return record(filePath, `đã nhập: lưu trong kho · ${source}`)
      }
      async function checkDestination() {
        const current = (await deps.pages.list()).find((p) => p.id === pageId)
        if (
          current?.status !== 'active' ||
          (groupId && groupId !== current.groupId)
        ) {
          throw new DestinationChanged()
        }
        await assertLease()
      }
      await checkDestination()
      const config =
        (await deps.pools.getEffectiveContentConfig?.(pageId)) ?? null
      const result = await createPost({
        filePath,
        mediaId,
        pageId,
        kind: claim.kind,
        caption,
        contentConfig: config,
        checkDestination,
      })
      await update({ stage: 'linked' })
      // Bản thả lại từ kho chỉ được đưa vào _trung sau khi đã có bài.
      if (
        claim.originalFolder === '' &&
        claim.folder &&
        (await sha256Of(filePath).catch(() => null)) === sha256
      ) {
        const err = await park(
          filePath,
          await inboxRoot(),
          DUPLICATE_DIR,
          claim.filename,
        )
        if (err) log(`Không chuyển được bản trùng: ${err}`)
      }
      return result
    } catch (err) {
      // Nếu giao dịch tạo bài đã commit thì tuyệt đối không tạo lần nữa.
      const current = await imports.lookup(sha256)
      if (current?.postId) {
        if (current.stage !== 'linked') await update({ stage: 'linked' })
        return record(filePath, 'đã nhập: đã liên kết bài')
      }
      const reason =
        err instanceof DestinationChanged
          ? 'Trang đã ngừng hoạt động hoặc không còn thuộc nhóm.'
          : current?.mediaId
            ? 'Không thể hoàn tất nhập video. Kiểm tra media và cấu hình trang.'
            : 'Không thể chuyển video vào kho. Kiểm tra file nguồn và ổ đĩa.'
      await update({ stage: 'failed', reason })
      log(`Lỗi nhập video: ${describeError(err)}`)
      return record(filePath, `lỗi: ${reason}`)
    } finally {
      clearInterval(timer)
    }
  }

  async function receiveVideo(
    filePath: string,
    folder: string,
    kind: 'video' | 'reel',
    sha256: string,
    pageId: string | null,
    groupId: string | null,
  ) {
    const claim = await deps.imports.claim({
      sourcePath: resolve(filePath),
      folder,
      filename: basename(filePath),
      kind,
      sha256,
      pageId,
      groupId,
      path: newRelPath(mimeFromPath(filePath)),
    })
    if (claim) return completeImport(claim)
    const other = await deps.imports.lookup(sha256)
    if (
      other &&
      other.stage !== 'linked' &&
      (other.stage !== 'stored' || pageId)
    ) {
      return record(
        filePath,
        'bỏ qua: video đang xử lý hoặc cần kiểm tra trong kho',
      )
    }
    return duplicate(filePath, await inboxRoot())
  }

  async function duplicate(filePath: string, dir: string) {
    const err = await park(filePath, dir, DUPLICATE_DIR, basename(filePath))
    return record(
      filePath,
      `bỏ qua: trùng nội dung với file đã nhập${err ? ` (không chuyển được file: ${err})` : ''}`,
    )
  }

  async function createPost({
    filePath,
    mediaId,
    pageId,
    kind,
    caption,
    contentConfig,
    prePickedSeqCaption,
    checkDestination,
  }: {
    filePath: string
    mediaId: string
    pageId: string
    kind: InboxKind
    caption?: SavedCaption
    contentConfig: EffectiveContentConfig | null
    prePickedSeqCaption?: string | null
    checkDestination?: () => Promise<void>
  }) {
    const settings = await deps.settings.get()
    const scheduledAt = await plan(pageId)
    const linkRules = deps.linkFormat ? await deps.linkFormat.getRules() : []
    const fromName = captionFromFilename(filePath, linkRules)

    let baseCaption = ''
    let content = ''
    const notes: string[] = []

    const pickLinkedLink = async (
      linkPoolId: string,
    ): Promise<string | null> => {
      if (!deps.pools.pickFromPool) return null
      const link = await deps.pools.pickFromPool(linkPoolId)
      if (link === null) {
        notes.push('kho link rỗng, đăng không kèm link')
      }
      return link
    }

    if (caption) {
      baseCaption = caption.text
      notes.push(`caption: ${caption.source}`)
      const link = contentConfig?.linkPool
        ? await pickLinkedLink(contentConfig.linkPool.id)
        : null
      content = composeCaptionWithLink(
        baseCaption,
        link,
        contentConfig?.mode === 'filename_link_inline',
      )
    } else if (contentConfig?.mode) {
      switch (contentConfig.mode) {
        case 'filename': {
          baseCaption = fromName
          content = baseCaption
          break
        }
        case 'filename_link':
        case 'filename_link_inline': {
          baseCaption = fromName
          const inline = contentConfig.mode === 'filename_link_inline'
          const link = contentConfig.linkPool
            ? await pickLinkedLink(contentConfig.linkPool.id)
            : null
          content = composeCaptionWithLink(baseCaption, link, inline)
          break
        }
        case 'random': {
          const picked =
            contentConfig.pool && deps.pools.pickFromPool
              ? await deps.pools.pickFromPool(contentConfig.pool.id)
              : await deps.pools.pick(pageId, 'caption')
          baseCaption = picked ?? fromName
          const link = contentConfig.linkPool
            ? await pickLinkedLink(contentConfig.linkPool.id)
            : null
          content = composeCaptionWithLink(baseCaption, link, false)
          break
        }
        case 'sequential': {
          baseCaption = prePickedSeqCaption ?? ''
          const link = contentConfig.linkPool
            ? await pickLinkedLink(contentConfig.linkPool.id)
            : null
          content = composeCaptionWithLink(baseCaption, link, false)
          break
        }
      }
    } else {
      baseCaption =
        settings.inboxCaptionSource === 'empty'
          ? ''
          : settings.inboxCaptionSource === 'filename'
            ? fromName
            : ((await deps.pools.pick(pageId, 'caption')) ?? fromName)
      content = baseCaption
    }

    const sourceFilename = basename(filePath)
    const useResolver =
      Boolean(deps.resolvePageComments) || isCommentResolverPools(deps.pools)
    let renderedComments: ResolvedCommentItem[] = []
    let comment: string | null = null

    if (useResolver) {
      const resolver = deps.resolvePageComments ?? resolvePageComments
      const resolved = await resolver(
        { pools: deps.pools as CommentResolverPools },
        pageId,
        {
          baseCaption,
          sourceFilename,
          linkRules,
          now: now(),
          consume: true,
          rng,
        },
      )
      if (resolved.skippedReason) {
        const reason =
          resolved.skippedReason === 'missing_seq'
            ? 'bỏ qua: không tìm thấy STT ở đầu tên tệp'
            : 'bỏ qua: không tìm thấy STT trong kho comment'
        throw new MissingComment(reason)
      }
      for (const w of resolved.warnings) {
        notes.push(w)
      }
      renderedComments = resolved.comments
      comment = renderedComments[0]?.text ?? null
    } else {
      const rawComment = await deps.pools.pick(pageId, 'comment', {
        raw: true,
      })
      if (rawComment !== null) {
        let commentLink: string | undefined
        if (hasUnescapedLinkPlaceholder(rawComment)) {
          const commentPool = deps.pools.getEffectivePool
            ? await deps.pools.getEffectivePool(pageId, 'comment')
            : null
          const pickedCommentLink =
            commentPool?.linkedLinkPoolId && deps.pools.pickFromPool
              ? await deps.pools.pickFromPool(commentPool.linkedLinkPoolId)
              : await deps.pools.pick(pageId, 'link')
          if (pickedCommentLink === null) {
            notes.push('kho link comment rỗng')
          } else {
            commentLink = pickedCommentLink
          }
        }
        comment = renderSpintax(rawComment, rng, {
          now: now(),
          caption: baseCaption,
          link: commentLink,
        })
        renderedComments = [{ text: comment, mediaId: null, mediaUrl: null }]
      }
    }

    await checkDestination?.()
    const draft = scheduledAt === null
    await deps.posts.create(
      {
        kind,
        content,
        mediaIds: [mediaId],
        pageIds: [pageId],
        schedule: draft ? { mode: 'now' } : { mode: 'slots' },
        sourceFilename,
        targets: [
          {
            pageId,
            scheduledAt: (scheduledAt ?? now()).toISOString(),
            renderedContent: content,
            renderedComment: comment,
            ...(renderedComments.length > 0 ? { renderedComments } : {}),
          },
        ],
      },
      draft ? { draft: true } : undefined,
    )
    const baseResult = draft
      ? 'đã nhập: bản nháp (trang chưa có quy tắc)'
      : 'đã nhập: đã hẹn lịch'
    return await record(
      filePath,
      notes.length > 0 ? `${baseResult} (${notes.join('; ')})` : baseResult,
    )
  }

  async function scan(dir: string) {
    const folders: InboxOverview['folders'] = []
    const pending: string[] = []
    const legacyFiles: string[] = []
    async function collect(
      name: string,
      pageOrGroup: 'page' | 'group' | 'root',
      files: string[],
    ) {
      const before = pending.length
      for (const file of files) {
        if (file.endsWith('.inbox-part') || isCaption(file)) continue
        if (isVideo(file) && (await hasLegacyCaption(file)))
          legacyFiles.push(file)
        else pending.push(file)
      }
      folders.push({ name, pageOrGroup, pendingFiles: pending.length - before })
    }
    const rootFiles: string[] = []
    for (const entry of await readdir(dir, { withFileTypes: true }).catch(
      () => [],
    )) {
      const path = join(dir, entry.name)
      if (entry.isFile() && isVideo(path)) rootFiles.push(path)
      const parsed = entry.isDirectory() ? parseFolderName(entry.name) : null
      if (parsed) await collect(entry.name, parsed.type, await listFiles(path))
    }
    if (rootFiles.length) await collect('Thư mục gốc', 'root', rootFiles)
    return { folders, pending, legacyFiles }
  }

  return {
    async videos(filters: VideoFilters) {
      if (!deps.listVideos) throw new Error('Kho video chưa được kết nối')
      return deps.listVideos(filters)
    },
    async resume() {
      for (
        let claim = await deps.imports.resumeExpired();
        claim;
        claim = await deps.imports.resumeExpired()
      ) {
        await completeImport(claim)
      }
    },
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

    /** Video chưa có caption ở gốc và các file chờ nhập của trang/nhóm. */
    async pendingFiles(): Promise<string[]> {
      return (await scan(await inboxRoot())).pending
    },

    async overview(): Promise<InboxOverview> {
      const dir = await inboxRoot()
      const { folders, legacyFiles } = await scan(dir)
      return { dir, folders, legacyFiles, recent: await deps.recent.list() }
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
