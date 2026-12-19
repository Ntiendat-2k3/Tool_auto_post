import { DeleteOutlined } from '@ant-design/icons'
import {
  INTERVAL_PRESETS,
  NATURAL_DEFAULTS,
  type NaturalRule,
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
  SwitchRow,
  usePalette,
} from '../../../shared/ui/atoms/design'
import { type RuleSource, useRulePreview } from '../rules.api'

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
type Win = { key: number; start: string; end: string }

const toMin = (hhmm: string) => {
  const [h = 0, m = 0] = hhmm.split(':').map(Number)
  return h * 60 + m
}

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
  if (rule.type === 'natural') {
    const { min, max } = rule.postsPerDay
    return `Tự nhiên · ${min === max ? min : `${min}–${max}`} bài/ngày`
  }
  return [...new Set(rule.slots.map((s) => s.timeOfDay))].sort().join(' · ')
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

/** Số bài/ngày, các khung giờ và khoảng cách tối thiểu của quy tắc "Tự nhiên". */
function NaturalFields({
  perDay,
  setPerDay,
  wins,
  setWins,
  gap,
  setGap,
}: {
  perDay: { min: number | null; max: number | null }
  setPerDay: (v: { min: number | null; max: number | null }) => void
  wins: Win[]
  setWins: (fn: (ws: Win[]) => Win[]) => void
  gap: number | null
  setGap: (v: number | null) => void
}) {
  const p = usePalette()
  const gapId = useId()
  const total = wins.reduce(
    (sum, w) => sum + Math.max(0, toMin(w.end) - toMin(w.start)),
    0,
  )
  const perPost = perDay.max ? Math.floor(total / perDay.max) : 0
  const tight = gap !== null && perDay.max !== null && perPost < gap
  const label = { fontSize: 13, fontWeight: 700, color: p.muted }
  const update = (key: number, patch: Partial<Win>) =>
    setWins((ws) => ws.map((w) => (w.key === key ? { ...w, ...patch } : w)))
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <span style={label}>Số bài mỗi ngày từ</span>
        <InputNumber
          aria-label="Số bài mỗi ngày tối thiểu"
          min={1}
          max={10}
          precision={0}
          value={perDay.min}
          onChange={(v) => setPerDay({ ...perDay, min: v })}
          style={{ width: 80 }}
        />
        <span style={label}>đến</span>
        <InputNumber
          aria-label="Số bài mỗi ngày tối đa"
          min={1}
          max={10}
          precision={0}
          value={perDay.max}
          onChange={(v) => setPerDay({ ...perDay, max: v })}
          style={{ width: 80 }}
        />
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <span style={label}>Khung giờ hoạt động</span>
        {wins.map((w) => (
          <div
            key={w.key}
            style={{ display: 'flex', alignItems: 'center', gap: 10 }}
          >
            <TimePicker
              aria-label="Bắt đầu"
              format={TIME_FORMAT}
              allowClear={false}
              needConfirm={false}
              value={dayjs(w.start, TIME_FORMAT)}
              onChange={(d) =>
                update(w.key, { start: d ? d.format(TIME_FORMAT) : '' })
              }
            />
            <span style={{ color: p.muted }}>–</span>
            <TimePicker
              aria-label="Kết thúc"
              format={TIME_FORMAT}
              allowClear={false}
              needConfirm={false}
              value={dayjs(w.end, TIME_FORMAT)}
              onChange={(d) =>
                update(w.key, { end: d ? d.format(TIME_FORMAT) : '' })
              }
            />
            <Button
              type="text"
              shape="round"
              aria-label="Xoá khung"
              icon={<DeleteOutlined />}
              disabled={wins.length <= 1}
              onClick={() => setWins((ws) => ws.filter((x) => x.key !== w.key))}
            />
          </div>
        ))}
        <Button
          type="dashed"
          onClick={() =>
            setWins((ws) => [
              ...ws,
              {
                key: Math.max(0, ...ws.map((x) => x.key)) + 1,
                start: '15:00',
                end: '16:00',
              },
            ])
          }
        >
          + Thêm khung
        </Button>
      </div>
      <label
        htmlFor={gapId}
        style={{ display: 'flex', alignItems: 'center', gap: 10, ...label }}
      >
        Cách nhau tối thiểu
        <InputNumber
          id={gapId}
          min={30}
          max={720}
          precision={0}
          value={gap}
          onChange={(v) => setGap(v)}
          suffix="phút"
          style={{ width: 140 }}
        />
      </label>
      {tight && (
        <span style={{ fontSize: 13, color: p.amber }}>
          Khung giờ hẹp: với {perDay.max} bài/ngày, mỗi bài chỉ có khoảng{' '}
          {perPost} phút. Hãy giảm khoảng cách xuống ≤ {perPost} phút hoặc mở
          rộng khung.
        </span>
      )}
    </div>
  )
}

/** Giờ đăng dự kiến 3 ngày tới của quy tắc đang soạn (chưa cần lưu). */
function RulePreview({
  pageId,
  rule,
}: {
  pageId: string
  rule: ScheduleRule | null
}) {
  const p = usePalette()
  const q = useRulePreview(pageId, rule)
  if (!rule) return null
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <span style={{ fontSize: 13, fontWeight: 700, color: p.muted }}>
        Dự kiến 3 ngày tới
      </span>
      {q.isLoading ? (
        <span style={{ fontSize: 13, color: p.dim }}>Đang tính...</span>
      ) : q.data && q.data.times.length > 0 ? (
        <span style={{ fontSize: 13, color: p.text2 }}>
          {q.data.times.map((t) => dayjs(t).format('DD/MM HH:mm')).join(' · ')}
        </span>
      ) : (
        <span style={{ fontSize: 13, color: p.dim }}>
          Không có giờ đăng nào trong 3 ngày tới.
        </span>
      )}
    </div>
  )
}

const SOURCE_LABEL: Record<RuleSource, string> = {
  page: 'Quy tắc riêng của trang',
  global: 'Theo mặc định chung',
}

export function RulePanel({
  value,
  onSave,
  saving = false,
  source,
  onRemove,
  removeLabel = 'Bỏ quy tắc',
  removeHint,
  removable = true,
  removing = false,
  previewPageId,
}: {
  /** Quy tắc đang áp dụng (null ⇒ form mặc định). */
  value: ScheduleRule | null
  onSave: (rule: ScheduleRule) => void
  saving?: boolean
  /** Nguồn của quy tắc; không truyền thì không hiện (vd chọn nhiều trang). */
  source?: RuleSource | null
  /** Có ⇒ hiện nút bỏ quy tắc đã lưu, rơi về quy tắc cấp trên. */
  onRemove?: () => void
  removeLabel?: string
  /** Sau khi bỏ thì dùng quy tắc nào, vd "Trang sẽ dùng quy tắc mặc định chung". */
  removeHint?: string
  /** false ⇒ nút khoá (chưa có quy tắc đã lưu ở cấp này); removeHint giải thích. */
  removable?: boolean
  removing?: boolean
  /** Có ⇒ hiện "Dự kiến 3 ngày tới" cho trang này. */
  previewPageId?: string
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
  const nat: NaturalRule = value?.type === 'natural' ? value : NATURAL_DEFAULTS
  const [perDay, setPerDay] = useState<{
    min: number | null
    max: number | null
  }>(nat.postsPerDay)
  const [wins, setWins] = useState<Win[]>(() =>
    nat.windows.map((w, i) => ({ key: i, ...w })),
  )
  const [gap, setGap] = useState<number | null>(nat.minGapMinutes)
  const [first, setFirst] = useState(value?.firstPostImmediately ?? false)
  // Quy tắc mới mặc định không đăng ban đêm.
  const [quiet, setQuiet] = useState(value?.quietHours ?? true)

  const common = { firstPostImmediately: first, quietHours: quiet }
  const draft =
    type === 'interval'
      ? { type, intervalMinutes: minutes ?? 0, ...common }
      : type === 'natural'
        ? {
            type,
            postsPerDay: { min: perDay.min ?? 0, max: perDay.max ?? 0 },
            windows: wins.map(({ start, end }) => ({ start, end })),
            minGapMinutes: gap ?? 0,
            ...common,
          }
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
    (type !== 'fixed_slots' || rows.every((r) => r.weekdays.length > 0))
  const disabled = !valid || saving

  let sourceText: ReactNode = null
  if (source !== undefined) {
    sourceText =
      source === null
        ? 'Chưa có quy tắc nào, bài mới chưa được xếp giờ tự động.'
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
            { value: 'natural', label: 'Tự nhiên' },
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
      ) : type === 'natural' ? (
        <NaturalFields
          perDay={perDay}
          setPerDay={setPerDay}
          wins={wins}
          setWins={setWins}
          gap={gap}
          setGap={setGap}
        />
      ) : (
        <SlotRows rows={rows} setRows={setRows} />
      )}
      {previewPageId && (
        <RulePreview
          pageId={previewPageId}
          rule={valid && parsed.success ? parsed.data : null}
        />
      )}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <SwitchRow
          label="Bài đầu tiên đăng ngay"
          hint={
            type === 'interval'
              ? 'Khi tắt, nếu hàng đợi của trang trống, bài đầu sẽ chờ đủ khoảng nghỉ.'
              : type === 'natural'
                ? 'Khi tắt, bài đầu chờ đến giờ ngẫu nhiên trong khung kế tiếp.'
                : 'Khi tắt, bài đầu chờ đến khung giờ kế tiếp.'
          }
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
        <div style={{ display: 'flex', gap: 10 }}>
          <button
            type="button"
            disabled={disabled}
            onClick={() => parsed.success && onSave(parsed.data)}
            style={{
              flex: 1,
              minHeight: 46,
              border: 0,
              borderRadius: 999,
              background: p.accent,
              color: p.onAccent,
              fontFamily: 'inherit',
              fontSize: 15,
              fontWeight: 800,
              cursor: disabled ? 'not-allowed' : 'pointer',
              opacity: disabled ? 0.5 : 1,
            }}
          >
            {saving ? 'Đang lưu...' : 'Lưu quy tắc'}
          </button>
          {onRemove && (
            <Button
              danger
              shape="round"
              loading={removing}
              disabled={saving || !removable}
              onClick={onRemove}
              title={removeHint}
              style={{ minHeight: 46, paddingInline: 18 }}
            >
              {removeLabel}
            </Button>
          )}
        </div>
        {onRemove && removeHint && (
          <span style={{ fontSize: 12, color: p.dim }}>{removeHint}</span>
        )}
      </div>
    </div>
  )
}
