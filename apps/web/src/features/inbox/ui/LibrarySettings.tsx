import { Alert, Drawer } from 'antd'
import { useState } from 'react'
import { usePalette } from '../../../shared/ui/atoms/design'
import { useLinkFormat, usePoolMutations } from '../../pools/pools.api'
import { ContentByPage } from '../../pools/ui/ContentByPage'
import { LinkFormatPanel } from '../../pools/ui/LinkFormatPanel'
import { PoolManager } from '../../pools/ui/PoolManager'
import { SpintaxReference } from '../../pools/ui/SpintaxReference'
import { InboxPanel } from './InboxPanel'

export type SettingsSection = 'inbox' | 'content' | 'rules'

const SECTIONS: { key: SettingsSection; title: string; hint: string }[] = [
  { key: 'inbox', title: 'Thư mục nhập', hint: 'Nơi thả video, nhật ký nhập' },
  {
    key: 'content',
    title: 'Comment & link',
    hint: 'Gắn vào bài của từng trang',
  },
  { key: 'rules', title: 'Link & Spintax', hint: 'Dựng link từ tên file' },
]
const CONTENT_POOL_KINDS = ['comment', 'link', 'comment_image'] as const

export function LibrarySettings({
  section,
  onSection,
  onClose,
}: {
  /** null = đóng. */
  section: SettingsSection | null
  onSection: (section: SettingsSection) => void
  onClose: () => void
}) {
  const p = usePalette()
  return (
    <Drawer
      title="Thiết lập kho"
      size="min(1240px, 100vw)"
      open={section !== null}
      onClose={onClose}
      closable={{ 'aria-label': 'Đóng thiết lập kho' }}
      styles={{ body: { padding: 0 } }}
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', minHeight: '100%' }}>
        <nav
          aria-label="Mục thiết lập"
          style={{
            flex: '1 1 200px',
            maxWidth: 260,
            padding: '20px 14px',
            borderRight: `1px solid ${p.rowLine}`,
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
          }}
        >
          {SECTIONS.map((s) => {
            const active = s.key === section
            return (
              <button
                key={s.key}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => onSection(s.key)}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'flex-start',
                  gap: 2,
                  padding: '10px 12px',
                  borderRadius: 10,
                  border: 0,
                  cursor: 'pointer',
                  textAlign: 'left',
                  fontFamily: 'inherit',
                  background: active ? p.text : 'transparent',
                  color: active ? p.bg : p.text,
                }}
              >
                <strong style={{ fontSize: 14 }}>{s.title}</strong>
                <small
                  style={{
                    fontSize: 12,
                    color: active ? p.bg : p.muted,
                    opacity: active ? 0.8 : 1,
                  }}
                >
                  {s.hint}
                </small>
              </button>
            )
          })}
        </nav>
        <div
          style={{
            flex: '999 1 560px',
            minWidth: 0,
            padding: 'clamp(12px, 2vw, 24px)',
          }}
        >
          {section === 'inbox' && <InboxPanel />}
          {section === 'content' && <ContentSection />}
          {section === 'rules' && <RulesSection />}
        </div>
      </div>
    </Drawer>
  )
}

function ContentSection() {
  const [tab, setTab] = useState<'pages' | 'pools'>('pages')
  const p = usePalette()
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div
        role="tablist"
        aria-label="Comment và link"
        style={{
          display: 'flex',
          gap: 4,
          borderBottom: `1px solid ${p.rowLine}`,
        }}
      >
        {(
          [
            ['pages', 'Theo trang'],
            ['pools', 'Kho comment & link'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            style={{
              padding: '10px 14px',
              border: 0,
              background: 'transparent',
              cursor: 'pointer',
              fontFamily: 'inherit',
              fontSize: 14,
              fontWeight: tab === key ? 700 : 600,
              color: tab === key ? p.text : p.muted,
              borderBottom: `2px solid ${tab === key ? p.accent : 'transparent'}`,
              marginBottom: -1,
            }}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === 'pages' ? (
        <ContentByPage />
      ) : (
        <PoolManager kinds={CONTENT_POOL_KINDS} />
      )}
    </div>
  )
}

function RulesSection() {
  const linkFormat = useLinkFormat()
  const m = usePoolMutations()
  const mutations = [m.saveLinkFormat, m.testLinkFormat, m.previewSpintax]
  const fresh = () => {
    for (const x of mutations) if (!x.isPending) x.reset()
  }
  const actionError = mutations.find((x) => x.error)?.error ?? null
  return (
    <div style={{ display: 'grid', gap: 20, minWidth: 0 }}>
      {actionError && (
        <Alert type="error" showIcon title={actionError.message} />
      )}
      <LinkFormatPanel
        rules={linkFormat.data ?? []}
        loading={linkFormat.isLoading}
        saving={m.saveLinkFormat.isPending}
        testing={m.testLinkFormat.isPending}
        onSave={(rules) => {
          fresh()
          return m.saveLinkFormat.mutateAsync(rules)
        }}
        onTest={(text, rules) => {
          fresh()
          return m.testLinkFormat.mutateAsync({ text, rules })
        }}
      />
      <SpintaxReference
        previewing={m.previewSpintax.isPending}
        onPreview={(input) => {
          fresh()
          return m.previewSpintax.mutateAsync(input)
        }}
      />
    </div>
  )
}
