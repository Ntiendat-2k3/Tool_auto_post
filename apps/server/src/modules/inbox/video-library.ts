import { lstat } from 'node:fs/promises'
import { basename, extname } from 'node:path'
import { HttpError } from '../../lib/http-error'
import type { MediaService } from '../media/media.service'
import type { CaptionAiService } from '../pools/caption-ai.service'
import { mimeFromPath } from './classify-file'

export const isVideo = (path: string) => mimeFromPath(path).startsWith('video/')

export async function hasLegacyCaption(path: string) {
  try {
    await lstat(`${path}.txt`)
    return true
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return false
    throw e
  }
}

const BASE_PROMPT =
  'Viết lại ý chính bằng lời mới, ngắn gọn và tự nhiên. Không chép nguyên lời thoại hay chữ trong video.'

/** Thêm caption cũ của cùng video để Gemini viết câu mở đầu và cách diễn đạt khác. */
export function captionPrompt(avoid: string[]): string {
  if (!avoid.length) return BASE_PROMPT
  const old = avoid
    .slice(0, 3)
    .map((c, i) => `(${i + 1}) ${c.replace(/\s+/g, ' ').slice(0, 180)}`)
    .join('\n')
  return `${BASE_PROMPT}\nVideo này đã đăng với các caption dưới đây. Viết caption mới có câu mở đầu, góc nhìn và cách diễn đạt khác hẳn, không lặp câu:\n${old}`.slice(
    0,
    1000,
  )
}

/** `guideOf` trả skill.md của trang để Gemini viết đúng giọng trang đó. */
export function videoCaptioner(
  ai: Pick<CaptionAiService, 'generateVideo'>,
  media: Pick<MediaService, 'openFile'>,
  guideOf?: (pageId: string) => Promise<string | null>,
) {
  return async (mediaId: string, avoid: string[] = [], pageId?: string) => {
    const pageGuide = pageId && guideOf ? await guideOf(pageId) : null
    return (
      await ai.generateVideo(
        {
          mediaId,
          prompt: captionPrompt(avoid),
          generateHashtags: false,
          ...(pageGuide ? { pageGuide } : {}),
        },
        media,
      )
    ).text
  }
}
export type SavedCaption = {
  text: string
  source: 'gemini' | 'filename' | 'manual'
  reason: string | null
}
export async function captionFor(
  mediaId: string,
  filename: string,
  generate: (id: string) => Promise<string>,
): Promise<SavedCaption> {
  let reason = 'Gemini không trả về caption hợp lệ.'
  try {
    const text = (await generate(mediaId)).trim()
    if (text && text.length <= 2200)
      return { text, source: 'gemini', reason: null }
  } catch (err) {
    reason =
      err instanceof HttpError &&
      [
        'gemini_not_configured',
        'gemini_model_unavailable',
        'gemini_request_failed',
        'gemini_invalid_response',
        'invalid_video',
        'video_processing_failed',
      ].includes(err.code)
        ? err.message
        : 'Gemini không xử lý được video.'
  }
  return {
    text: basename(filename, extname(filename)),
    source: 'filename',
    reason,
  }
}
