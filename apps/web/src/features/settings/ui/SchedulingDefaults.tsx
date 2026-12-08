import type { SettingsResponse } from '@tap/shared'
import { Alert, InputNumber } from 'antd'
import { type ReactNode, useId, useState } from 'react'
import {
  fieldLabelStyle,
  pillStyle,
  Segmented,
  usePalette,
} from '../../../shared/ui/atoms/design'
import { useGlobalRule, useSaveGlobalRule } from '../../pages/rules.api'
import { RulePanel } from '../../pages/ui/RulePanel'
import type { SettingsPatch } from '../settings.api'

type Mode = SettingsResponse['defaultPublishMode']
type Policy = SettingsResponse['missedPolicy']

function Field({
  label,
  hint,
  htmlFor,
  children,
}: {
  label: string
  hint?: string
  htmlFor?: string
  children: ReactNode
}) {
  const p = usePalette()
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <label
        htmlFor={htmlFor}
        style={{ ...fieldLabelStyle(p), marginBottom: 0 }}
      >
        {label}
      </label>
      {children}
      {hint && <span style={{ fontSize: 12, color: p.dim }}>{hint}</span>}
    </div>
  )
}

/** Lịch mặc định: chế độ đăng, xử lý bài lỡ giờ, giãn cách và quy tắc mặc định chung. */
export function SchedulingDefaults({
  settings,
  onSave,
}: {
  settings: SettingsResponse
  onSave: (patch: SettingsPatch) => Promise<unknown>
}) {
  const p = usePalette()
  const graceId = useId()
  const minId = useId()
  const maxId = useId()
  const [mode, setMode] = useState<Mode>(settings.defaultPublishMode)
  const [policy, setPolicy] = useState<Policy>(settings.missedPolicy)
  const [grace, setGrace] = useState<number | null>(settings.missedGraceHours)
  const [min, setMin] = useState<number | null>(settings.spacingMinMinutes)
  const [max, setMax] = useState<number | null>(settings.spacingMaxMinutes)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(
    null,
  )
  const globalRule = useGlobalRule()
  const saveRule = useSaveGlobalRule()

  const invalid =
    grace === null ||
    grace < 1 ||
    min === null ||
    max === null ||
    min < 0 ||
    max < min
  const save = async () => {
    if (invalid) return
    setSaving(true)
    setNotice(null)
    try {
      await onSave({
        defaultPublishMode: mode,
        missedPolicy: policy,
        missedGraceHours: grace,
        spacingMinMinutes: min,
        spacingMaxMinutes: max,
      })
      setNotice({ ok: true, text: 'Đã lưu lịch mặc định' })
    } catch (e) {
      setNotice({
        ok: false,
        text: e instanceof Error ? e.message : 'Có lỗi xảy ra',
      })
    } finally {
      setSaving(false)
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <Field
        label="Chế độ đăng mặc định"
        hint="Áp cho trang chưa chọn chế độ riêng."
      >
        <Segmented<Mode>
          label="Chế độ đăng mặc định"
          value={mode}
          onChange={setMode}
          options={[
            { value: 'tool', label: 'Tool tự đăng' },
            { value: 'facebook', label: 'Facebook tự đăng' },
          ]}
        />
      </Field>
      <Field
        label="Bài lỡ giờ (máy tắt)"
        hint="Dời: xếp lại vào khung trống kế tiếp theo đúng thứ tự cũ."
      >
        <Segmented<Policy>
          label="Bài lỡ giờ"
          value={policy}
          onChange={setPolicy}
          options={[
            { value: 'shift_next_slot', label: 'Dời sang khung kế tiếp' },
            { value: 'mark_missed', label: 'Đánh dấu bỏ lỡ' },
          ]}
        />
      </Field>
      <Field
        label="Quá bao lâu thì coi là lỡ"
        htmlFor={graceId}
        hint="Trễ quá số giờ này thì xử lý theo lựa chọn ở trên."
      >
        <InputNumber
          id={graceId}
          min={1}
          precision={0}
          value={grace}
          onChange={setGrace}
          suffix="giờ"
          style={{ width: 160 }}
        />
      </Field>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16 }}>
        <Field label="Giãn cách tối thiểu" htmlFor={minId}>
          <InputNumber
            id={minId}
            min={0}
            precision={0}
            value={min}
            onChange={setMin}
            suffix="phút"
            style={{ width: 160 }}
          />
        </Field>
        <Field label="Giãn cách tối đa" htmlFor={maxId}>
          <InputNumber
            id={maxId}
            min={0}
            precision={0}
            value={max}
            onChange={setMax}
            suffix="phút"
            style={{ width: 160 }}
          />
        </Field>
      </div>
      <span style={{ fontSize: 12, color: p.dim, marginTop: -12 }}>
        Khoảng cách ngẫu nhiên giữa các trang khi đăng một bài lên nhiều trang.
        {min !== null && max !== null && max < min && (
          <span style={{ color: p.rose }}>
            {' '}
            Tối đa phải lớn hơn hoặc bằng tối thiểu.
          </span>
        )}
      </span>
      {notice && (
        <Alert
          type={notice.ok ? 'success' : 'error'}
          showIcon
          message={notice.text}
        />
      )}
      <button
        type="button"
        disabled={invalid || saving}
        onClick={() => void save()}
        style={{
          ...pillStyle(p, 'primary'),
          fontFamily: 'inherit',
          alignSelf: 'flex-start',
          opacity: invalid || saving ? 0.5 : 1,
        }}
      >
        {saving ? 'Đang lưu...' : 'Lưu lịch mặc định'}
      </button>

      <div
        style={{
          borderTop: `1px solid ${p.rowLine}`,
          paddingTop: 24,
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
        }}
      >
        <div>
          <div style={{ fontSize: 17, fontWeight: 700 }}>
            Quy tắc hẹn lịch mặc định chung
          </div>
          <div style={{ fontSize: 13, color: p.muted, marginTop: 4 }}>
            Dùng cho trang không có quy tắc riêng và nhóm của trang cũng không
            có.
          </div>
        </div>
        {saveRule.isError && (
          <Alert type="error" showIcon message={saveRule.error.message} />
        )}
        {saveRule.isSuccess && (
          <Alert
            type="success"
            showIcon
            message="Đã lưu quy tắc mặc định chung"
          />
        )}
        {globalRule.isError ? (
          <Alert
            type="error"
            showIcon
            message={`Không tải được quy tắc mặc định: ${globalRule.error.message}`}
          />
        ) : globalRule.isSuccess ? (
          <RulePanel
            key={JSON.stringify(globalRule.data)}
            value={globalRule.data}
            saving={saveRule.isPending}
            onSave={(rule) => saveRule.mutate(rule)}
          />
        ) : (
          <div style={{ color: p.muted }}>Đang tải quy tắc...</div>
        )}
      </div>
    </div>
  )
}
