import { createFileRoute } from '@tanstack/react-router'
import { Alert, Button } from 'antd'
import { useState } from 'react'
import { PALETTE } from '../app/theme'
import { useThemeMode } from '../app/theme-mode'
import { ImportPagesModal } from '../features/pages/ui/ImportPagesModal'
import { PagesTable } from '../features/pages/ui/PagesTable'
import { SlotsEditor } from '../features/pages/ui/SlotsEditor'
import {
  useCheckPage,
  usePages,
  useSaveSlots,
  useSetPageStatus,
  useSlots,
} from '../features/pages/use-pages'

export const Route = createFileRoute('/fanpage')({
  component: FanpagePage,
})

function SlotsPanel({ pageId }: { pageId: string }) {
  const slots = useSlots(pageId)
  const save = useSaveSlots(pageId)
  if (slots.isError) {
    return <Alert type="error" showIcon message={slots.error.message} />
  }
  if (!slots.data) return <div>Đang tải khung giờ...</div>
  return (
    <>
      <SlotsEditor
        key={pageId}
        value={slots.data}
        saving={save.isPending}
        onSave={(s) => save.mutate(s)}
      />
      {save.isError && (
        <Alert
          style={{ marginTop: 12 }}
          type="error"
          showIcon
          message={save.error.message}
        />
      )}
      {save.isSuccess && (
        <Alert
          style={{ marginTop: 12 }}
          type="success"
          showIcon
          message="Đã lưu khung giờ"
        />
      )}
    </>
  )
}

function FanpagePage() {
  const { mode } = useThemeMode()
  const p = PALETTE[mode]
  const pages = usePages()
  const check = useCheckPage()
  const setStatus = useSetPageStatus()
  const [importing, setImporting] = useState(false)
  const [editing, setEditing] = useState<string | null>(null)
  const editingPage = pages.data?.find((x) => x.id === editing)
  const actionError = check.error ?? setStatus.error

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>
      <header
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'flex-end',
          gap: 20,
        }}
      >
        <h1
          style={{
            margin: 0,
            fontSize: 48,
            lineHeight: 1,
            letterSpacing: '-0.04em',
            fontWeight: 800,
          }}
        >
          Fanpage<span style={{ color: p.accentText }}>.</span>
        </h1>
        <Button type="primary" shape="round" onClick={() => setImporting(true)}>
          Nhập trang
        </Button>
      </header>
      {actionError && (
        <Alert type="error" showIcon message={actionError.message} />
      )}
      {pages.isError && (
        <Alert type="error" showIcon message="Không tải được danh sách trang" />
      )}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 20,
          alignItems: 'flex-start',
        }}
      >
        <div style={{ flex: '3 1 460px', minWidth: 0 }}>
          {pages.data && pages.data.length === 0 ? (
            <div style={{ color: p.muted }}>
              Chưa có trang nào. Bấm "Nhập trang" để bắt đầu.
            </div>
          ) : (
            <PagesTable
              pages={pages.data ?? []}
              selectedId={editing}
              busyId={
                check.isPending
                  ? check.variables
                  : setStatus.isPending
                    ? setStatus.variables.id
                    : null
              }
              onCheck={(id) => check.mutate(id)}
              onToggle={(page) =>
                setStatus.mutate({
                  id: page.id,
                  status: page.status === 'disabled' ? 'active' : 'disabled',
                })
              }
              onEditSlots={setEditing}
            />
          )}
        </div>
        {editing && editingPage && (
          <aside
            aria-label="Khung giờ"
            style={{
              flex: '2 1 380px',
              minWidth: 0,
              boxSizing: 'border-box',
              padding: 28,
              borderRadius: 10,
              background: p.panel,
            }}
          >
            <div
              style={{
                fontSize: 12,
                fontWeight: 700,
                letterSpacing: '.12em',
                textTransform: 'uppercase',
                color: p.dim,
              }}
            >
              Khung giờ đăng
            </div>
            <h2 style={{ margin: '8px 0 20px', fontSize: 24, fontWeight: 800 }}>
              {editingPage.name}
            </h2>
            <SlotsPanel key={editing} pageId={editing} />
          </aside>
        )}
      </div>
      <ImportPagesModal open={importing} onClose={() => setImporting(false)} />
    </div>
  )
}
