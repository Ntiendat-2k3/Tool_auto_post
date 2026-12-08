import { Input } from 'antd'
import { useState } from 'react'
import type { Palette } from '../../../app/theme'
import { alpha } from '../../../app/theme'
import { formatVn } from '../../../shared/lib/time'
import {
  fieldLabelStyle,
  panelStyle,
  pillStyle,
  SectionTitle,
  Tag,
  usePalette,
} from '../../../shared/ui/atoms/design'
import type { InboxRecent, InboxOverview as Overview } from '../inbox.api'

/** Phân loại dòng nhật ký theo tiền tố kết quả mà máy chủ ghi. */
function recentTone(
  p: Palette,
  result: string,
): { label: string; color: string } {
  if (result.startsWith('đã nhập')) return { label: 'ĐÃ NHẬP', color: p.mint }
  if (result.startsWith('bỏ qua: trùng'))
    return { label: 'TRÙNG', color: p.amber }
  if (result.startsWith('bỏ qua')) return { label: 'BỎ QUA', color: p.muted }
  return { label: 'LỖI', color: p.rose }
}

/** Kết quả bỏ tiền tố "đã nhập: " / "bỏ qua: " / "lỗi: " vì đã có nhãn. */
function resultDetail(result: string): string {
  const i = result.indexOf(': ')
  return i >= 0 ? result.slice(i + 2) : result
}

function baseName(path: string): string {
  return path.split(/[\\/]/).pop() || path
}

function RecentRow({ entry, first }: { entry: InboxRecent; first: boolean }) {
  const p = usePalette()
  const tone = recentTone(p, entry.result)
  return (
    <li
      style={{
        display: 'flex',
        alignItems: 'flex-start',
        gap: 14,
        padding: '14px 0',
        borderTop: first ? 0 : `1px solid ${p.rowLine}`,
      }}
    >
      <span style={{ flex: 'none', width: 86 }}>
        <Tag color={tone.color} bg={alpha(tone.color)}>
          {tone.label}
        </Tag>
      </span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div
          title={entry.file}
          style={{ fontSize: 15, fontWeight: 600, wordBreak: 'break-all' }}
        >
          {baseName(entry.file)}
        </div>
        <div style={{ fontSize: 13, color: p.muted, marginTop: 2 }}>
          {resultDetail(entry.result)}
        </div>
      </div>
      <span
        style={{
          flex: 'none',
          fontSize: 13,
          color: p.dim,
          whiteSpace: 'nowrap',
        }}
      >
        {formatVn(entry.at, 'DD/MM HH:mm')}
      </span>
    </li>
  )
}

export function InboxOverview({
  data,
  onOpen,
  onSync,
  onChangeDir,
  opening,
  syncing,
  changingDir,
}: {
  data: Overview
  onOpen: () => void
  onSync: () => void
  onChangeDir: (dir: string) => Promise<unknown>
  opening: boolean
  syncing: boolean
  changingDir: boolean
}) {
  const p = usePalette()
  const [editingDir, setEditingDir] = useState<string | null>(null)
  const pending = data.folders.reduce((n, f) => n + f.pendingFiles, 0)

  const saveDir = async () => {
    const dir = editingDir?.trim()
    if (!dir) return
    try {
      await onChangeDir(dir)
      setEditingDir(null)
    } catch {
      // Lỗi do nơi gọi hiển thị.
    }
  }

  const outline = { ...pillStyle(p, 'outline', 42), fontFamily: 'inherit' }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <section
        aria-label="Thư mục gốc"
        style={{
          ...panelStyle(p),
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
        }}
      >
        <span style={{ ...fieldLabelStyle(p), marginBottom: 0 }}>
          Thư mục gốc
        </span>
        {editingDir === null ? (
          <code
            style={{
              fontSize: 17,
              fontWeight: 600,
              color: p.text,
              wordBreak: 'break-all',
            }}
          >
            {data.dir}
          </code>
        ) : (
          <Input
            aria-label="Đường dẫn thư mục nhập"
            size="large"
            autoFocus
            value={editingDir}
            onChange={(e) => setEditingDir(e.target.value)}
            onPressEnter={saveDir}
          />
        )}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          {editingDir === null ? (
            <>
              <button
                type="button"
                disabled={opening}
                onClick={onOpen}
                style={{
                  ...pillStyle(p, 'primary', 42),
                  fontFamily: 'inherit',
                }}
              >
                Mở thư mục
              </button>
              <button
                type="button"
                disabled={syncing}
                onClick={onSync}
                style={outline}
              >
                {syncing ? 'Đang tạo...' : 'Tạo lại thư mục'}
              </button>
              <button
                type="button"
                onClick={() => setEditingDir(data.dir)}
                style={outline}
              >
                Đổi thư mục
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                disabled={changingDir || !editingDir.trim()}
                onClick={saveDir}
                style={{
                  ...pillStyle(p, 'primary', 42),
                  fontFamily: 'inherit',
                }}
              >
                {changingDir ? 'Đang lưu...' : 'Lưu thư mục'}
              </button>
              <button
                type="button"
                onClick={() => setEditingDir(null)}
                style={outline}
              >
                Huỷ
              </button>
            </>
          )}
        </div>
        <p style={{ margin: 0, fontSize: 13, color: p.muted, lineHeight: 1.6 }}>
          Thả file vào thư mục của trang (<code>TênTrang_PageID</code>) hoặc của
          nhóm (<code>group_TênNhóm</code>). File trùng nội dung chuyển sang{' '}
          <code>_trung</code>, file không nhập được sang <code>_bo_qua</code>,
          file lỗi sang <code>_loi</code>.
        </p>
      </section>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 20 }}>
        <section
          aria-label="Thư mục con"
          style={{ ...panelStyle(p), flex: '2 1 340px', minWidth: 0 }}
        >
          <SectionTitle>Thư mục con</SectionTitle>
          <div style={{ fontSize: 13, color: p.muted, marginBottom: 8 }}>
            {pending} file đang chờ nhập
          </div>
          {data.folders.length === 0 ? (
            <div style={{ color: p.muted, fontSize: 14 }}>
              Chưa có thư mục con. Bấm "Tạo lại thư mục" để tạo cho mọi trang và
              nhóm.
            </div>
          ) : (
            <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
              {data.folders.map((f, i) => (
                <li
                  key={f.name}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 12,
                    padding: '12px 0',
                    borderTop: i === 0 ? 0 : `1px solid ${p.rowLine}`,
                  }}
                >
                  <Tag
                    color={f.pageOrGroup === 'group' ? p.lilac : p.text}
                    bg={f.pageOrGroup === 'group' ? alpha(p.lilac) : p.chip}
                  >
                    {f.pageOrGroup === 'group' ? 'NHÓM' : 'TRANG'}
                  </Tag>
                  <span
                    style={{
                      flex: 1,
                      minWidth: 0,
                      fontSize: 14,
                      fontWeight: 600,
                      wordBreak: 'break-all',
                    }}
                  >
                    {f.name}
                  </span>
                  <span
                    style={{
                      flex: 'none',
                      fontSize: 13,
                      fontWeight: f.pendingFiles > 0 ? 700 : 500,
                      color: f.pendingFiles > 0 ? p.amber : p.dim,
                    }}
                  >
                    {f.pendingFiles} đang chờ
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section
          aria-label="Nhập gần đây"
          style={{ ...panelStyle(p), flex: '3 1 440px', minWidth: 0 }}
        >
          <SectionTitle>Nhập gần đây</SectionTitle>
          {data.recent.length === 0 ? (
            <div style={{ color: p.muted, fontSize: 14 }}>
              Chưa nhập file nào.
            </div>
          ) : (
            <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
              {data.recent.map((r, i) => (
                <RecentRow
                  key={`${r.at}-${r.file}`}
                  entry={r}
                  first={i === 0}
                />
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  )
}
