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

/** Thư mục nhóm: cùng video lên trang khác trong nhóm phải cách lần đăng trước N ngày. */
export function RepostInline() {
  const p = usePalette()
  const settings = useSettings()
  const save = useSaveSettings()
  const [days, setDays, saved] = useField(settings.data, 'repostCooldownDays')
  if (!settings.data) return null
  const invalid = days === null || days < 0 || days > 60
  const commit = () => {
    if (invalid || days === saved) return
    save.mutate({ repostCooldownDays: days })
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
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
        <span>
          Thư mục nhóm: video đã đăng thì trang khác trong nhóm chỉ đăng sau ít
          nhất
        </span>
        <InputNumber
          size="small"
          aria-label="Số ngày giãn cách giữa các trang trong nhóm"
          min={0}
          max={60}
          precision={0}
          value={days}
          onChange={setDays}
          onBlur={commit}
          onPressEnter={commit}
          style={{ width: 64 }}
        />
        <span>ngày</span>
        <SaveState save={save} />
      </div>
      <small style={{ fontSize: 12, color: p.dim }}>
        (Chỉ áp dụng cho thư mục nhóm; tool tự ưu tiên trang chưa đăng video
        này. Thư mục một trang thì đăng theo quy tắc của trang.) Mọi thư mục:
        video đã đăng ở trang nào thì không tự đăng lại ở trang đó, chỉ lưu
        nháp. 0 = không giãn cách.
      </small>
    </div>
  )
}
