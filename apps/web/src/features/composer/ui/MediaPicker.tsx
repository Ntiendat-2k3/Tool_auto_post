import { DeleteOutlined, PictureOutlined } from '@ant-design/icons'
import { Button } from 'antd'
import { useRef } from 'react'
import { PALETTE } from '../../../app/theme'
import { useThemeMode } from '../../../app/theme-mode'

export type MediaItem = {
  uid: string
  name: string
  status: 'uploading' | 'done' | 'error'
  mediaId?: string
  warnings: string[]
  error?: string
}

export function MediaPicker({
  multiple,
  accept,
  items,
  onPick,
  onRemove,
}: {
  multiple: boolean
  accept: string
  items: MediaItem[]
  onPick: (files: File[]) => void
  onRemove: (uid: string) => void
}) {
  const { mode } = useThemeMode()
  const p = PALETTE[mode]
  const input = useRef<HTMLInputElement>(null)
  return (
    <div>
      <input
        ref={input}
        type="file"
        hidden
        data-testid="media-input"
        accept={accept}
        multiple={multiple}
        onChange={(e) => {
          onPick(Array.from(e.target.files ?? []))
          e.target.value = ''
        }}
      />
      <Button
        shape="round"
        icon={<PictureOutlined />}
        onClick={() => input.current?.click()}
      >
        {multiple ? 'Chọn ảnh' : 'Chọn tệp'}
      </Button>
      <ul style={{ listStyle: 'none', margin: '12px 0 0', padding: 0 }}>
        {items.map((it, i) => (
          <li
            key={it.uid}
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: 10,
              padding: '8px 0',
              borderBottom: `1px solid ${p.rowLine}`,
            }}
          >
            <span style={{ color: p.dim, fontWeight: 700 }}>{i + 1}</span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ wordBreak: 'break-all' }}>{it.name}</div>
              {it.status === 'uploading' && (
                <div style={{ color: p.muted, fontSize: 12 }}>
                  Đang tải lên...
                </div>
              )}
              {it.status === 'error' && (
                <div style={{ color: p.rose, fontSize: 12 }}>{it.error}</div>
              )}
              {it.warnings.map((w) => (
                <div key={w} style={{ color: p.amber, fontSize: 12 }}>
                  {w}
                </div>
              ))}
            </div>
            <Button
              type="text"
              shape="circle"
              aria-label={`Xoá ${it.name}`}
              icon={<DeleteOutlined />}
              onClick={() => onRemove(it.uid)}
            />
          </li>
        ))}
      </ul>
    </div>
  )
}
