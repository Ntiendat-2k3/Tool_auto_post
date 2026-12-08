import type { SettingsResponse } from '@tap/shared'
import { Alert, InputNumber } from 'antd'
import { useId, useState } from 'react'
import {
  fieldLabelStyle,
  pillStyle,
  SwitchRow,
  usePalette,
} from '../../../shared/ui/atoms/design'
import type { SettingsPatch } from '../settings.api'

const MIN_DAYS = 1
const MAX_DAYS = 90

/** Tự dọn file ảnh/video của bài đã đăng sau N ngày. */
export function CleanupSettings({
  settings,
  onSave,
}: {
  settings: SettingsResponse
  onSave: (patch: SettingsPatch) => Promise<unknown>
}) {
  const p = usePalette()
  const daysId = useId()
  const [auto, setAuto] = useState(settings.autoCleanup)
  const [days, setDays] = useState<number | null>(settings.cleanupAfterDays)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(
    null,
  )
  const invalid = days === null || days < MIN_DAYS || days > MAX_DAYS

  const save = async () => {
    if (invalid) return
    setSaving(true)
    setNotice(null)
    try {
      await onSave({ autoCleanup: auto, cleanupAfterDays: days })
      setNotice({ ok: true, text: 'Đã lưu cài đặt dọn file' })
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
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <SwitchRow
        label="Tự dọn file đã đăng"
        hint="Chỉ xoá khi mọi trang dùng chung file đều đã đăng hoặc đã huỷ"
        checked={auto}
        onChange={setAuto}
      />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <label
          htmlFor={daysId}
          style={{ ...fieldLabelStyle(p), marginBottom: 0 }}
        >
          Xoá sau
        </label>
        <InputNumber
          id={daysId}
          min={MIN_DAYS}
          max={MAX_DAYS}
          precision={0}
          disabled={!auto}
          value={days}
          onChange={setDays}
          suffix="ngày"
          style={{ width: 160 }}
        />
        <span style={{ fontSize: 12, color: p.dim }}>
          Tính từ lúc bài lên trang, từ {MIN_DAYS} đến {MAX_DAYS} ngày.
        </span>
      </div>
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
