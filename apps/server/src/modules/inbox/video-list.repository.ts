import {
  VIDEO_PAGE_SIZE,
  type VideoFilters,
  type VideoList,
  videoListSchema,
} from '@tap/shared'
import {
  and,
  eq,
  inArray,
  isNotNull,
  isNull,
  notExists,
  sql,
} from 'drizzle-orm'
import type { createDb } from '../../db/client'
import { media, pages, posts, postTargets, videoImports } from '../../db/schema'

type Db = ReturnType<typeof createDb>['db']

// Video cũ chỉ có media. Xóa khỏi danh sách không làm mất file của bài liên kết.
export async function removeLibraryVideos(db: Db, videoIds: string[]) {
  const ids = [...new Set(videoIds)]
  return db.transaction(async (tx) => {
    const now = new Date()
    const imports = await tx
      .update(videoImports)
      .set({ removedAt: now })
      .where(
        and(
          inArray(videoImports.id, ids),
          isNull(videoImports.removedAt),
          inArray(videoImports.stage, ['stored', 'linked', 'failed']),
        ),
      )
      .returning({ id: videoImports.id })
    const legacy = await tx
      .update(media)
      .set({ removedFromLibraryAt: now })
      .where(
        and(
          inArray(media.id, ids),
          isNull(media.removedFromLibraryAt),
          eq(media.kind, 'video'),
          eq(media.source, 'inbox'),
          isNotNull(media.postId),
          notExists(
            tx
              .select({ id: videoImports.id })
              .from(videoImports)
              .where(eq(videoImports.mediaId, media.id)),
          ),
        ),
      )
      .returning({ id: media.id })
    const removed = imports.length + legacy.length
    return { removed, skipped: ids.length - removed }
  })
}

export function createVideoListRepository(db: Db) {
  return async function videos(filters: VideoFilters): Promise<VideoList> {
    const { id, q, pageId, group, page } = filters
    const matches = and(
      id ? sql`id = ${id}` : undefined,
      q
        ? sql`(strpos(lower(filename), lower(${q})) > 0
        or strpos(lower(caption), lower(${q})) > 0)`
        : undefined,
      pageId ? sql`"pageId" = ${pageId}` : undefined,
    )

    // FULL JOIN giữ cả lần nhập chưa gắn media và video inbox cũ chưa có
    // bản ghi nhập. Đọc trang, số liệu và lịch sử thư mục cùng một snapshot.
    const { rows } = await db.execute<VideoList>(sql`
      with cards as (
        select coalesce(v.id, m.id) as id, m.id as "mediaId",
          m.path is not null and m.deleted_at is null as available,
          coalesce(nullif(split_part(replace(coalesce(v.filename, p.source_filename),
            chr(92), '/'), '/', -1), ''), 'Video') as filename,
          case when v.id is null then 'Đã nhập trước đây'
            when v.folder = '' then 'Thư mục gốc' else v.folder end as folder,
          pg.id as "pageId", pg.name as "pageName",
          case when v.id is null then coalesce(t.rendered_content, p.content)
            else v.caption end as caption,
          case when v.id is null then 'legacy' else v.caption_source end as "captionSource",
          case when t.status = 'failed' then 'Đăng bài thất bại.'
            when t.status = 'missed' then 'Đã lỡ lịch đăng.'
            when t.id is null and v.stage = 'linked' then 'Không tìm thấy bài đã liên kết.'
            else v.reason end as reason,
          coalesce(t.status, case when v.stage in ('failed', 'linked') or v.id is null
            then 'import_failed' else v.stage end) as status,
          case when t.removed_from_queue_at is null then t.id end as "targetId", t.rendered_content as "renderedContent",
          case when t.status <> 'draft' and (t.removed_from_queue_at is null or t.status = 'published') then t.scheduled_at end as "scheduledAt",
          m.duration_sec as "durationSec", coalesce(v.created_at, m.created_at) as "createdAt"
        from ${videoImports} v
        full join ${media} m on m.id = v.media_id
        left join ${posts} p on p.id = m.post_id
        left join lateral (
          select id, page_id, status, scheduled_at, rendered_content, removed_from_queue_at
          from ${postTargets}
          where post_id = p.id and (v.page_id is null or page_id = v.page_id)
          order by created_at, id limit 1
        ) t on true
        left join ${pages} pg on pg.id = coalesce(t.page_id, v.page_id)
        where v.removed_at is null and m.removed_from_library_at is null
          and (v.id is not null or (m.source = 'inbox' and m.kind = 'video' and p.id is not null))
      ), base as (
        select *, case
          when status in ('moving', 'analyzing', 'ready') then 'processing'
          when "captionSource" = 'filename' and status in ('draft', 'stored') then 'needs_caption'
          when status in ('draft', 'stored', 'cancelled') then 'draft'
          when status in ('queued', 'scheduled_on_fb', 'publishing') then 'scheduled'
          when status = 'published' then 'published'
          else 'failed' end as "group"
        from cards where ${matches ?? sql`true`}
      ), filtered as (
        select * from base where ${group ? sql`"group" = ${group}` : sql`true`}
      ), items as (
        select * from filtered order by "createdAt" desc, id desc
        limit ${VIDEO_PAGE_SIZE} offset ${(page - 1) * VIDEO_PAGE_SIZE}
      )
      select coalesce((select json_agg(items order by "createdAt" desc, id desc) from items), '[]') as items,
        coalesce((select json_agg(json_build_object('id', p."pageId", 'name', p."pageName") order by p."pageName")
          from (select distinct "pageId", "pageName" from cards where "pageId" is not null) p), '[]') as pages,
        (select count(*)::int from filtered) as total,
        json_build_object(
          'all', count(*),
          'processing', count(*) filter (where "group" = 'processing'),
          'needs_caption', count(*) filter (where "group" = 'needs_caption'),
          'draft', count(*) filter (where "group" = 'draft'),
          'scheduled', count(*) filter (where "group" = 'scheduled'),
          'published', count(*) filter (where "group" = 'published'),
          'failed', count(*) filter (where "group" = 'failed')
        ) as counts
      from base
    `)

    // PostgreSQL xuất chuỗi theo múi giờ của phiên khi gom timestamp vào JSON.
    const result = rows[0]
    return videoListSchema.parse({
      ...result,
      items: result?.items.map((item) => ({
        ...item,
        createdAt: new Date(item.createdAt).toISOString(),
        scheduledAt: item.scheduledAt
          ? new Date(item.scheduledAt).toISOString()
          : null,
      })),
    })
  }
}
