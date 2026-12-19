import { Input, Table } from 'antd'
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

/** Thư mục con chứa file, tính từ thư mục gốc; '' = nằm ngay ở gốc. */
function folderOf(dir: string, file: string): string {
  const norm = (x: string) => x.replace(/\\/g, '/').replace(/\/+$/, '')
  const root = norm(dir)
  const path = norm(file)
  const rest = path.toLowerCase().startsWith(`${root.toLowerCase()}/`)
    ? path.slice(root.length + 1)
    : path
  const parts = rest.split('/')
  return parts.length > 1 ? (parts[0] ?? '') : ''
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
  const [onlyErrors, setOnlyErrors] = useState(false)
  const [folder, setFolder] = useState<string | null>(null)
  const [logPage, setLogPage] = useState(1)
  const folderName = (name: string, kind: string) =>
    kind === 'root' ? '' : name
  const recent = data.recent.filter(
    (r) =>
      (!onlyErrors || recentTone(p, r.result).label === 'LỖI') &&
      (folder === null || folderOf(data.dir, r.file) === folder),
  )
  const countFor = (name: string) =>
    data.recent.filter((r) => folderOf(data.dir, r.file) === name).length
  const pickFolder = (name: string | null) => {
    setFolder(name)
    setLogPage(1)
  }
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
          Thả MP4 / MOV vào thư mục gốc → chỉ lưu kho. Thả vào thư mục của trang
          → tạo bài theo quy tắc. Gemini viết caption (có thể tính phí); lỗi thì
          dùng tên file và chỉ lưu nháp.
        </p>
      </section>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 20 }}>
        <section
          aria-label="File chờ theo thư mục"
          style={{
            ...panelStyle(p),
            flex: '1 1 300px',
            maxWidth: 380,
            minWidth: 0,
            alignSelf: 'flex-start',
          }}
        >
          <SectionTitle>File chờ theo thư mục</SectionTitle>
          <div style={{ fontSize: 13, color: p.muted, marginBottom: 8 }}>
            {pending} file đang chờ nhập
          </div>
          {data.folders.length === 0 ? (
            <div style={{ color: p.muted, fontSize: 14 }}>
              Chưa có thư mục con. Bấm "Tạo lại thư mục" để tạo cho mọi trang.
            </div>
          ) : (
            <ul
              aria-label="Lọc nhật ký theo thư mục"
              style={{ listStyle: 'none', margin: 0, padding: 0 }}
            >
              <li>
                <button
                  type="button"
                  aria-pressed={folder === null}
                  onClick={() => pickFolder(null)}
                  style={folderButton(p, folder === null)}
                >
                  <span style={{ flex: 1, fontSize: 14, fontWeight: 600 }}>
                    Tất cả thư mục
                  </span>
                  <span style={{ fontSize: 13, color: p.dim }}>
                    {data.recent.length} lượt
                  </span>
                </button>
              </li>
              {data.folders.map((f) => {
                const key = folderName(f.name, f.pageOrGroup)
                const active = folder === key
                return (
                  <li key={f.name}>
                    <button
                      type="button"
                      aria-pressed={active}
                      onClick={() => pickFolder(active ? null : key)}
                      style={folderButton(p, active)}
                    >
                      <Tag color={p.text} bg={p.chip}>
                        {f.pageOrGroup === 'root' ? 'KHO' : 'TRANG'}
                      </Tag>
                      <span
                        style={{
                          flex: '1 1 auto',
                          minWidth: 0,
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'flex-start',
                          textAlign: 'left',
                        }}
                      >
                        <span
                          style={{
                            fontSize: 14,
                            fontWeight: 600,
                            overflowWrap: 'anywhere',
                          }}
                        >
                          {f.name}
                        </span>
                        <small
                          style={{
                            fontSize: 12,
                            fontWeight: f.pendingFiles > 0 ? 700 : 500,
                            color: f.pendingFiles > 0 ? p.amber : p.dim,
                          }}
                        >
                          {f.pendingFiles} chờ nhập · {countFor(key)} lượt
                        </small>
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </section>

        <section
          aria-label="Nhật ký nhập"
          style={{ ...panelStyle(p), flex: '999 1 520px', minWidth: 0 }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
            }}
          >
            <SectionTitle>
              Nhật ký nhập
              {folder !== null && (
                <span style={{ fontSize: 14, fontWeight: 500, color: p.muted }}>
                  {' '}
                  · {folder || 'thư mục gốc'}
                </span>
              )}
            </SectionTitle>
            <label
              style={{ fontSize: 13, color: p.muted, display: 'flex', gap: 6 }}
            >
              <input
                type="checkbox"
                checked={onlyErrors}
                onChange={(e) => {
                  setOnlyErrors(e.target.checked)
                  setLogPage(1)
                }}
              />
              Chỉ lỗi
            </label>
          </div>
          {!!data.groupFolderFiles?.length && (
            <details style={{ marginBottom: 16, overflowWrap: 'anywhere' }}>
              <summary style={{ cursor: 'pointer', color: p.amber }}>
                {data.groupFolderFiles.length} video trong thư mục nhóm cũ
              </summary>
              <p>
                Tính năng nhóm trang đã bỏ nên các video này không được nhập.
                Hãy chuyển chúng sang thư mục của trang.
              </p>
              {data.groupFolderFiles.map((path) => (
                <div key={path}>{path}</div>
              ))}
            </details>
          )}
          {!!data.legacyFiles?.length && (
            <details style={{ marginBottom: 16, overflowWrap: 'anywhere' }}>
              <summary style={{ cursor: 'pointer', color: p.amber }}>
                {data.legacyFiles.length} video cũ cần kiểm tra
              </summary>
              <p>
                Video đã có file caption đi kèm. Ứng dụng giữ nguyên và bỏ qua
                khi nhập.
              </p>
              {data.legacyFiles.map((path) => (
                <div key={path}>{path}</div>
              ))}
            </details>
          )}
          <Table<InboxRecent>
            size="small"
            rowKey={(r) => `${r.at}-${r.file}`}
            dataSource={recent}
            scroll={{ x: 560 }}
            locale={{
              emptyText: onlyErrors ? 'Không có lỗi.' : 'Chưa nhập file nào.',
            }}
            pagination={{
              current: logPage,
              pageSize: 20,
              onChange: setLogPage,
              showSizeChanger: false,
              hideOnSinglePage: true,
              showTotal: (total, [from, to]) => `${from}–${to} / ${total} lượt`,
            }}
            columns={[
              {
                title: 'Kết quả',
                key: 'tone',
                width: 104,
                render: (_, r) => {
                  const tone = recentTone(p, r.result)
                  return (
                    <Tag color={tone.color} bg={alpha(tone.color)}>
                      {tone.label}
                    </Tag>
                  )
                },
              },
              {
                title: 'File',
                key: 'file',
                render: (_, r) => (
                  <div style={{ minWidth: 0 }}>
                    <div
                      title={r.file}
                      style={{ fontWeight: 600, wordBreak: 'break-all' }}
                    >
                      {baseName(r.file)}
                    </div>
                    <div style={{ fontSize: 12, color: p.muted }}>
                      {resultDetail(r.result)}
                    </div>
                  </div>
                ),
              },
              ...(folder === null
                ? [
                    {
                      title: 'Thư mục',
                      key: 'folder',
                      width: 180,
                      render: (_: unknown, r: InboxRecent) => (
                        <span style={{ fontSize: 13, wordBreak: 'break-all' }}>
                          {folderOf(data.dir, r.file) || 'Gốc'}
                        </span>
                      ),
                    },
                  ]
                : []),
              {
                title: 'Thời gian',
                key: 'at',
                width: 130,
                render: (_, r) => (
                  <span
                    style={{ fontSize: 13, color: p.dim, whiteSpace: 'nowrap' }}
                  >
                    {formatVn(r.at, 'DD/MM HH:mm:ss')}
                  </span>
                ),
              },
            ]}
          />
        </section>
      </div>
    </div>
  )
}

function folderButton(p: Palette, active: boolean) {
  return {
    display: 'flex',
    alignItems: 'center',
    gap: 10,
    width: '100%',
    padding: '10px 12px',
    margin: '2px 0',
    border: 0,
    borderRadius: 10,
    cursor: 'pointer',
    fontFamily: 'inherit',
    color: p.text,
    background: active ? p.sel : 'transparent',
    outline: active ? `1px solid ${p.accent}` : 'none',
  } as const
}
