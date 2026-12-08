import type { PostKind } from '@tap/shared'

export type PublishInput = {
  pageId: string
  pageToken: string
  kind: PostKind
  content: string
  linkUrl?: string
  media: { path: string; mime: string }[]
}

export type PublishResult = {
  fbPostId: string
  permalink: string | null
  commentObjectId: string
}

export type PublishOpts = {
  sleep?: (ms: number) => Promise<void>
  now?: () => number
}
