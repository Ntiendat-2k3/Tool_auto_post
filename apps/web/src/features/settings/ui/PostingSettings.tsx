import type { SettingsResponse } from '@tap/shared'
import { Alert, InputNumber } from 'antd'
import { type ReactNode, useId, useState } from 'react'
import {
  fieldLabelStyle,
  pillStyle,
  Segmented,
  usePalette,
} from '../../../shared/ui/atoms/design'
import type { SettingsPatch } from '../settings.api'

type Policy = SettingsResponse['missedPolicy']

function Row({
  label,
  hint,
  htmlFor,
  children,
}: {
  label: string
  hint?: ReactNode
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

/**
 * Bài lỡ giờ khi máy tắt. Giờ đăng đặt ở Fanpage → Quy tắc; giãn cách nhiều
 * trang ở Soạn bài; chống đăng trùng video ở Kho nội dung → Thiết lập.
 */
export function PostingSettings({
  settings,
  onSave,
}: {
  settings: SettingsResponse
  onSave: (patch: SettingsPatch) => Promise<unknown>
}) {
  const p = usePalette()
  const graceId = useId()
  const [policy, setPolicy] = useState<Policy>(settings.missedPolicy)
  const [grace, setGrace] = useState<number | null>(settings.missedGraceHours)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(
    null,
  )
  const invalid = grace === null || grace < 1

  const save = async () => {
    if (invalid) return
    setSaving(true)
    setNotice(null)
    try {
      await onSave({
        missedPolicy: policy,
        missedGraceHours: grace,
      })
      setNotice({ ok: true, text: 'Đã lưu' })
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
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <Segmented<Policy>
          label="Máy tắt bị lỡ giờ"
          value={policy}
          onChange={setPolicy}
          options={[
            { value: 'shift_next_slot', label: 'Dời sang khung kế tiếp' },
            { value: 'mark_missed', label: 'Bỏ qua, đánh dấu lỡ' },
          ]}
        />
        <span style={{ fontSize: 12, color: p.dim }}>
          {policy === 'shift_next_slot'
            ? 'Mở máy lại thì bài lỡ được xếp vào khung trống kế tiếp, giữ thứ tự cũ.'
            : 'Bài lỡ được đánh dấu bỏ lỡ; bạn tự đăng lại trong Hàng đợi.'}
        </span>
      </div>
      <details>
        <summary
          style={{ cursor: 'pointer', fontSize: 13, color: p.accentText }}
        >
          Nâng cao
        </summary>
        <div style={{ marginTop: 12 }}>
          <Row
            label="Trễ quá bao lâu thì tính là lỡ"
            htmlFor={graceId}
            hint="Trễ ít hơn mức này thì vẫn đăng ngay khi mở máy."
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
          </Row>
        </div>
      </details>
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
        {saving ? 'Đang lưu...' : 'Lưu'}
      </button>
    </div>
  )
}
