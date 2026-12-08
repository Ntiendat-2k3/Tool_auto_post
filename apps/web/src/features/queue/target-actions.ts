import type { TargetStatus } from '@tap/shared'

export type TargetAction = 'edit' | 'reschedule' | 'cancel' | 'retry' | 'open'

export function allowedActions(status: TargetStatus): TargetAction[] {
  switch (status) {
    case 'queued':
    case 'draft':
      return ['edit', 'reschedule', 'cancel']
    case 'failed':
    case 'missed':
      return ['edit', 'retry', 'cancel']
    case 'published':
      return ['open']
    case 'scheduled_on_fb':
      return ['edit', 'cancel', 'open']
    case 'publishing':
    case 'cancelled':
      return []
  }
}

export const STATUS_LABEL: Record<TargetStatus, string> = {
  draft: 'Nháp',
  queued: 'Đang chờ',
  scheduled_on_fb: 'Hẹn trên Facebook',
  publishing: 'Đang đăng',
  published: 'Đã đăng',
  failed: 'Lỗi',
  missed: 'Lỡ giờ',
  cancelled: 'Đã hủy',
}

export const CONFLICT_MESSAGE = 'Bài vừa bắt đầu đăng, không sửa được nữa'
