import type { TargetStatus } from '@tap/shared'

export type TargetAction = 'edit' | 'reschedule' | 'cancel' | 'retry' | 'open'

export function allowedActions(status: TargetStatus): TargetAction[] {
  switch (status) {
    case 'queued':
      return ['edit', 'reschedule', 'cancel']
    // Nháp chưa có lịch: đổi giờ qua nút "Xếp lịch" (theo quy tắc).
    case 'draft':
      return ['edit', 'cancel']
    case 'failed':
    case 'missed':
      return ['edit', 'retry', 'cancel']
    case 'published':
      return ['open']
    // Máy chủ đổi giờ hẹn trên Facebook (hoặc gỡ về queued nếu ngoài khoảng cho phép).
    case 'scheduled_on_fb':
      return ['edit', 'reschedule', 'cancel', 'open']
    case 'publishing':
    case 'cancelled':
      return []
  }
}

export const STATUS_LABEL: Record<TargetStatus, string> = {
  draft: 'Nháp',
  queued: 'Chờ đăng',
  scheduled_on_fb: 'Hẹn trên FB',
  publishing: 'Đang đăng',
  published: 'Đã đăng',
  failed: 'Lỗi',
  missed: 'Bỏ lỡ',
  cancelled: 'Đã hủy',
}

export const CONFLICT_MESSAGE = 'Bài vừa bắt đầu đăng, không sửa được nữa'

/** Ghi chú máy chủ đặt khi loại bài không hẹn được trên Facebook (publish-target.ts). */
export const FB_UNSUPPORTED_NOTE = 'fb_schedule_unsupported'
