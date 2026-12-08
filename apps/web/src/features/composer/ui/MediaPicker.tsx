import { DeleteOutlined } from '@ant-design/icons'
import { Button } from 'antd'
import { useRef, useState } from 'react'
import { usePalette } from '../../../shared/ui/atoms/design'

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
  hint,
  items,
  onPick,
  onRemove,
}: {
  multiple: boolean
  accept: string
  hint?: string
  items: MediaItem[]
  onPick: (files: File[]) => void
  onRemove: (uid: string) => void
}) {
  const p = usePalette()
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  const open = () => input.current?.click()
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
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
      <button
        type="button"
        onClick={open}
        onDragOver={(e) => {
          e.preventDefault()
          setOver(true)
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault()
          setOver(false)
          onPick(Array.from(e.dataTransfer.files))
        }}
        style={{
          boxSizing: 'border-box',
          width: '100%',
          minHeight: 96,
          padding: 18,
          borderRadius: 8,
          border: `1.5px dashed ${over ? p.accent : p.lineStrong}`,
          background: over ? p.sel : 'transparent',
          color: p.text,
          fontFamily: 'inherit',
          textAlign: 'left',
          cursor: 'pointer',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          gap: 6,
        }}
      >
        <span style={{ fontSize: 15, fontWeight: 600 }}>
          Kéo thả {multiple ? 'ảnh' : 'tệp'} vào đây, hoặc{' '}
          <span style={{ color: p.accentText }}>chọn từ máy</span>
        </span>
        {hint && <span style={{ fontSize: 13, color: p.muted }}>{hint}</span>}
      </button>
      {items.length > 0 && (
        <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {items.map((it, i) => (
            <li
              key={it.uid}
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: 12,
                padding: '10px 0',
                borderTop: `1px solid ${p.rowLine}`,
              }}
            >
              <span
                style={{
                  width: 22,
                  color: p.dim,
                  fontWeight: 700,
                  fontSize: 13,
                  paddingTop: 2,
                }}
              >
                {String(i + 1).padStart(2, '0')}
              </span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div
                  style={{
                    fontSize: 14,
                    fontWeight: 600,
                    wordBreak: 'break-all',
                  }}
                >
                  {it.name}
                </div>
                {it.status === 'uploading' && (
                  <div style={{ color: p.muted, fontSize: 13 }}>
                    Đang tải lên...
                  </div>
                )}
                {it.status === 'done' && it.warnings.length === 0 && (
                  <div style={{ color: p.mint, fontSize: 13, fontWeight: 600 }}>
                    Đã tải lên, hợp lệ
                  </div>
                )}
                {it.status === 'error' && (
                  <div style={{ color: p.rose, fontSize: 13 }}>{it.error}</div>
                )}
                {it.warnings.map((w) => (
                  <div key={w} style={{ color: p.amber, fontSize: 13 }}>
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
      )}
    </div>
  )
}
