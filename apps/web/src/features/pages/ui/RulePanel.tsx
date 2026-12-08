import { DeleteOutlined } from '@ant-design/icons'
import {
  INTERVAL_PRESETS,
  QUIET_HOURS,
  type ScheduleRule,
  scheduleRuleSchema,
} from '@tap/shared'
import { Button, InputNumber, TimePicker } from 'antd'
import dayjs from 'dayjs'
import { type ReactNode, useId, useState } from 'react'
import type { Palette } from '../../../app/theme'
import {
  Choice,
  ChoiceGroup,
  Segmented,
  usePalette,
} from '../../../shared/ui/atoms/design'
import type { RuleSource } from '../rules.api'

const TIME_FORMAT = 'HH:mm'
const MIN_INTERVAL = 5
const MAX_INTERVAL = 7 * 24 * 60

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

type RuleType = ScheduleRule['type']
type Row = { key: number; timeOfDay: string; weekdays: number[] }

/** 360 ⇒ "6 giờ", 1440 ⇒ "1 ngày", 90 ⇒ "1 giờ 30 phút". */
export function formatMinutes(m: number): string {
  if (m % 1440 === 0) return `${m / 1440} ngày`
  if (m < 60) return `${m} phút`
  const h = Math.floor(m / 60)
  return m % 60 === 0 ? `${h} giờ` : `${h} giờ ${m % 60} phút`
}

/** Tóm tắt một dòng cho thẻ trang: "Mỗi 6 giờ" hoặc "09:30 · 13:00". */
export function describeRule(rule: ScheduleRule | null): string {
  if (!rule) return 'Chưa có quy tắc'
  if (rule.type === 'interval')
    return `Mỗi ${formatMinutes(rule.intervalMinutes)}`
  return [...new Set(rule.slots.map((s) => s.timeOfDay))].sort().join(' · ')
}

function SwitchRow({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string
  hint: string
  checked: boolean
  onChange: (v: boolean) => void
}) {
  const p = usePalette()
  return (
    <label
      className="choice"
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 16,
        minHeight: 52,
        cursor: 'pointer',
      }}
    >
      <input
        type="checkbox"
        role="switch"
        aria-checked={checked}
        className="sr-only"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        <span style={{ fontSize: 15, fontWeight: 600 }}>{label}</span>
        <span style={{ fontSize: 12, color: p.muted }}>{hint}</span>
      </span>
      <span
        aria-hidden="true"
        style={{
          flex: 'none',
          width: 46,
          height: 26,
          borderRadius: 13,
          boxSizing: 'border-box',
          padding: 3,
          display: 'flex',
          justifyContent: checked ? 'flex-end' : 'flex-start',
          background: checked ? p.accent : p.inputBorder,
        }}
      >
        <span
          style={{
            width: 20,
            height: 20,
            borderRadius: 10,
            background: checked ? p.onAccent : p.muted,
          }}
        />
      </span>
    </label>
  )
}

function SlotRows({
  rows,
  setRows,
}: {
  rows: Row[]
  setRows: (fn: (rs: Row[]) => Row[]) => void
}) {
  const p = usePalette()
  const update = (key: number, patch: Partial<Row>) =>
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)))
  const toggle = (r: Row, day: number) =>
    update(r.key, {
      weekdays: r.weekdays.includes(day)
        ? r.weekdays.filter((d) => d !== day)
        : [...r.weekdays, day],
    })
  const add = () =>
    setRows((rs) => [
      ...rs,
      {
        key: Math.max(-1, ...rs.map((r) => r.key)) + 1,
        timeOfDay: '08:00',
        weekdays: [1, 2, 3, 4, 5, 6, 0],
      },
    ])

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
        + Thêm giờ
      </button>
    </div>
  )
}

function presetStyle(p: Palette, on: boolean) {
  return {
    minHeight: 40,
    padding: '0 14px',
    borderRadius: 999,
    fontSize: 13,
    fontWeight: 600,
    border: `1px solid ${on ? p.accent : p.lineStrong}`,
    background: on ? p.accent : 'transparent',
    color: on ? p.onAccent : p.text,
  }
}

const SOURCE_LABEL: Record<RuleSource, string> = {
  page: 'Quy tắc riêng của trang',
  group: 'Theo nhóm',
  global: 'Theo mặc định chung',
}

export function RulePanel({
  value,
  onSave,
  saving = false,
  source,
  groupName,
  onUseInherited,
  inheritLabel = 'Dùng quy tắc mặc định chung',
  inheriting = false,
}: {
  /** Quy tắc đang áp dụng (null ⇒ form mặc định). */
  value: ScheduleRule | null
  onSave: (rule: ScheduleRule) => void
  saving?: boolean
  /** Nguồn của quy tắc; không truyền thì không hiện (vd chọn nhiều trang). */
  source?: RuleSource | null
  groupName?: string | null
  /** Có ⇒ hiện nút bỏ quy tắc riêng để dùng quy tắc của nhóm/mặc định. */
  onUseInherited?: () => void
  /** Nhãn nút: "Dùng quy tắc của nhóm" chỉ khi nhóm thật sự có quy tắc. */
  inheritLabel?: string
  inheriting?: boolean
}) {
  const p = usePalette()
  const minutesId = useId()
  const [type, setType] = useState<RuleType>(value?.type ?? 'interval')
  const [minutes, setMinutes] = useState<number | null>(
    value?.type === 'interval' ? value.intervalMinutes : 60,
  )
  const [rows, setRows] = useState<Row[]>(() =>
    value?.type === 'fixed_slots'
      ? value.slots.map((s, i) => ({ key: i, ...s }))
      : [],
  )
  const [first, setFirst] = useState(value?.firstPostImmediately ?? false)
  const [quiet, setQuiet] = useState(value?.quietHours ?? false)

  const common = { firstPostImmediately: first, quietHours: quiet }
  const draft =
    type === 'interval'
      ? { type, intervalMinutes: minutes ?? 0, ...common }
      : {
          type,
          slots: rows.map((r) => ({
            timeOfDay: r.timeOfDay,
            weekdays: [...r.weekdays].sort((a, b) => a - b),
          })),
          ...common,
        }
  const parsed = scheduleRuleSchema.safeParse(draft)
  const valid =
    parsed.success &&
    (type === 'interval' || rows.every((r) => r.weekdays.length > 0))
  const disabled = !valid || saving

  let sourceText: ReactNode = null
  if (source !== undefined) {
    sourceText =
      source === null
        ? 'Chưa có quy tắc nào, bài mới chưa được xếp giờ tự động.'
        : source === 'group' && groupName
          ? `${SOURCE_LABEL.group} "${groupName}"`
          : SOURCE_LABEL[source]
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      {sourceText && (
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            padding: '12px 14px',
            borderRadius: 8,
            background: p.card2,
            fontSize: 13,
            color: p.text2,
          }}
        >
          <span>
            Đang dùng: <strong style={{ color: p.text }}>{sourceText}</strong>
          </span>
          {onUseInherited && (
            <Button
              size="small"
              shape="round"
              loading={inheriting}
              onClick={onUseInherited}
            >
              {inheritLabel}
            </Button>
          )}
        </div>
      )}
      <div>
        <div
          style={{
            marginBottom: 10,
            fontSize: 13,
            fontWeight: 700,
            color: p.muted,
          }}
        >
          Kiểu quy tắc
        </div>
        <Segmented<RuleType>
          label="Kiểu quy tắc"
          stretch
          value={type}
          onChange={setType}
          options={[
            { value: 'interval', label: 'Khoảng nghỉ' },
            { value: 'fixed_slots', label: 'Khung giờ cố định' },
          ]}
        />
      </div>
      {type === 'interval' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <span style={{ fontSize: 13, fontWeight: 700, color: p.muted }}>
            Cách nhau
          </span>
          <ChoiceGroup label="Cách nhau">
            {INTERVAL_PRESETS.map((m) => (
              <Choice
                key={m}
                type="radio"
                name="interval-preset"
                checked={minutes === m}
                onChange={() => setMinutes(m)}
                style={presetStyle(p, minutes === m)}
              >
                {formatMinutes(m)}
              </Choice>
            ))}
          </ChoiceGroup>
          <label
            htmlFor={minutesId}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              fontSize: 13,
              color: p.muted,
            }}
          >
            Hoặc tự nhập
            <InputNumber
              id={minutesId}
              min={MIN_INTERVAL}
              max={MAX_INTERVAL}
              precision={0}
              value={minutes}
              onChange={(v) => setMinutes(v)}
              suffix="phút"
              style={{ width: 140 }}
            />
          </label>
          <span style={{ fontSize: 12, color: p.dim }}>
            Từ {MIN_INTERVAL} phút đến {formatMinutes(MAX_INTERVAL)}.
          </span>
        </div>
      ) : (
        <SlotRows rows={rows} setRows={setRows} />
      )}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <SwitchRow
          label="Bài đầu tiên đăng ngay"
          hint="Không chờ tới khung kế tiếp"
          checked={first}
          onChange={setFirst}
        />
        <SwitchRow
          label={`Không đăng ban đêm (${QUIET_HOURS.start}–${QUIET_HOURS.end})`}
          hint={`Giờ rơi vào ban đêm thì dời sang ${QUIET_HOURS.end}`}
          checked={quiet}
          onChange={setQuiet}
        />
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <span style={{ fontSize: 13, color: p.muted }}>
          Đổi quy tắc chỉ áp dụng cho bài mới. Bài đã xếp giờ giữ nguyên.
        </span>
        <button
          type="button"
          disabled={disabled}
          onClick={() => parsed.success && onSave(parsed.data)}
          style={{
            minHeight: 54,
            border: 0,
            borderRadius: 999,
            background: p.accent,
            color: p.onAccent,
            fontFamily: 'inherit',
            fontSize: 16,
            fontWeight: 800,
            cursor: disabled ? 'not-allowed' : 'pointer',
            opacity: disabled ? 0.5 : 1,
          }}
        >
          {saving ? 'Đang lưu...' : 'Lưu quy tắc'}
        </button>
      </div>
    </div>
  )
}
