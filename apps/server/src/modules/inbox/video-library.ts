import { lstat } from 'node:fs/promises'
import { basename, extname } from 'node:path'
import type { MediaService } from '../media/media.service'
import type { CaptionAiService } from '../pools/caption-ai.service'
import { mimeFromPath } from './classify-file'

export const isCaption = (path: string) => /\.(mp4|mov)\.txt$/i.test(path)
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

export function videoCaptioner(
  ai: Pick<CaptionAiService, 'generateVideo'>,
  media: Pick<MediaService, 'openFile'>,
) {
  return async (mediaId: string) =>
    (
      await ai.generateVideo(
        {
          mediaId,
          prompt:
            'Viết lại ý chính bằng lời mới, ngắn gọn và tự nhiên. Không chép nguyên lời thoại hay chữ trong video.',
          generateHashtags: false,
        },
        media,
      )
    ).text
}
export type SavedCaption = {
  text: string
  source: 'gemini' | 'filename'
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
      err instanceof Error &&
      'code' in err &&
      err.code === 'gemini_not_configured'
        ? 'Chưa cấu hình khóa Gemini.'
        : 'Gemini không xử lý được video.'
  }
  return {
    text: basename(filename, extname(filename)),
    source: 'filename',
    reason,
  }
}
