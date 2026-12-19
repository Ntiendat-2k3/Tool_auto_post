import type { SettingsResponse } from '@tap/shared'
import { Alert, InputNumber } from 'antd'
import { useId, useState } from 'react'
import {
  fieldLabelStyle,
  pillStyle,
  usePalette,
} from '../../../shared/ui/atoms/design'
import type { SettingsPatch } from '../settings.api'

const MAX_MINUTES = 60

/** Giãn cách giữa các trang và lệch giờ ngẫu nhiên khi xếp lịch. */
export function PacingSettings({
  settings,
  onSave,
}: {
  settings: SettingsResponse
  onSave: (patch: SettingsPatch) => Promise<unknown>
}) {
  const p = usePalette()
  const gapId = useId()
  const jitterId = useId()
  const [gap, setGap] = useState<number | null>(settings.globalGapMinutes)
  const [jitter, setJitter] = useState<number | null>(settings.jitterMinutes)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(
    null,
  )
  const bad = (v: number | null) => v === null || v < 0 || v > MAX_MINUTES
  const invalid = bad(gap) || bad(jitter)

  const save = async () => {
    if (invalid || gap === null || jitter === null) return
    setSaving(true)
    setNotice(null)
    try {
      await onSave({ globalGapMinutes: gap, jitterMinutes: jitter })
      setNotice({ ok: true, text: 'Đã lưu cài đặt giãn cách' })
    } catch (e) {
      setNotice({
        ok: false,
        text: e instanceof Error ? e.message : 'Có lỗi xảy ra',
      })
    } finally {
      setSaving(false)
    }
  }

  const field = (
    id: string,
    label: string,
    value: number | null,
    set: (v: number | null) => void,
    hint: string,
  ) => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <label htmlFor={id} style={{ ...fieldLabelStyle(p), marginBottom: 0 }}>
        {label}
      </label>
      <InputNumber
        id={id}
        min={0}
        max={MAX_MINUTES}
        precision={0}
        value={value}
        onChange={set}
        suffix="phút"
        style={{ width: 160 }}
      />
      <span style={{ fontSize: 12, color: p.dim }}>{hint}</span>
    </div>
  )

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {field(
        gapId,
        'Giãn cách giữa các trang',
        gap,
        setGap,
        'Hai bài của hai trang khác nhau không đăng sát nhau hơn khoảng này. 0 = tắt.',
      )}
      {field(
        jitterId,
        'Lệch giờ ngẫu nhiên',
        jitter,
        setJitter,
        'Cộng thêm tối đa chừng này phút cho quy tắc "Khoảng nghỉ" và "Khung giờ cố định". 0 = tắt.',
      )}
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
