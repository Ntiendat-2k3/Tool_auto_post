import type { PoolDto } from '@tap/shared'
import { Input, Popconfirm } from 'antd'
import { useState } from 'react'
import { pillStyle, usePalette } from '../../../shared/ui/atoms/design'

/** Danh sách kho của một loại: chọn kho, tạo, đổi tên, xoá. */
export function PoolList({
  pools,
  kindLabel,
  selectedId,
  onSelect,
  onCreate,
  onRename,
  onDelete,
  busy = false,
  deletingId = null,
}: {
  pools: PoolDto[]
  kindLabel: string
  selectedId: string | null
  onSelect: (id: string) => void
  onCreate: (name: string) => Promise<unknown>
  onRename: (id: string, name: string) => Promise<unknown>
  onDelete: (id: string) => void
  busy?: boolean
  /** Kho đang xoá: nút Xoá bị khoá. */
  deletingId?: string | null
}) {
  const p = usePalette()
  const [newName, setNewName] = useState('')
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(
    null,
  )

  const create = async () => {
    const name = newName.trim()
    if (!name) return
    try {
      await onCreate(name)
      setNewName('')
    } catch {
      // Lỗi do nơi gọi hiển thị.
    }
  }

  const saveRename = async () => {
    if (!editing?.name.trim()) return
    try {
      await onRename(editing.id, editing.name.trim())
      setEditing(null)
    } catch {
      // Lỗi do nơi gọi hiển thị.
    }
  }

  const linkBtn = (color: string) => ({
    padding: 0,
    border: 0,
    background: 'transparent',
    color,
    fontFamily: 'inherit',
    fontSize: 13,
    fontWeight: 600,
    cursor: 'pointer',
  })

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {pools.length === 0 && (
        <div style={{ color: p.muted, fontSize: 14 }}>
          Chưa có kho {kindLabel.toLowerCase()} nào.
        </div>
      )}
      {pools.map((pool) => {
        const on = pool.id === selectedId
        if (editing?.id === pool.id) {
          return (
            <div key={pool.id} style={{ display: 'flex', gap: 8 }}>
              <Input
                aria-label="Tên kho"
                autoFocus
                value={editing.name}
                onChange={(e) =>
                  setEditing({ id: pool.id, name: e.target.value })
                }
                onPressEnter={saveRename}
              />
              <button
                type="button"
                disabled={busy}
                onClick={saveRename}
                style={{ ...pillStyle(p, 'primary', 32), fontSize: 13 }}
              >
                Lưu
              </button>
              <button
                type="button"
                onClick={() => setEditing(null)}
                style={{ ...pillStyle(p, 'outline', 32), fontSize: 13 }}
              >
                Huỷ
              </button>
            </div>
          )
        }
        return (
          <div
            key={pool.id}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              padding: '12px 14px',
              borderRadius: 8,
              background: on ? p.sel : 'transparent',
              border: `1px solid ${on ? p.accent : p.rowLine}`,
            }}
          >
            <button
              type="button"
              aria-pressed={on}
              onClick={() => onSelect(pool.id)}
              style={{
                flex: 1,
                minWidth: 0,
                padding: 0,
                border: 0,
                background: 'transparent',
                color: p.text,
                fontFamily: 'inherit',
                textAlign: 'left',
                cursor: 'pointer',
              }}
            >
              <div style={{ fontSize: 15, fontWeight: 700 }}>{pool.name}</div>
              <div
                style={{
                  fontSize: 13,
                  color: pool.itemCount === 0 ? p.amber : p.muted,
                }}
              >
                {pool.itemCount === 0
                  ? 'Trống, chưa có mục'
                  : `${pool.itemCount} mục`}
              </div>
            </button>
            <button
              type="button"
              onClick={() => setEditing({ id: pool.id, name: pool.name })}
              style={linkBtn(p.accentText)}
            >
              Đổi tên
            </button>
            <Popconfirm
              title={`Xoá kho "${pool.name}"?`}
              description="Mọi mục trong kho và các chỗ đang gán kho này sẽ bị bỏ."
              okText="Xoá"
              cancelText="Huỷ"
              okButtonProps={{ danger: true }}
              onConfirm={() => onDelete(pool.id)}
            >
              <button
                type="button"
                disabled={deletingId === pool.id}
                style={{
                  ...linkBtn(p.rose),
                  opacity: deletingId === pool.id ? 0.5 : 1,
                  cursor: deletingId === pool.id ? 'not-allowed' : 'pointer',
                }}
              >
                {deletingId === pool.id ? 'Đang xoá...' : 'Xoá'}
              </button>
            </Popconfirm>
          </div>
        )
      })}
      <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
        <Input
          aria-label="Tên kho mới"
          size="large"
          value={newName}
          placeholder={`Tên kho ${kindLabel.toLowerCase()} mới`}
          onChange={(e) => setNewName(e.target.value)}
          onPressEnter={create}
        />
        <button
          type="button"
          disabled={busy || !newName.trim()}
          onClick={create}
          style={{
            ...pillStyle(p, 'outline', 40),
            fontFamily: 'inherit',
            flex: 'none',
            opacity: busy || !newName.trim() ? 0.5 : 1,
          }}
        >
          Tạo kho
        </button>
      </div>
    </div>
  )
}
