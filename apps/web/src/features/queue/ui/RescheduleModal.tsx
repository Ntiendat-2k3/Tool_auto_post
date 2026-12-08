import { DatePicker, Modal } from 'antd'
import type { Dayjs } from 'dayjs'
import { useState } from 'react'
import { isoToPicker, pickerToIso } from '../../../shared/lib/time'

export function RescheduleModal({
  open,
  title,
  initialIso,
  busy,
  onClose,
  onSubmit,
}: {
  open: boolean
  title: string
  initialIso?: string
  busy?: boolean
  onClose: () => void
  onSubmit: (iso: string) => void
}) {
  const [value, setValue] = useState<Dayjs | null>(
    initialIso ? isoToPicker(initialIso) : null,
  )
  return (
    <Modal
      open={open}
      title={title}
      okText="Lưu"
      cancelText="Đóng"
      okButtonProps={{ shape: 'round', disabled: !value, loading: busy }}
      cancelButtonProps={{ shape: 'round' }}
      onCancel={onClose}
      onOk={() => value && onSubmit(pickerToIso(value))}
      destroyOnHidden
    >
      <DatePicker
        showTime={{ format: 'HH:mm' }}
        format="DD/MM/YYYY HH:mm"
        value={value}
        onChange={setValue}
        style={{ width: '100%' }}
        placeholder="Chọn giờ đăng (giờ Việt Nam)"
      />
    </Modal>
  )
}
