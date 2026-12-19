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
  type VideoCaptionResult,
  type VideoFilters,
  type VideoList,
} from '@tap/shared'
import { describeError } from '../../lib/describe-error'
import { HttpError } from '../../lib/http-error'
import { checkMedia, extForMime } from '../media/media-rules'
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
  isVideo,
  type SavedCaption,
} from './video-library'
import { sha256Of, transferVideo } from './video-transfer'

class MissingComment extends Error {}
class DestinationChanged extends Error {}
const TZ = 'Asia/Ho_Chi_Minh'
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
  removeVideos?: (
    ids: string[],
  ) => Promise<{ removed: number; skipped: number }>
  /** `avoid` = caption đã viết cho các lần nhập trước của cùng video. */
  captionVideo: (mediaId: string, avoid?: string[]) => Promise<string>
  /** Sửa nội dung và xếp lịch bài nháp khi video có caption mới. */
  targets?: {
    update(
      id: string,
      patch: { renderedContent: string },
    ): Promise<{ status: string }>
    schedule(id: string): Promise<{ scheduledAt: string }>
  }
  settings: {
    get(): Promise<
      Pick<SettingsResponse, 'inboxDir'> &
        Partial<Pick<SettingsResponse, 'repostCooldownDays'>>
    >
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
    pickFromPool?(poolId: string): Promise<string | null>
  } & Partial<CommentResolverPools>
  resolvePageComments?: typeof resolvePageComments
  linkFormat?: {
    getRules(): Promise<LinkFormatRule[]>
  }
  posts: {
    create(
      input: CreatePost & { sourceFilename?: string | null },
      opts?: { draft?: boolean },
    ): Promise<{ postId: string; targetIds: string[] }>
    busyByPage(pageIds: string[]): Promise<Record<string, Date[]>>
    /** Các lần cùng video (theo sha256) đã hẹn hoặc đã đăng. */
    sameVideoHistory?(sha256: string): Promise<{ pageId: string; at: Date }[]>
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

  /** Lệch giờ ngẫu nhiên 0–12 phút để giờ đăng không đều tăm tắp như máy. */
  const JITTER_MINUTES = 12

  async function plan(
    pageId: string,
    notBefore: Date | null = null,
  ): Promise<Date | null> {
    const rule = await deps.rules.getEffectiveRule(pageId)
    if (!rule) return null
    const from =
      notBefore && notBefore.getTime() > now().getTime() ? notBefore : now()
    const busy = (await deps.posts.busyByPage([pageId]))[pageId] ?? []
    const last = busy.length
      ? new Date(Math.max(...busy.map((d) => d.getTime())))
      : null
    const [planned] = planSchedule({
      mode: 'rule',
      pageIds: [pageId],
      now: from,
      spacing: { minMinutes: 0, maxMinutes: 0 },
      slotsByPage: {},
      rulesByPage: { [pageId]: rule },
      lastByPage: { [pageId]: last },
      busyByPage: { [pageId]: busy },
      rng,
    })
    if (!planned) return null
    const jitter = Math.floor(rng() * (JITTER_MINUTES + 1)) * 60_000
    return new Date(planned.scheduledAt.getTime() + jitter)
  }

  /** Lịch sử đăng cùng video; thiếu dữ liệu thì coi như chưa đăng lần nào. */
  async function historyOf(sha256: string) {
    return deps.posts.sameVideoHistory
      ? await deps.posts.sameVideoHistory(sha256)
      : []
  }

  async function ingestFile(filePath: string): Promise<string> {
    const settings = await deps.settings.get()
    const rel = relative(resolve(settings.inboxDir), resolve(filePath))
    const parts = rel.split(sep)
    if (!isVideo(filePath)) return 'bỏ qua: chỉ nhận video MP4 hoặc MOV'
    if (
      parts[0] === '..' ||
      isAbsolute(rel) ||
      !(await lstat(filePath)).isFile()
    )
      return 'bỏ qua: không phải file trong thư mục nhập'
    if (await hasLegacyCaption(filePath))
      return 'bỏ qua: cặp video và caption cũ'
    const rootVideo = parts.length === 1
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
    const info = await readMp4Info(filePath)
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

    const size = (await stat(filePath)).size
    const check = checkMedia({ mime, size, info }, kind)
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

    const sha256 = await sha256Of(filePath)
    if (rootVideo) return receiveVideo(filePath, '', kind, sha256, null, null)
    const postedOn = new Set((await historyOf(sha256)).map((h) => h.pageId))
    const fresh = candidates.filter((p) => !postedOn.has(p.id))
    const pageId = await pickPage(fresh.length ? fresh : candidates, filePath)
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

    return receiveVideo(filePath, parts[0] ?? '', kind, sha256, pageId, groupId)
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
        const avoid = (await deps.imports.previousCaptions?.(sha256, 3)) ?? []
        caption = await captionFor(mediaId, claim.filename, (mid) =>
          deps.captionVideo(mid, avoid),
        )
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
        sha256,
        fromGroup: groupId !== null,
        caption,
        contentConfig: config,
        checkDestination,
      })
      await update({ stage: 'linked' })
      return result
    } catch (err) {
      // Nếu giao dịch tạo bài đã commit thì tuyệt đối không tạo lần nữa.
      const current = await imports.lookup(id)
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
    return 'bỏ qua: file đang được chuyển vào kho'
  }

  async function createPost({
    filePath,
    mediaId,
    pageId,
    kind,
    sha256,
    fromGroup,
    caption,
    contentConfig,
    checkDestination,
  }: {
    filePath: string
    mediaId: string
    pageId: string
    kind: InboxKind
    sha256: string
    /** Thả vào thư mục nhóm: tool tự chọn trang nên mới giãn cách giữa các trang. */
    fromGroup: boolean
    caption: SavedCaption
    contentConfig: EffectiveContentConfig | null
    checkDestination: () => Promise<void>
  }) {
    const needsAiCaption = caption.source !== 'gemini'
    const history = await historyOf(sha256)
    const repeatOnPage = history.some((h) => h.pageId === pageId)
    const cooldownDays = (await deps.settings.get()).repostCooldownDays ?? 0
    const latest = history[0]?.at ?? null
    // Thư mục một trang là người dùng tự chọn trang nên không lùi lịch.
    const notBefore =
      fromGroup && latest && cooldownDays > 0
        ? new Date(latest.getTime() + cooldownDays * 86_400_000)
        : null
    const scheduledAt =
      needsAiCaption || repeatOnPage ? null : await plan(pageId, notBefore)
    const linkRules = deps.linkFormat ? await deps.linkFormat.getRules() : []
    const baseCaption = caption.text
    const notes = [`caption: ${caption.source}`]
    if (notBefore && !repeatOnPage && !needsAiCaption)
      notes.push(`giãn cách ${cooldownDays} ngày sau lần đăng trước`)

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

    const link = contentConfig?.linkPool
      ? await pickLinkedLink(contentConfig.linkPool.id)
      : null
    const content = composeCaptionWithLink(
      baseCaption,
      link,
      contentConfig?.mode === 'filename_link_inline',
    )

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

    await checkDestination()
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
    const baseResult = needsAiCaption
      ? 'đã nhập: bản nháp (chưa có caption AI)'
      : repeatOnPage
        ? 'đã nhập: bản nháp (video đã đăng ở trang này, không tự đăng lại)'
        : draft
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
        if (!isVideo(file)) continue
        if (await hasLegacyCaption(file)) legacyFiles.push(file)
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

  /**
   * Ghi caption mới cho video, thay caption cũ trong bài (giữ link, hashtag đã
   * ghép), rồi xếp lịch nếu bài đang là nháp. Trang chưa có quy tắc thì để nháp.
   */
  async function applyCaption(
    videoId: string,
    text: string,
    source: 'gemini' | 'manual',
  ): Promise<VideoCaptionResult> {
    const video = await findVideo(videoId)
    if (!(await deps.imports.setCaption(videoId, text, source)))
      throw new HttpError(
        409,
        'video_busy',
        'Video đang xử lý hoặc đã bị xóa khỏi kho.',
      )
    if (!video.targetId || !deps.targets)
      return { caption: text, scheduledAt: null, note: null }
    const old = video.caption ?? ''
    const current = video.renderedContent ?? old
    const content =
      old && current.includes(old) ? current.replace(old, () => text) : text
    const { status } = await deps.targets.update(video.targetId, {
      renderedContent: content,
    })
    if (status !== 'draft')
      return { caption: text, scheduledAt: null, note: null }
    try {
      const { scheduledAt } = await deps.targets.schedule(video.targetId)
      return { caption: text, scheduledAt, note: null }
    } catch (e) {
      if (e instanceof HttpError && e.status === 400)
        return { caption: text, scheduledAt: null, note: e.message }
      throw e
    }
  }

  async function findVideo(id: string) {
    if (!deps.listVideos) throw new Error('Kho video chưa được kết nối')
    const [video] = (await deps.listVideos({ id, page: 1 })).items
    if (!video || video.captionSource === 'legacy')
      throw new HttpError(404, 'not_found', 'Không tìm thấy video trong kho')
    if (['publishing', 'published'].includes(video.status))
      throw new HttpError(
        409,
        'video_published',
        'Bài của video này đã đăng, không đổi được caption.',
      )
    return video
  }

  return {
    async updateCaption(id: string, text: string) {
      return applyCaption(id, text, 'manual')
    },
    async regenerateCaption(id: string) {
      const video = await findVideo(id)
      if (!video.mediaId || !video.available)
        throw new HttpError(
          409,
          'video_missing',
          'File video đã được dọn, không gửi được cho Gemini.',
        )
      const text = (await deps.captionVideo(video.mediaId)).trim()
      return applyCaption(id, text, 'gemini')
    },
    async removeVideos(ids: string[]) {
      if (!deps.removeVideos) throw new Error('Kho video chưa được kết nối')
      return deps.removeVideos(ids)
    },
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
