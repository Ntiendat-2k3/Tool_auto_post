import { stat } from 'node:fs/promises'
import type { GraphClient } from '../graph-client'
import { GraphError } from '../graph-error'
import { firstMedia, readBlob, videoPermalink } from './helpers'
import { inPhase, PublishError } from './publish-error'
import {
  type PublishInput,
  type PublishOpts,
  type PublishResult,
  UPLOAD_TIMEOUT_MS,
} from './types'

const POLL_INTERVAL_MS = 5_000
const POLL_MAX_MS = 10 * 60_000

type ReelStatus = {
  status?: {
    video_status?: string
    processing_phase?: { status?: string }
  }
}

async function pollUntilDone(
  graph: GraphClient,
  videoId: string,
  token: string,
  sleep: (ms: number) => Promise<void>,
  now: () => number,
): Promise<void> {
  const deadline = now() + POLL_MAX_MS
  while (now() < deadline) {
    await sleep(POLL_INTERVAL_MS)
    try {
      const r = await graph.get<ReelStatus>(
        `/${videoId}`,
        { fields: 'status' },
        token,
      )
      const s = r.status?.video_status
      if (s === 'ready') return
      if (
        s === 'error' ||
        s === 'upload_failed' ||
        s === 'expired' ||
        r.status?.processing_phase?.status === 'error'
      )
        return
    } catch {
      // Lỗi thăm dò không làm hỏng target: bài đã được gửi lên.
      return
    }
  }
}

export async function publishReel(
  graph: GraphClient,
  input: PublishInput,
  opts: PublishOpts = {},
): Promise<PublishResult> {
  const sleep = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)))
  const now = opts.now ?? Date.now
  const { pageId, pageToken } = input

  const videoId = await inPhase('prepare', async () => {
    const path = firstMedia(input)
    let size: number
    let blob: Blob
    try {
      size = (await stat(path)).size
      blob = await readBlob(path)
    } catch (e) {
      if (e instanceof PublishError) throw e
      throw new GraphError('other', e instanceof Error ? e.message : String(e))
    }
    const start = await graph.post<{ video_id: string; upload_url: string }>(
      `/${pageId}/video_reels`,
      { upload_phase: 'start' },
      pageToken,
    )
    await graph.postRaw(
      start.upload_url,
      blob,
      {
        Authorization: `OAuth ${pageToken}`,
        offset: '0',
        file_size: String(size),
      },
      { timeoutMs: UPLOAD_TIMEOUT_MS },
    )
    return start.video_id
  })

  // Hẹn giờ (chế độ Facebook tự đăng): video_state SCHEDULED + scheduled_publish_time.
  const finish: Record<string, string> =
    opts.scheduledPublishTime === undefined
      ? { video_state: 'PUBLISHED' }
      : {
          video_state: 'SCHEDULED',
          scheduled_publish_time: String(opts.scheduledPublishTime),
        }
  opts.beforeFinish?.()
  await inPhase('final', () =>
    graph.post(
      `/${pageId}/video_reels`,
      {
        upload_phase: 'finish',
        video_id: videoId,
        ...finish,
        description: input.content,
      },
      pageToken,
    ),
  )

  if (opts.scheduledPublishTime === undefined)
    await pollUntilDone(graph, videoId, pageToken, sleep, now)

  return {
    fbPostId: videoId,
    permalink: videoPermalink(videoId),
    commentObjectId: videoId,
  }
}
