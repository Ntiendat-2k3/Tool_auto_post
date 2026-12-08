import type { PublishMode } from '@tap/shared'
import { Modal } from 'antd'
import { useState } from 'react'
import {
  Choice,
  ChoiceGroup,
  usePalette,
} from '../../../shared/ui/atoms/design'

export type PublishModeFailure = { id: string; error: string }

const MODES: { value: PublishMode; title: string; desc: string }[] = [
  {
    value: 'tool',
    title: 'Tool tự đăng',
    desc: 'Tool giữ lịch và đăng đúng giờ. Máy phải bật lúc đó.',
  },
  {
    value: 'facebook',
    title: 'Facebook tự đăng',
    desc: 'Đẩy lịch lên Facebook ngay, tắt máy vẫn đăng. Chỉ hẹn được từ 10 phút đến 30 ngày.',
  },
]

export function PublishModePicker({
  value,
  onChange,
  disabled = false,
}: {
  value: PublishMode
  /** Trả về các bài hẹn trên Facebook không xoá được khi đổi về tool. */
  onChange: (mode: PublishMode) => Promise<{ failed: PublishModeFailure[] }>
  disabled?: boolean
}) {
  const p = usePalette()
  const [failed, setFailed] = useState<PublishModeFailure[]>([])

  const pick = async (mode: PublishMode) => {
    if (mode === value || disabled) return
    try {
      const r = await onChange(mode)
      if (mode === 'tool' && r.failed.length > 0) setFailed(r.failed)
    } catch {
      // Lỗi gọi API do nơi gọi hiển thị (mutation.error).
    }
  }

  return (
    <div>
      <div
        style={{
          marginBottom: 10,
          fontSize: 13,
          fontWeight: 700,
          color: p.muted,
        }}
      >
        Ai giữ lịch?
      </div>
      <ChoiceGroup
        label="Ai giữ lịch?"
        style={{ flexDirection: 'column', gap: 10 }}
      >
        {MODES.map((m) => {
          const on = m.value === value
          return (
            <Choice
              key={m.value}
              type="radio"
              name="publish-mode"
              checked={on}
              onChange={() => void pick(m.value)}
              style={{
                justifyContent: 'flex-start',
                padding: '16px 18px',
                borderRadius: 8,
                background: on ? p.active : 'transparent',
                border: `1.5px solid ${on ? p.accent : p.inputBorder}`,
                color: p.text,
                cursor: disabled ? 'wait' : 'pointer',
                opacity: disabled ? 0.7 : 1,
              }}
            >
              <span
                style={{ display: 'flex', flexDirection: 'column', gap: 4 }}
              >
                <span style={{ fontSize: 15, fontWeight: 700 }}>{m.title}</span>
                <span style={{ fontSize: 13, lineHeight: 1.5, color: p.text2 }}>
                  {m.desc}
                </span>
              </span>
            </Choice>
          )
        })}
      </ChoiceGroup>
      <Modal
        open={failed.length > 0}
        title="Có bài chưa gỡ được khỏi Facebook"
        onCancel={() => setFailed([])}
        onOk={() => setFailed([])}
        okText="Đã hiểu"
        cancelButtonProps={{ style: { display: 'none' } }}
      >
        <p>
          Đã chuyển sang Tool tự đăng, nhưng {failed.length} bài đã hẹn trên
          Facebook chưa xoá được. Các bài này vẫn giữ lịch trên Facebook nên sẽ
          không bị đăng trùng. Xem lại trong Hàng đợi.
        </p>
        <ul style={{ margin: 0, paddingLeft: 20 }}>
          {failed.map((f) => (
            <li key={f.id}>
              <strong>{f.id}</strong>: {f.error}
            </li>
          ))}
        </ul>
      </Modal>
    </div>
  )
}
