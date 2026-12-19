import type { ContentPost, OverviewPage } from '@tap/shared'
import { usePalette } from '../../../shared/ui/atoms/design'
import { Block, Empty, FollowerDonut } from './PostDetail'

type Kind = ContentPost['kind']
/** Tên loại nội dung như app Facebook. */
const KIND_NAME: Record<Kind, string> = {
  reel: 'Thước phim',
  video: 'Video',
  text: 'Văn bản',
  link: 'Liên kết',
  photo: 'Ảnh',
}

const pctText = (v: number) =>
  `${v.toLocaleString('vi-VN', { maximumFractionDigits: 1 })}%`

/** Tỉ trọng lượt xem theo loại bài, mỗi loại chia phần người theo dõi / chưa theo dõi. */
export function viewsByKind(posts: ContentPost[]) {
  const total = posts.reduce((s, r) => s + (r.views ?? 0), 0)
  if (total <= 0) return []
  const by = new Map<Kind, { views: number; fol: number; non: number }>()
  for (const r of posts) {
    const x = by.get(r.kind) ?? { views: 0, fol: 0, non: 0 }
    x.views += r.views ?? 0
    x.fol += r.viewsFromFollowers ?? 0
    x.non += r.viewsFromNonFollowers ?? 0
    by.set(r.kind, x)
  }
  return [...by.entries()]
    .filter(([, x]) => x.views > 0)
    .map(([kind, x]) => {
      const share = (x.views / total) * 100
      // Không bài nào của loại này có số theo dõi: không tự chia (Facebook không nói vậy).
      const folPart = x.fol + x.non > 0 ? x.fol / (x.fol + x.non) : null
      return {
        kind,
        label: KIND_NAME[kind],
        share,
        followers: folPart == null ? null : share * folPart,
        nonFollowers: folPart == null ? null : share * (1 - folPart),
      }
    })
    .sort((a, b) => b.share - a.share)
}

/** Hàng 3 thẻ dưới khung Lượt xem, như Thông tin chi tiết của Facebook. */
export function InsightCards({
  pg,
  posts,
}: {
  pg: OverviewPage
  posts: ContentPost[]
}) {
  const p = usePalette()
  const kinds = viewsByKind(posts)
  const best = pg.bestFormat
  const dot = (c: string) => (
    <span
      style={{
        display: 'inline-block',
        width: 8,
        height: 8,
        borderRadius: '50%',
        background: c,
        marginRight: 6,
      }}
    />
  )
  return (
    <div
      style={{
        display: 'grid',
        gap: 18,
        gridTemplateColumns: 'repeat(auto-fit, minmax(min(300px, 100%), 1fr))',
      }}
    >
      <Block
        title="Lượt xem theo loại nội dung"
        hint="Tính trên các bài đăng trong kỳ (app Facebook tính mọi lượt xem phát sinh trong kỳ, kể cả bài cũ). Phần theo dõi/chưa theo dõi lấy từ các bài có số này; thanh xám = Facebook chưa trả."
      >
        <div style={{ display: 'flex', gap: 14, fontSize: 12, color: p.muted }}>
          <span>{dot(p.sky)}Người theo dõi</span>
          <span>{dot(p.text2)}Người chưa theo dõi</span>
        </div>
        {kinds.length === 0 ? (
          <Empty reason="Chưa có bài nào có lượt xem trong kỳ này." />
        ) : (
          kinds.map((k) => (
            <div key={k.kind} style={{ display: 'grid', gap: 4, fontSize: 13 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>{k.label}</span>
                <b>{pctText(Math.round(k.share * 10) / 10)}</b>
              </div>
              <div
                style={{
                  height: 8,
                  borderRadius: 4,
                  background: p.rowLine,
                  display: 'flex',
                  overflow: 'hidden',
                }}
              >
                {k.followers == null ? (
                  <span
                    title="Facebook chưa trả số người theo dõi cho các bài loại này"
                    style={{ width: `${k.share}%`, background: p.dim }}
                  />
                ) : (
                  <>
                    <span
                      style={{ width: `${k.followers}%`, background: p.sky }}
                    />
                    <span
                      style={{
                        width: `${k.nonFollowers ?? 0}%`,
                        background: p.text2,
                      }}
                    />
                  </>
                )}
              </div>
            </div>
          ))
        )}
      </Block>

      <Block
        title="Lượt xem theo người theo dõi so với người chưa theo dõi"
        hint="Lượt xem của cả trang trong kỳ, Facebook chia theo người xem có theo dõi trang hay không."
      >
        <FollowerDonut
          followers={pg.viewsFromFollowers.value}
          nonFollowers={pg.viewsFromNonFollowers.value}
          emptyReason="Facebook chưa trả số này cho trang trong kỳ, sẽ tự cập nhật ở lần đồng bộ sau"
        />
      </Block>

      <Block
        title={
          <>
            Điều gì mang lại hiệu quả
            <div style={{ fontSize: 13, fontWeight: 400, color: p.muted }}>
              7 ngày qua
            </div>
          </>
        }
        hint="Loại bài có trung vị lượt xem cao nhất trong 7 ngày qua, so với trung vị các bài loại khác."
      >
        {best ? (
          <div
            style={{
              border: `1px solid ${p.lineStrong}`,
              borderRadius: 12,
              padding: 16,
              display: 'grid',
              gap: 6,
              maxWidth: 280,
            }}
          >
            <b>Định dạng thành công nhất</b>
            <div>
              {KIND_NAME[best.kind]}{' '}
              {best.lift != null && (
                <span style={{ color: p.mint, fontWeight: 700 }}>
                  {best.lift >= 0 ? '+' : ''}
                  {Math.round(best.lift * 100)}%
                </span>
              )}
            </div>
            <div style={{ fontSize: 12, color: p.muted }}>
              {best.lift != null
                ? 'So với các định dạng khác'
                : 'Các định dạng khác chưa có lượt xem'}
            </div>
          </div>
        ) : (
          <Empty reason="Cần ít nhất 2 loại bài có lượt xem trong 7 ngày qua để so sánh." />
        )}
      </Block>
    </div>
  )
}
