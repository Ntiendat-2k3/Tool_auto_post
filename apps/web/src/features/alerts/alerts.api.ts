import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { type AlertDto, alertDto } from '@tap/shared'
import { z } from 'zod'
import { http } from '../../shared/lib/http'

const enc = encodeURIComponent

export function fetchAlerts(state: 'open' | 'history'): Promise<AlertDto[]> {
  return http(`/api/alerts?state=${state}`, { schema: z.array(alertDto) })
}

export function dismissAlert(id: string) {
  return http(`/api/alerts/${enc(id)}/dismiss`, { method: 'POST' })
}

/** Chạy kiểm tra ngay; máy chủ trả lại danh sách đang mở. */
export function runAlerts(): Promise<AlertDto[]> {
  return http('/api/alerts/run', {
    method: 'POST',
    schema: z.array(alertDto),
  })
}

/** Cảnh báo đang mở; máy chủ kiểm tra mỗi 10 phút nên tải lại theo phút. */
export function useOpenAlerts() {
  return useQuery({
    queryKey: ['alerts', 'open'],
    queryFn: () => fetchAlerts('open'),
    refetchInterval: 60_000,
  })
}

export function useAlertHistory() {
  return useQuery({
    queryKey: ['alerts', 'history'],
    queryFn: () => fetchAlerts('history'),
  })
}

/** Ẩn / kiểm tra lại xong thì tải lại mọi truy vấn cảnh báo (kể cả số trên menu). */
export function useAlertActions() {
  const qc = useQueryClient()
  const refresh = () => qc.invalidateQueries({ queryKey: ['alerts'] })
  return {
    dismiss: useMutation({ mutationFn: dismissAlert, onSuccess: refresh }),
    run: useMutation({ mutationFn: runAlerts, onSuccess: refresh }),
  }
}

// Máy chủ ghi fixPath theo tên chức năng; đổi sang đường dẫn màn hình của web.
const FIX_ROUTES: Record<string, string> = {
  '/settings': '/cai-dat',
  '/pages': '/fanpage',
  '/schedule-rules': '/fanpage',
  '/posts': '/hang-doi',
  '/inbox': '/thu-muc-nhap',
}

/** Đường dẫn lạ ⇒ về màn Cảnh báo (không đưa người dùng tới trang không tồn tại). */
export function fixRoute(fixPath: string): string {
  return FIX_ROUTES[fixPath] ?? '/canh-bao'
}
