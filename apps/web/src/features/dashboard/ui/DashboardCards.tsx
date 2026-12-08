import { Link } from '@tanstack/react-router'
import type { AlertDto, PageDto, TargetDto } from '@tap/shared'
import dayjs from 'dayjs'
import { Fragment } from 'react'
import { KIND_LABEL } from '../../../shared/lib/labels'
import { formatVn, TZ } from '../../../shared/lib/time'
import {
  Accent,
  ModeTag,
  PageAvatar,
  PageHeader,
  PillLink,
  panelStyle,
  SectionTitle,
  Tag,
  usePalette,
} from '../../../shared/ui/atoms/design'
import { TargetStatusBadge } from '../../../shared/ui/molecules/TargetStatusBadge'
import { fixRoute } from '../../alerts/alerts.api'
import { SEVERITY_LABEL, severityColor } from '../../alerts/ui/AlertList'
import { STATUS_LABEL } from '../../queue/target-actions'
import type { Dashboard } from '../dashboard.api'

const DAY = 'YYYY-MM-DD'
const WEEKDAY = [
  'Chủ Nhật',
  'Thứ Hai',
  'Thứ Ba',
  'Thứ Tư',
  'Thứ Năm',
  'Thứ Sáu',
  'Thứ Bảy',
]
const BAR_COUNT = 12
const BAR_HOURS = 2

function firstLine(text: string): string {
  return text.split('\n').find((l) => l.trim()) ?? ''
}

export function DashboardCards({
  data,
  pages,
  topAlert = null,
  now = new Date(),
}: {
  data: Dashboard
  pages: PageDto[]
  /** Cảnh báo đang mở nặng nhất (thẻ cảnh báo). */
  topAlert?: AlertDto | null
  now?: Date
}) {
  const p = usePalette()
  const vnNow = dayjs(now).tz(TZ)
  const today = vnNow.format(DAY)
  const isToday = (iso: string) => formatVn(iso, DAY) === today

  const upcomingToday = data.upcoming24h.filter((t) => isToday(t.scheduledAt))
  const onFb = data.upcoming24h.filter(
    (t) => t.status === 'scheduled_on_fb',
  ).length
  const publishedToday = data.recentPublished.filter(
    (t) => t.publishedAt && isToday(t.publishedAt),
  )
  const lastPublished = publishedToday
    .map((t) => t.publishedAt as string)
    .sort()
    .at(-1)

  // Biểu đồ cột: số bài theo từng khung 2 giờ trong 24 giờ tới.
  const bins = Array.from({ length: BAR_COUNT }, () => 0)
  for (const t of data.upcoming24h) {
    const h = (new Date(t.scheduledAt).getTime() - now.getTime()) / 3_600_000
    const i = Math.min(Math.max(Math.floor(h / BAR_HOURS), 0), BAR_COUNT - 1)
    bins[i] = (bins[i] ?? 0) + 1
  }
  const maxBin = Math.max(...bins, 1)

  // Dòng thời gian hôm nay: bài đã đăng + bài sắp tới, chèn mốc "bây giờ".
  const timeline = [
    ...publishedToday.map((t) => ({ t, at: t.publishedAt as string })),
    ...upcomingToday.map((t) => ({ t, at: t.scheduledAt })),
  ].sort((a, b) => a.at.localeCompare(b.at))
  const nowIdx = timeline.findIndex((x) => x.at > now.toISOString())
  const nowAt = nowIdx === -1 ? timeline.length : nowIdx

  const nextByPage = new Map<string, string>()
  for (const t of data.upcoming24h) {
    const cur = nextByPage.get(t.pageId)
    if (!cur || t.scheduledAt < cur) nextByPage.set(t.pageId, t.scheduledAt)
  }
  const invalid = new Set(data.invalidPages.map((x) => x.id))
  const attention = data.failedCount + data.invalidPages.length

  const statCard = {
    ...panelStyle(p, 26),
    flex: '1 1 200px',
    display: 'flex',
    flexDirection: 'column' as const,
    gap: 10,
  }
  const statNumber = {
    fontSize: 64,
    fontWeight: 800,
    letterSpacing: '-0.04em',
    lineHeight: 1,
  }

  const nowRow = (
    <div
      data-testid="now-marker"
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        padding: '6px 0',
      }}
    >
      <span
        style={{
          width: 64,
          fontSize: 12,
          fontWeight: 800,
          letterSpacing: '.1em',
          color: p.accentText,
        }}
      >
        BÂY GIỜ
      </span>
      <span
        style={{ flex: 1, height: 2, background: p.accent, borderRadius: 1 }}
      />
      <span style={{ fontSize: 13, fontWeight: 700, color: p.accentText }}>
        {vnNow.format('HH:mm')}
      </span>
    </div>
  )

  const timelineRow = ({ t, at }: { t: TargetDto; at: string }) => (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 16,
        padding: '12px 0',
        borderTop: `1px solid ${p.rowLine}`,
      }}
    >
      <span
        style={{
          width: 64,
          flex: 'none',
          fontSize: 20,
          fontWeight: 700,
          letterSpacing: '-0.02em',
          fontVariantNumeric: 'tabular-nums',
          color: t.status === 'published' ? p.dim : p.text,
        }}
      >
        {formatVn(at, 'HH:mm')}
      </span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div
          style={{
            fontSize: 15,
            fontWeight: 600,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {firstLine(t.renderedContent) || '(không có nội dung)'}
        </div>
        <div style={{ fontSize: 13, color: p.muted, marginTop: 3 }}>
          {t.pageName} · {KIND_LABEL[t.kind]}
        </div>
      </div>
      <TargetStatusBadge status={t.status} label={STATUS_LABEL[t.status]} />
    </div>
  )

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 36 }}>
      <PageHeader
        size={56}
        eyebrow={`${WEEKDAY[vnNow.day()]} · ${vnNow.format('DD.MM.YYYY')}`}
        title={
          upcomingToday.length > 0 ? (
            <>
              Hôm nay còn <Accent>{upcomingToday.length} bài</Accent> chờ lên
              sóng.
            </>
          ) : (
            <>
              Hôm nay <Accent>hết bài</Accent> chờ lên sóng.
            </>
          )
        }
        actions={
          <>
            <PillLink to="/soan-bai">+ Soạn bài</PillLink>
            <PillLink to="/hang-doi" variant="outline">
              Xem hàng đợi
            </PillLink>
          </>
        }
      />

      <section
        aria-label="Số liệu"
        style={{ display: 'flex', flexWrap: 'wrap', gap: 14 }}
      >
        <div
          style={{
            flex: '2 1 420px',
            boxSizing: 'border-box',
            padding: '26px 28px',
            borderRadius: 10,
            background: p.accent,
            color: p.onAccent,
            display: 'flex',
            flexWrap: 'wrap',
            gap: 24,
            alignItems: 'flex-end',
            justifyContent: 'space-between',
          }}
        >
          <div>
            <div
              style={{
                fontSize: 13,
                fontWeight: 700,
                letterSpacing: '.12em',
                textTransform: 'uppercase',
              }}
            >
              24 giờ tới
            </div>
            <div
              style={{
                fontSize: 96,
                fontWeight: 800,
                lineHeight: 0.95,
                letterSpacing: '-0.05em',
                marginTop: 10,
              }}
            >
              {data.upcoming24h.length}
            </div>
            <div style={{ fontSize: 14, fontWeight: 500, marginTop: 8 }}>
              {data.upcoming24h.length - onFb} Tool đăng · {onFb} đã hẹn trên
              Facebook
            </div>
          </div>
          <div
            aria-hidden="true"
            style={{ display: 'flex', flexDirection: 'column', gap: 6 }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'flex-end',
                gap: 5,
                height: 84,
              }}
            >
              {bins.map((n, i) => (
                <div
                  // biome-ignore lint/suspicious/noArrayIndexKey: cột cố định theo vị trí
                  key={i}
                  style={{
                    width: 12,
                    borderRadius: 4,
                    background: 'rgba(36,22,10,.78)',
                    height: `${Math.max((n / maxBin) * 100, 6)}%`,
                  }}
                />
              ))}
            </div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: 11,
                fontWeight: 600,
              }}
            >
              <span>{vnNow.format('HH')}h</span>
              <span>{vnNow.add(12, 'hour').format('HH')}h</span>
              <span>{vnNow.format('HH')}h</span>
            </div>
          </div>
        </div>

        <div style={statCard}>
          <div style={{ fontSize: 13, fontWeight: 600, color: p.muted }}>
            Đã đăng hôm nay
          </div>
          <div style={{ ...statNumber, color: p.mint }}>
            {publishedToday.length}
          </div>
          <div style={{ fontSize: 13, color: p.muted, lineHeight: 1.5 }}>
            {lastPublished
              ? `trên ${new Set(publishedToday.map((t) => t.pageId)).size} trang · gần nhất ${formatVn(lastPublished, 'HH:mm')}`
              : 'Chưa có bài nào lên sóng.'}
          </div>
        </div>

        <div style={statCard}>
          <div style={{ fontSize: 13, fontWeight: 600, color: p.muted }}>
            Cần bạn xem
          </div>
          <div style={{ ...statNumber, color: attention ? p.rose : p.dim }}>
            {attention}
          </div>
          <div style={{ fontSize: 13, color: p.muted, lineHeight: 1.5 }}>
            {attention === 0 ? (
              'Mọi thứ đang ổn.'
            ) : (
              <>
                {[
                  data.failedCount > 0 && `${data.failedCount} bài lỗi`,
                  data.invalidPages.length > 0 &&
                    `${data.invalidPages.length} trang hỏng token`,
                ]
                  .filter(Boolean)
                  .join(' · ')}
                .{' '}
                <Link
                  to={data.failedCount > 0 ? '/hang-doi' : '/fanpage'}
                  style={{ color: p.accentText, fontWeight: 600 }}
                >
                  Xem ngay
                </Link>
              </>
            )}
          </div>
        </div>
      </section>

      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 20,
          alignItems: 'flex-start',
        }}
      >
        <section
          aria-label="Nhịp hôm nay"
          style={{
            ...panelStyle(p, '28px 28px 20px'),
            flex: '3 1 520px',
            minWidth: 0,
          }}
        >
          <SectionTitle link={{ to: '/hang-doi', label: 'Cả hàng đợi' }}>
            Nhịp hôm nay
          </SectionTitle>
          {timeline.length === 0 ? (
            <>
              {nowRow}
              <p style={{ margin: '12px 0 4px', color: p.muted, fontSize: 14 }}>
                Hôm nay chưa có bài nào.{' '}
                <Link
                  to="/soan-bai"
                  style={{ color: p.accentText, fontWeight: 600 }}
                >
                  Soạn bài
                </Link>
              </p>
            </>
          ) : (
            <>
              {timeline.map((x, i) => (
                <Fragment key={x.t.id}>
                  {i === nowAt && nowRow}
                  {timelineRow(x)}
                </Fragment>
              ))}
              {nowAt === timeline.length && nowRow}
            </>
          )}
        </section>

        <div
          style={{
            flex: '2 1 320px',
            minWidth: 0,
            display: 'flex',
            flexDirection: 'column',
            gap: 20,
          }}
        >
          <section aria-label="Fanpage" style={panelStyle(p)}>
            <SectionTitle link={{ to: '/fanpage', label: 'Quản lý' }}>
              Fanpage
            </SectionTitle>
            {pages.length === 0 && (
              <p style={{ margin: 0, color: p.muted, fontSize: 14 }}>
                Chưa có trang nào.
              </p>
            )}
            {pages.map((pg) => {
              const next = nextByPage.get(pg.id)
              return (
                <div
                  key={pg.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 12,
                    padding: '12px 0',
                    borderTop: `1px solid ${p.rowLine}`,
                  }}
                >
                  <PageAvatar name={pg.name} pictureUrl={pg.pictureUrl} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: 15,
                        fontWeight: 600,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {pg.name}
                    </div>
                    <div style={{ fontSize: 12, color: p.muted, marginTop: 2 }}>
                      {next
                        ? `Tiếp theo ${formatVn(next, isToday(next) ? 'HH:mm' : 'HH:mm DD/MM')}`
                        : 'Chưa có bài trong 24 giờ tới'}
                    </div>
                  </div>
                  {invalid.has(pg.id) ? (
                    <Tag color={p.rose} bg="rgba(238,143,143,.16)">
                      TOKEN HỎNG
                    </Tag>
                  ) : (
                    <ModeTag mode={pg.publishMode} />
                  )}
                </div>
              )
            })}
          </section>

          {topAlert ? (
            <section
              aria-label="Cảnh báo"
              style={{
                boxSizing: 'border-box',
                padding: '24px 28px',
                borderRadius: 10,
                background: p.warnBg,
                border: `1px solid ${p.warnBorder}`,
              }}
            >
              <div
                style={{
                  fontSize: 12,
                  fontWeight: 700,
                  letterSpacing: '.12em',
                  textTransform: 'uppercase',
                  color: severityColor(p, topAlert.severity),
                }}
              >
                {SEVERITY_LABEL[topAlert.severity]}
              </div>
              <div style={{ fontSize: 17, fontWeight: 700, marginTop: 8 }}>
                {topAlert.message}
              </div>
              {topAlert.fixHint && (
                <p
                  style={{
                    margin: '6px 0 0',
                    fontSize: 14,
                    lineHeight: 1.55,
                    color: p.warnText,
                  }}
                >
                  {topAlert.fixHint}
                </p>
              )}
              <div style={{ display: 'flex', gap: 18, marginTop: 14 }}>
                {topAlert.fixPath && (
                  <Link
                    to={fixRoute(topAlert.fixPath)}
                    style={{
                      color: p.accentText,
                      fontSize: 14,
                      fontWeight: 700,
                    }}
                  >
                    Tới chỗ sửa
                  </Link>
                )}
                <Link
                  to="/canh-bao"
                  style={{ color: p.muted, fontSize: 14, fontWeight: 600 }}
                >
                  Mọi cảnh báo
                </Link>
              </div>
            </section>
          ) : data.invalidPages.length > 0 ? (
            <section
              aria-label="Nhắc nhở"
              style={{
                boxSizing: 'border-box',
                padding: '24px 28px',
                borderRadius: 10,
                background: p.warnBg,
                border: `1px solid ${p.warnBorder}`,
              }}
            >
              <div
                style={{
                  fontSize: 12,
                  fontWeight: 700,
                  letterSpacing: '.12em',
                  textTransform: 'uppercase',
                  color: p.amber,
                }}
              >
                Nhắc nhở
              </div>
              <div style={{ fontSize: 17, fontWeight: 700, marginTop: 8 }}>
                Token trang hết hạn
              </div>
              <p
                style={{
                  margin: '6px 0 14px',
                  fontSize: 14,
                  lineHeight: 1.55,
                  color: p.warnText,
                }}
              >
                {data.invalidPages.map((x) => x.name).join(', ')} không đăng
                được cho tới khi nhập lại token.
              </p>
              <Link
                to="/fanpage"
                style={{ color: p.accentText, fontSize: 14, fontWeight: 700 }}
              >
                Nhập lại token
              </Link>
            </section>
          ) : null}
        </div>
      </div>
    </div>
  )
}
