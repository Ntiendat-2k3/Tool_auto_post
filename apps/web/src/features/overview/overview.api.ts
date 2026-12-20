import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { contentDto, overviewDto } from '@tap/shared'
import { http } from '../../shared/lib/http'

export function useOverview(days: number) {
  return useQuery({
    queryKey: ['overview', days],
    queryFn: () => http(`/api/overview?days=${days}`, { schema: overviewDto }),
    // Số liệu Facebook chỉ đổi khi đồng bộ (3 giờ/lần): không cần tải lại dày.
    staleTime: 60_000,
    // Đổi kỳ: giữ số cũ trên màn hình tới khi số mới về, không chớp trang.
    placeholderData: keepPreviousData,
  })
}

/** Đồng bộ chạy nền ở server; tải lại số liệu sau vài nhịp để thấy kết quả. */
export function useSyncOverview() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => http('/api/overview/sync', { method: 'POST' }),
    onSuccess: () => {
      for (const ms of [8_000, 25_000, 60_000])
        setTimeout(
          () => void qc.invalidateQueries({ queryKey: ['overview'] }),
          ms,
        )
    },
  })
}

/** Bảng nội dung của một trang (hoặc mọi trang khi pageId = null). */
export function useContent(
  days: number,
  pageId: string | null,
  enabled: boolean,
) {
  return useQuery({
    queryKey: ['overview', 'content', days, pageId],
    queryFn: () =>
      http(
        `/api/overview/posts?days=${days}${pageId ? `&pageId=${encodeURIComponent(pageId)}` : ''}`,
        { schema: contentDto },
      ),
    enabled,
    staleTime: 60_000,
    // Đổi kỳ: giữ số cũ trên màn hình tới khi số mới về, không chớp trang.
    placeholderData: keepPreviousData,
  })
}
