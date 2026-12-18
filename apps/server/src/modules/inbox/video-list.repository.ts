import {
  VIDEO_PAGE_SIZE,
  type VideoFilters,
  type VideoList,
  videoListSchema,
} from '@tap/shared'
import { and, sql } from 'drizzle-orm'
import type { createDb } from '../../db/client'
import { media, pages, posts, postTargets, videoImports } from '../../db/schema'

type Db = ReturnType<typeof createDb>['db']

export function createVideoListRepository(db: Db) {
  return async function videos(filters: VideoFilters): Promise<VideoList> {
    const { id, q, folder, source, status, page } = filters
    const matches = and(
      id ? sql`id = ${id}` : undefined,
      q
        ? sql`(strpos(lower(filename), lower(${q})) > 0
        or strpos(lower(caption), lower(${q})) > 0)`
        : undefined,
      folder ? sql`folder = ${folder}` : undefined,
      source ? sql`"captionSource" = ${source}` : undefined,
      status ? sql`status = ${status}` : undefined,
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
          pg.name as "pageName",
          case when v.id is null then coalesce(t.rendered_content, p.content)
            else v.caption end as caption,
          case when v.id is null then 'legacy' else v.caption_source end as "captionSource",
          case when t.status = 'failed' then 'Đăng bài thất bại. Xem chi tiết trong Hàng đợi.'
            when t.status = 'missed' then 'Đã lỡ lịch đăng.'
            when t.id is null and v.stage = 'linked' then 'Không tìm thấy bài đã liên kết.'
            else v.reason end as reason,
          coalesce(t.status, case when v.stage in ('failed', 'linked') or v.id is null
            then 'import_failed' else v.stage end) as status,
          t.id as "targetId", t.rendered_content as "renderedContent",
          case when t.status <> 'draft' then t.scheduled_at end as "scheduledAt",
          m.duration_sec as "durationSec", coalesce(v.created_at, m.created_at) as "createdAt"
        from ${videoImports} v
        full join ${media} m on m.id = v.media_id
        left join ${posts} p on p.id = m.post_id
        left join lateral (
          select id, page_id, status, scheduled_at, rendered_content
          from ${postTargets}
          where post_id = p.id and (v.page_id is null or page_id = v.page_id)
          order by created_at, id limit 1
        ) t on true
        left join ${pages} pg on pg.id = coalesce(t.page_id, v.page_id)
        where v.id is not null or (m.source = 'inbox' and m.kind = 'video' and p.id is not null)
      ), filtered as (
        select * from cards where ${matches ?? sql`true`}
      ), items as (
        select * from filtered order by "createdAt" desc, id desc
        limit ${VIDEO_PAGE_SIZE} offset ${(page - 1) * VIDEO_PAGE_SIZE}
      )
      select coalesce((select json_agg(items order by "createdAt" desc, id desc) from items), '[]') as items,
        array(select distinct folder from cards order by folder) as folders,
        count(*)::int as total,
        json_build_object(
          'analyzing', count(*) filter (where status in ('moving', 'analyzing', 'ready')),
          'filename', count(*) filter (where "captionSource" = 'filename'),
          'failed', count(*) filter (where status in ('failed', 'import_failed'))
        ) as counts
      from filtered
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
