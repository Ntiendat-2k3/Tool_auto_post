import { CheckOutlined } from '@ant-design/icons'
import type { SettingsResponse } from '@tap/shared'
import { InputNumber } from 'antd'
import { useEffect, useState } from 'react'
import { usePalette } from '../../../shared/ui/atoms/design'
import { useSaveSettings, useSettings } from '../use-settings'

/** Trạng thái lưu nhỏ cạnh ô nhập: đang lưu / đã lưu / lỗi. */
function SaveState({ save }: { save: ReturnType<typeof useSaveSettings> }) {
  const p = usePalette()
  if (save.isPending)
    return <span style={{ fontSize: 12, color: p.muted }}>Đang lưu…</span>
  if (save.isError)
    return (
      <span role="alert" style={{ fontSize: 12, color: p.rose }}>
        {save.error.message}
      </span>
    )
  if (save.isSuccess)
    return (
      <span style={{ fontSize: 12, color: p.mint }}>
        <CheckOutlined /> Đã lưu
      </span>
    )
  return null
}

function useField<K extends keyof SettingsResponse>(
  data: SettingsResponse | undefined,
  key: K,
) {
  const [value, setValue] = useState<number | null>(null)
  const saved = data?.[key] as number | undefined
  useEffect(() => {
    if (saved !== undefined) setValue(saved)
  }, [saved])
  return [value, setValue, saved] as const
}

/** Giãn cách ngẫu nhiên giữa các trang khi đăng một bài lên nhiều trang. */
export function SpacingInline({ onChanged }: { onChanged?: () => void }) {
  const p = usePalette()
  const settings = useSettings()
  const save = useSaveSettings()
  const [min, setMin, savedMin] = useField(settings.data, 'spacingMinMinutes')
  const [max, setMax, savedMax] = useField(settings.data, 'spacingMaxMinutes')
  if (!settings.data) return null
  const invalid = min === null || max === null || min < 0 || max < min
  const commit = () => {
    if (invalid || (min === savedMin && max === savedMax)) return
    save.mutate(
      { spacingMinMinutes: min, spacingMaxMinutes: max },
      { onSuccess: () => onChanged?.() },
    )
  }
  return (
    <div
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: 8,
        fontSize: 13,
        color: p.muted,
      }}
    >
      <span>Các trang cách nhau ngẫu nhiên</span>
      <InputNumber
        size="small"
        aria-label="Giãn cách tối thiểu (phút)"
        min={0}
        precision={0}
        value={min}
        onChange={setMin}
        onBlur={commit}
        onPressEnter={commit}
        style={{ width: 64 }}
      />
      <span>–</span>
      <InputNumber
        size="small"
        aria-label="Giãn cách tối đa (phút)"
        min={0}
        precision={0}
        value={max}
        onChange={setMax}
        onBlur={commit}
        onPressEnter={commit}
        style={{ width: 64 }}
      />
      <span>phút</span>
      {invalid ? (
        <span style={{ fontSize: 12, color: p.rose }}>
          Số sau phải ≥ số trước.
        </span>
      ) : (
        <SaveState save={save} />
      )}
    </div>
  )
}
