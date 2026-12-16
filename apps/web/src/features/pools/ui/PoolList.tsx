import type { PoolDto, PoolKind, PoolStrategy } from '@tap/shared'
import { Input, Popconfirm } from 'antd'
import { useState } from 'react'
import {
  fieldLabelStyle,
  pillStyle,
  Segmented,
  Tag,
  usePalette,
} from '../../../shared/ui/atoms/design'

/** Danh sách kho của một loại: chọn kho, tạo, đổi tên, đổi chiến lược, xoá. */
export function PoolList({
  pools,
  allPools = [],
  kind,
  kindLabel,
  selectedId,
  onSelect,
  onCreate,
  onRename,
  onChangeStrategy,
  onDelete,
  busy = false,
  deletingId = null,
}: {
  pools: PoolDto[]
  /** Mọi kho (để tra tên Link Pool đang gắn hoặc đếm số kho đang liên kết tới Link Pool). */
  allPools?: PoolDto[]
  kind?: PoolKind
  kindLabel: string
  selectedId: string | null
  onSelect: (id: string) => void
  onCreate: (name: string, strategy?: PoolStrategy) => Promise<unknown>
  onRename: (id: string, name: string) => Promise<unknown>
  onChangeStrategy?: (id: string, strategy: PoolStrategy) => Promise<unknown>
  onDelete: (id: string) => void
  busy?: boolean
  /** Kho đang xoá: nút Xoá bị khoá. */
  deletingId?: string | null
}) {
  const p = usePalette()
  const resolvedKind: PoolKind = kind ?? pools[0]?.kind ?? 'caption'
  const supportsStrategy = resolvedKind !== 'link' && resolvedKind !== 'bio'
  const [newName, setNewName] = useState('')
  const [newStrategy, setNewStrategy] = useState<PoolStrategy>('random')
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(
    null,
  )

  const create = async () => {
    const name = newName.trim()
    if (!name) return
    try {
      await onCreate(name, supportsStrategy ? newStrategy : undefined)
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

  const supportsLinkPool = (k: PoolKind) => k === 'caption' || k === 'comment'

  const linkPoolName = (id: string | null | undefined) =>
    id ? (allPools.find((x) => x.id === id)?.name ?? null) : null

  const linkedCountForLinkPool = (linkPoolId: string) =>
    allPools.filter(
      (x) => supportsLinkPool(x.kind) && x.linkedLinkPoolId === linkPoolId,
    ).length

  const renderPoolRow = (pool: PoolDto) => {
    const on = pool.id === selectedId
    if (editing?.id === pool.id) {
      return (
        <div key={pool.id} style={{ display: 'flex', gap: 8 }}>
          <Input
            aria-label="Tên kho"
            autoFocus
            value={editing.name}
            onChange={(e) => setEditing({ id: pool.id, name: e.target.value })}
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

    const strategy: PoolStrategy = pool.strategy ?? 'random'
    const nextStrategy: PoolStrategy =
      strategy === 'sequential' ? 'random' : 'sequential'
    const attachedLinkName = supportsLinkPool(pool.kind)
      ? linkPoolName(pool.linkedLinkPoolId)
      : null
    const linkedUsers =
      pool.kind === 'link' ? linkedCountForLinkPool(pool.id) : 0

    return (
      <div
        key={pool.id}
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
          padding: '12px 14px',
          borderRadius: 8,
          background: on ? p.sel : 'transparent',
          border: `1px solid ${on ? p.accent : p.rowLine}`,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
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
          <div
            style={{ display: 'flex', gap: 10, flex: 'none', paddingTop: 2 }}
          >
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
        </div>

        {(supportsStrategy || attachedLinkName || linkedUsers > 0) && (
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              gap: 6,
            }}
          >
            {supportsStrategy &&
              (strategy === 'sequential' ? (
                <Tag color={p.lilac} bg="rgba(180,163,242,.16)">
                  Khớp STT
                </Tag>
              ) : (
                <Tag color={p.mint} bg="rgba(134,207,180,.14)">
                  Ngẫu nhiên
                </Tag>
              ))}
            {attachedLinkName && (
              <Tag color={p.sky} bg="rgba(142,193,240,.14)">
                Link: {attachedLinkName}
              </Tag>
            )}
            {linkedUsers > 0 && (
              <Tag color={p.sky} bg="rgba(142,193,240,.14)">
                Gắn {linkedUsers} kho
              </Tag>
            )}
            {supportsStrategy && onChangeStrategy && (
              <Popconfirm
                title={`Chuyển sang ${nextStrategy === 'sequential' ? 'Khớp STT' : 'Ngẫu nhiên'}?`}
                description="Mọi mục đang có được giữ nguyên. Khi dùng Khớp STT, các mục chưa đánh STT sẽ cần import lại."
                okText="Chuyển"
                cancelText="Huỷ"
                onConfirm={async () => {
                  try {
                    await onChangeStrategy(pool.id, nextStrategy)
                  } catch {
                    // React Query mutation error state already handled by page Alert.
                  }
                }}
              >
                <button
                  type="button"
                  disabled={busy}
                  style={{
                    ...linkBtn(p.muted),
                    marginLeft: 'auto',
                    fontSize: 12,
                  }}
                >
                  {nextStrategy === 'sequential'
                    ? 'Chuyển sang Khớp STT'
                    : 'Chuyển sang Ngẫu nhiên'}
                </button>
              </Popconfirm>
            )}
          </div>
        )}
      </div>
    )
  }

  const randomPools = pools.filter((x) => (x.strategy ?? 'random') === 'random')
  const sequentialPools = pools.filter((x) => x.strategy === 'sequential')

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {pools.length === 0 && (
        <div style={{ color: p.muted, fontSize: 14 }}>
          Chưa có kho {kindLabel.toLowerCase()} nào.
        </div>
      )}

      {supportsStrategy && pools.length > 0 ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {randomPools.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ ...fieldLabelStyle(p), marginBottom: 0 }}>
                Ngẫu nhiên ({randomPools.length})
              </div>
              {randomPools.map(renderPoolRow)}
            </div>
          )}
          {sequentialPools.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ ...fieldLabelStyle(p), marginBottom: 0 }}>
                Khớp STT ({sequentialPools.length})
              </div>
              {sequentialPools.map(renderPoolRow)}
            </div>
          )}
        </div>
      ) : (
        pools.map(renderPoolRow)
      )}

      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
          marginTop: 6,
          paddingTop: 12,
          borderTop: `1px solid ${p.rowLine}`,
        }}
      >
        {supportsStrategy && (
          <Segmented
            label="Chiến lược kho mới"
            value={newStrategy}
            onChange={setNewStrategy}
            stretch
            options={[
              { value: 'random', label: 'Ngẫu nhiên' },
              { value: 'sequential', label: 'Khớp STT' },
            ]}
          />
        )}
        <div style={{ display: 'flex', gap: 8 }}>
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
    </div>
  )
}
