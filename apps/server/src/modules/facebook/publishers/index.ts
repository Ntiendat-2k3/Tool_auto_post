import type { GraphClient } from '../graph-client'
import { publishFeed } from './publish-feed'
import { publishPhotos } from './publish-photos'
import { publishReel } from './publish-reel'
import { publishVideo } from './publish-video'
import type { PublishInput, PublishOpts, PublishResult } from './types'

export { type PostCommentInput, postComment } from './post-comment'
export { PublishError } from './publish-error'
export {
  deleteScheduled,
  FB_COMMENT_DELAY_MS,
  FB_CONFIRM_DELAY_MS,
  FB_SCHEDULE_MAX_DAYS,
  FB_SCHEDULE_MIN_LEAD_MS,
  ScheduleWindowError,
  scheduleOnFb,
  UnsupportedScheduleError,
  updateScheduled,
} from './schedule-on-fb'
export type { PublishInput, PublishOpts, PublishResult } from './types'

export function publish(
  graph: GraphClient,
  input: PublishInput,
  opts?: PublishOpts,
): Promise<PublishResult> {
  switch (input.kind) {
    case 'text':
    case 'link':
      return publishFeed(graph, input)
    case 'photos':
      return publishPhotos(graph, input)
    case 'video':
      return publishVideo(graph, input)
    case 'reel':
      return publishReel(graph, input, opts)
  }
}

export { fetchPageAbout, updatePageAbout } from './page-bio'
