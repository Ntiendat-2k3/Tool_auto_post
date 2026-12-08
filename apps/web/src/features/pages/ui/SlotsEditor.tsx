import { DeleteOutlined } from '@ant-design/icons'
import type { SlotDto } from '@tap/shared'
import { Button, TimePicker } from 'antd'
import dayjs from 'dayjs'
import { useState } from 'react'
import { usePalette } from '../../../shared/ui/atoms/design'

const TIME_FORMAT = 'HH:mm'

// Thứ hiển thị T2..T7, CN theo thứ tự tuần Việt Nam; giá trị 1..6, 0.
const DAYS: { label: string; value: number }[] = [
  { label: 'T2', value: 1 },
  { label: 'T3', value: 2 },
  { label: 'T4', value: 3 },
  { label: 'T5', value: 4 },
  { label: 'T6', value: 5 },
  { label: 'T7', value: 6 },
  { label: 'CN', value: 0 },
]

type Row = { key: number; id?: string; timeOfDay: string; weekdays: number[] }

export function SlotsEditor({
  value,
  onSave,
  saving = false,
}: {
  value: SlotDto[]
  onSave: (slots: SlotDto[]) => void
  saving?: boolean
}) {
  const p = usePalette()
  const [nextKey, setNextKey] = useState(value.length)
  const [rows, setRows] = useState<Row[]>(() =>
    value.map((s, i) => ({ key: i, ...s })),
  )

  const update = (key: number, patch: Partial<Row>) =>
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)))

  const toggle = (r: Row, day: number) =>
    update(r.key, {
      weekdays: r.weekdays.includes(day)
        ? r.weekdays.filter((d) => d !== day)
        : [...r.weekdays, day],
    })

  const add = () => {
    setRows((rs) => [
      ...rs,
      { key: nextKey, timeOfDay: '08:00', weekdays: [1, 2, 3, 4, 5] },
    ])
    setNextKey(nextKey + 1)
  }

  const invalid = rows.some((r) => !r.timeOfDay || r.weekdays.length === 0)

  const save = () =>
    onSave(
      rows.map((r) => ({
        ...(r.id ? { id: r.id } : {}),
        timeOfDay: r.timeOfDay,
        weekdays: [...r.weekdays].sort((a, b) => a - b),
      })),
    )

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <span style={{ fontSize: 13, fontWeight: 700, color: p.muted }}>
        Khung giờ mỗi ngày
      </span>
      {rows.length === 0 && (
        <div style={{ color: p.muted, fontSize: 13 }}>
          Chưa có khung giờ nào.
        </div>
      )}
      {rows.map((r) => (
        <div
          key={r.key}
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: 10,
            padding: '10px 12px',
            borderRadius: 8,
            background: p.inputBg,
            border: `1px solid ${p.inputBorder}`,
          }}
        >
          <TimePicker
            format={TIME_FORMAT}
            allowClear={false}
            needConfirm={false}
            value={dayjs(r.timeOfDay, TIME_FORMAT)}
            onChange={(d) =>
              update(r.key, { timeOfDay: d ? d.format(TIME_FORMAT) : '' })
            }
          />
          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
            {DAYS.map((d) => {
              const on = r.weekdays.includes(d.value)
              return (
                <button
                  key={d.value}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggle(r, d.value)}
                  style={{
                    minWidth: 36,
                    minHeight: 32,
                    border: `1px solid ${on ? p.accent : p.lineStrong}`,
                    borderRadius: 6,
                    background: on ? p.accent : 'transparent',
                    color: on ? p.onAccent : p.text,
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {d.label}
                </button>
              )
            })}
          </div>
          <Button
            type="text"
            shape="round"
            aria-label="Xoá khung giờ"
            icon={<DeleteOutlined />}
            onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}
          />
        </div>
      ))}
      <button
        type="button"
        onClick={add}
        style={{
          minHeight: 44,
          padding: '0 16px',
          borderRadius: 6,
          border: `1.5px dashed ${p.lineStrong}`,
          background: 'transparent',
          color: p.text,
          fontFamily: 'inherit',
          fontSize: 14,
          fontWeight: 600,
          cursor: 'pointer',
        }}
      >
        + Thêm khung giờ
      </button>
      <button
        type="button"
        disabled={invalid || saving}
        onClick={save}
        style={{
          marginTop: 14,
          minHeight: 54,
          border: 0,
          borderRadius: 999,
          background: p.accent,
          color: p.onAccent,
          fontFamily: 'inherit',
          fontSize: 16,
          fontWeight: 800,
          cursor: invalid || saving ? 'not-allowed' : 'pointer',
          opacity: invalid || saving ? 0.5 : 1,
        }}
      >
        {saving ? 'Đang lưu...' : 'Lưu khung giờ'}
      </button>
    </div>
  )
}
