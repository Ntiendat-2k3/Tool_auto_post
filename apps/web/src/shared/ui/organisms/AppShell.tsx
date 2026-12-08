import { Link, useRouterState } from '@tanstack/react-router'
import type { CSSProperties, ReactNode } from 'react'
import { PALETTE } from '../../../app/theme'
import { useThemeMode } from '../../../app/theme-mode'
import { useOpenAlerts } from '../../../features/alerts/alerts.api'
import { useHealth } from '../../../features/health/use-health'
import { ThemeSwitch } from '../molecules/ThemeSwitch'

export const menuItems = [
  { key: '/', number: '01', text: 'Tổng quan', enabled: true },
  { key: '/soan-bai', number: '02', text: 'Soạn bài', enabled: true },
  { key: '/hang-doi', number: '03', text: 'Hàng đợi', enabled: true },
  { key: '/fanpage', number: '04', text: 'Fanpage', enabled: true },
  { key: '/kho-noi-dung', number: '05', text: 'Kho nội dung', enabled: true },
  { key: '/thu-muc-nhap', number: '06', text: 'Thư mục nhập', enabled: true },
  { key: '/canh-bao', number: '07', text: 'Cảnh báo', enabled: true },
  { key: '/cai-dat', number: '08', text: 'Cài đặt', enabled: true },
]

const ALERTS_KEY = '/canh-bao'

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const { mode, setMode } = useThemeMode()
  const health = useHealth()
  const alerts = useOpenAlerts()
  const openAlerts = alerts.data?.length ?? 0
  const p = PALETTE[mode]
  const selected =
    menuItems.find((m) => m.key !== '/' && pathname.startsWith(m.key))?.key ??
    '/'

  const healthy = health.data?.api === 'ok' && health.data?.db === 'ok'
  const healthLabel = health.isError
    ? 'Mất kết nối máy chủ'
    : health.data
      ? healthy
        ? 'Máy chủ ổn định'
        : 'Hệ thống có lỗi'
      : 'Đang kiểm tra'
  const healthColor =
    health.isError || (health.data && !healthy)
      ? p.rose
      : health.data
        ? p.mint
        : p.dim

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        background: p.bg,
        color: p.text,
      }}
    >
      <nav
        aria-label="Menu chính"
        style={{
          flex: '0 0 240px',
          boxSizing: 'border-box',
          position: 'sticky',
          top: 0,
          height: '100vh',
          overflowY: 'auto',
          padding: '32px 16px',
          display: 'flex',
          flexDirection: 'column',
          gap: 4,
          background: p.nav,
          borderRight: `1px solid ${p.navBorder}`,
        }}
      >
        <div
          style={{
            fontSize: 30,
            fontWeight: 800,
            letterSpacing: '-0.04em',
            padding: '0 12px 28px',
          }}
        >
          nhịp<span style={{ color: p.accentText }}>.</span>
        </div>
        {menuItems.map((m) => {
          const on = m.key === selected
          const style: CSSProperties = {
            display: 'flex',
            alignItems: 'center',
            gap: 14,
            padding: 12,
            borderRadius: 6,
            background: on ? p.active : 'transparent',
            color: on ? p.text : p.muted,
            textDecoration: 'none',
            fontSize: 15,
            fontWeight: on ? 600 : 500,
          }
          const content = (
            <>
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  letterSpacing: '.08em',
                  color: on ? p.accentText : p.dim,
                }}
              >
                {m.number}
              </span>
              {m.text}
              {m.key === ALERTS_KEY && openAlerts > 0 && (
                <span
                  title={`${openAlerts} cảnh báo đang mở`}
                  style={{
                    marginLeft: 'auto',
                    minWidth: 22,
                    height: 22,
                    padding: '0 6px',
                    boxSizing: 'border-box',
                    borderRadius: 11,
                    background: p.badgeBg,
                    color: p.amber,
                    fontSize: 12,
                    fontWeight: 700,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {openAlerts}
                </span>
              )}
            </>
          )
          return m.enabled ? (
            <Link key={m.key} to={m.key} style={style}>
              {content}
            </Link>
          ) : (
            <span
              key={m.key}
              aria-disabled="true"
              style={{ ...style, opacity: 0.55, cursor: 'not-allowed' }}
            >
              {content}
            </span>
          )
        })}
        <div
          style={{
            marginTop: 'auto',
            padding: 16,
            borderRadius: 8,
            background: p.card2,
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              fontSize: 13,
              fontWeight: 600,
            }}
          >
            <span
              style={{
                width: 8,
                height: 8,
                borderRadius: 4,
                background: healthColor,
              }}
            />
            {healthLabel}
          </div>
          <div style={{ fontSize: 12, color: p.muted, lineHeight: 1.5 }}>
            Máy cần bật cho các trang ở chế độ Tool đăng.
          </div>
        </div>
        <div style={{ marginTop: 12 }}>
          <ThemeSwitch mode={mode} setMode={setMode} />
        </div>
      </nav>
      <main
        style={{
          flex: 1,
          minWidth: 0,
          boxSizing: 'border-box',
          padding: '44px 48px 64px',
        }}
      >
        {children}
      </main>
    </div>
  )
}
