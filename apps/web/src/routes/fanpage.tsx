import { createFileRoute } from '@tanstack/react-router'
import { Alert } from 'antd'
import { useState } from 'react'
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
import {
  Accent,
  ModeTag,
  PageHeader,
  panelStyle,
  pillStyle,
  usePalette,
} from '../shared/ui/atoms/design'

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
    <div>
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
    </div>
  )
}

function FanpagePage() {
  const p = usePalette()
  const pages = usePages()
  const check = useCheckPage()
  const setStatus = useSetPageStatus()
  const [importing, setImporting] = useState(false)
  const [picked, setPicked] = useState<string | null>(null)
  const list = pages.data ?? []
  // Mặc định chọn trang đầu để khung quy tắc luôn có nội dung.
  const editingPage = list.find((x) => x.id === picked) ?? list[0]
  const editing = editingPage?.id ?? null
  const actionError = check.error ?? setStatus.error
  const fbCount = list.filter((x) => x.publishMode === 'facebook').length

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>
      <PageHeader
        eyebrow={
          pages.data
            ? `${list.length} trang · ${fbCount} Facebook tự đăng`
            : 'Đang tải'
        }
        title={
          <>
            Fanpage<Accent>.</Accent>
          </>
        }
        actions={
          <button
            type="button"
            onClick={() => setImporting(true)}
            style={pillStyle(p, 'primary')}
          >
            Nhập token
          </button>
        }
      />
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
          {pages.data && list.length === 0 ? (
            <div style={{ ...panelStyle(p), color: p.muted }}>
              Chưa có trang nào. Bấm "Nhập token" để lấy danh sách trang.
            </div>
          ) : (
            <PagesTable
              pages={list}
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
              onEditSlots={setPicked}
            />
          )}
        </div>
        {editing && editingPage && (
          <aside
            aria-label="Khung giờ"
            style={{
              ...panelStyle(p),
              flex: '2 1 380px',
              minWidth: 0,
              display: 'flex',
              flexDirection: 'column',
              gap: 24,
            }}
          >
            <div>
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
              <h2
                style={{
                  margin: '8px 0 10px',
                  fontSize: 28,
                  fontWeight: 800,
                  letterSpacing: '-0.03em',
                }}
              >
                {editingPage.name}
              </h2>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  flexWrap: 'wrap',
                  fontSize: 13,
                  color: p.muted,
                  lineHeight: 1.5,
                }}
              >
                <ModeTag mode={editingPage.publishMode} />
                {editingPage.publishMode === 'facebook'
                  ? 'Đẩy lịch lên Facebook, tắt máy vẫn đăng.'
                  : 'Tool giữ lịch, máy phải bật lúc đăng.'}
              </div>
            </div>
            <SlotsPanel key={editing} pageId={editing} />
          </aside>
        )}
      </div>
      <ImportPagesModal open={importing} onClose={() => setImporting(false)} />
    </div>
  )
}
