import type { CommentDraftItem, RenderedCommentItem } from '@tap/shared'
import { and, between, desc, eq, inArray, isNull, sql } from 'drizzle-orm'
import type { createDb } from '../../db/client'
import { media, posts, postTargetComments, postTargets } from '../../db/schema'
import { HttpError } from '../../lib/http-error'

export type MediaInfo = {
  id: string
  kind: 'image' | 'video'
  postId: string | null
  deletedAt?: Date | null
}

export type NewPost = {
  kind: 'text' | 'link' | 'photos' | 'video' | 'reel'
  content: string
  linkUrl: string | null
  firstComment: string | null
  comments?: CommentDraftItem[] | null
  sourceFilename?: string | null
}

export type NewTarget = {
  pageId: string
  scheduledAt: Date
  renderedContent: string
  renderedComment: string | null
  renderedComments?: RenderedCommentItem[]
  /** Mặc định `queued`; thư mục nhập dùng `draft` khi trang chưa có quy tắc. */
  status?: 'queued' | 'draft'
}

export type PostsRepository = {
  getMedia(ids: string[]): Promise<MediaInfo[]>
  /**
   * Các lần cùng một video (theo sha256) đã lên lịch hoặc đã đăng, mới nhất
   * trước. `at` = giờ đăng thật, hoặc giờ hẹn nếu chưa đăng.
   */
  sameVideoHistory?(sha256: string): Promise<{ pageId: string; at: Date }[]>
  /** scheduledAt của các target queued/publishing, theo trang. */
  busyByPage(pageIds: string[]): Promise<Record<string, Date[]>>
  /**
   * Bài của mọi trang trong [from, to]: giờ hẹn của target queued/publishing/
   * scheduled_on_fb và giờ đăng thật của target published.
   */
  busyAll(from: Date, to: Date): Promise<{ pageId: string; at: Date }[]>
  /** Một transaction: insert post, gắn media theo thứ tự, insert targets. */
  createWithTargets(input: {
    post: NewPost
    mediaIds: string[]
    targets: NewTarget[]
  }): Promise<{
    postId: string
    targets: { id: string; pageId: string; scheduledAt: Date }[]
  }>
}

export type PostContent = {
  content: string
  firstComment: string | null
  linkUrl?: string | null
  comments?: CommentDraftItem[] | null
  sourceFilename?: string | null
}

export type PostLookup = {
  get(id: string): Promise<PostContent | null>
  getMedia?(ids: string[]): Promise<MediaInfo[]>
}

export function createPostsRepository(
  db: ReturnType<typeof createDb>['db'],
): PostsRepository & PostLookup {
  return {
    async getMedia(ids) {
      const validIds = [...new Set(ids)].filter((id) => UUID.test(id))
      if (validIds.length === 0) return []
      return db
        .select({
          id: media.id,
          kind: media.kind,
          postId: media.postId,
          deletedAt: media.deletedAt,
        })
        .from(media)
        .where(inArray(media.id, validIds))
    },

    async sameVideoHistory(sha256) {
      const at = sql<Date>`coalesce(${postTargets.publishedAt}, ${postTargets.scheduledAt})`
      return db
        .selectDistinct({ pageId: postTargets.pageId, at })
        .from(postTargets)
        .innerJoin(media, eq(media.postId, postTargets.postId))
        .where(
          and(
            eq(media.sha256, sha256),
            inArray(postTargets.status, [
              'queued',
              'publishing',
              'scheduled_on_fb',
              'published',
            ]),
          ),
        )
        .orderBy(desc(at))
        .limit(50)
        .then((rows) =>
          rows.map((r) => ({ pageId: r.pageId, at: new Date(r.at) })),
        )
    },

    async busyAll(from, to) {
      const pending = await db
        .select({ pageId: postTargets.pageId, at: postTargets.scheduledAt })
        .from(postTargets)
        .where(
          and(
            inArray(postTargets.status, [
              'queued',
              'publishing',
              'scheduled_on_fb',
            ]),
            between(postTargets.scheduledAt, from, to),
          ),
        )
      const done = await db
        .select({ pageId: postTargets.pageId, at: postTargets.publishedAt })
        .from(postTargets)
        .where(
          and(
            eq(postTargets.status, 'published'),
            between(postTargets.publishedAt, from, to),
          ),
        )
      return [
        ...pending,
        ...done.flatMap((r) => (r.at ? [{ pageId: r.pageId, at: r.at }] : [])),
      ]
    },

    async busyByPage(pageIds) {
      const out: Record<string, Date[]> = {}
      if (pageIds.length === 0) return out
      const rows = await db
        .select({ pageId: postTargets.pageId, at: postTargets.scheduledAt })
        .from(postTargets)
        .where(
          and(
            inArray(postTargets.pageId, pageIds),
            inArray(postTargets.status, [
              'queued',
              'publishing',
              'scheduled_on_fb',
            ]),
          ),
        )
      for (const r of rows) {
        const list = out[r.pageId] ?? []
        list.push(r.at)
        out[r.pageId] = list
      }
      return out
    },

    async createWithTargets({ post, mediaIds, targets }) {
      return db.transaction(async (tx) => {
        const [p] = await tx
          .insert(posts)
          .values({
            kind: post.kind,
            content: post.content,
            linkUrl: post.linkUrl,
            firstComment: post.firstComment,
            comments: post.comments ?? null,
            sourceFilename: post.sourceFilename ?? null,
          })
          .returning({ id: posts.id })
        if (!p) throw new Error('Không lưu được bài')
        for (const [i, id] of mediaIds.entries()) {
          const linked = await tx
            .update(media)
            .set({ postId: p.id, order: i })
            .where(and(eq(media.id, id), isNull(media.postId)))
            .returning({ id: media.id })
          if (linked.length !== 1) {
            throw new HttpError(
              400,
              'invalid_input',
              'Media đã được dùng cho bài khác',
            )
          }
        }
        const rows = await tx
          .insert(postTargets)
          .values(
            targets.map((t) => {
              const hasExplicitComments = Boolean(
                t.renderedComments && t.renderedComments.length > 0,
              )
              return {
                postId: p.id,
                pageId: t.pageId,
                scheduledAt: t.scheduledAt,
                originalScheduledAt: t.scheduledAt,
                renderedContent: t.renderedContent,
                renderedComment: hasExplicitComments
                  ? (t.renderedComments?.[0]?.text ?? null)
                  : (t.renderedComment ?? null),
                status: t.status ?? ('queued' as const),
              }
            }),
          )
          .returning({
            id: postTargets.id,
            pageId: postTargets.pageId,
            scheduledAt: postTargets.scheduledAt,
          })

        const commentRows: Array<{
          targetId: string
          orderIndex: number
          text: string
          mediaId: string | null
          status: 'pending'
        }> = []
        for (const [idx, t] of targets.entries()) {
          const targetRow = rows[idx]
          if (!targetRow) continue
          const hasExplicitComments = Boolean(
            t.renderedComments && t.renderedComments.length > 0,
          )
          const items = hasExplicitComments
            ? (t.renderedComments ?? [])
            : t.renderedComment && t.renderedComment.trim() !== ''
              ? [{ text: t.renderedComment, mediaId: null }]
              : []
          for (const [orderIndex, item] of items.entries()) {
            commentRows.push({
              targetId: targetRow.id,
              orderIndex,
              text: item.text,
              mediaId: item.mediaId ?? null,
              status: 'pending',
            })
          }
        }
        if (commentRows.length > 0) {
          await tx.insert(postTargetComments).values(commentRows)
        }

        return { postId: p.id, targets: rows }
      })
    },

    async get(id) {
      if (!UUID.test(id)) return null
      const rows = await db
        .select({
          content: posts.content,
          firstComment: posts.firstComment,
          linkUrl: posts.linkUrl,
          comments: posts.comments,
          sourceFilename: posts.sourceFilename,
        })
        .from(posts)
        .where(eq(posts.id, id))
      return rows[0] ?? null
    },
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
