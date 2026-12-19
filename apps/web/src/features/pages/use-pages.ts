import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { PublishMode } from '@tap/shared'
import { fetchTargets } from '../queue/queue.api'
import {
  checkPage,
  fetchCandidates,
  fetchPages,
  importPages,
  removePages,
  setPageStatus,
  setPublishMode,
} from './pages.api'

export function usePages() {
  return useQuery({ queryKey: ['pages'], queryFn: fetchPages })
}

export function useCandidates() {
  return useMutation({ mutationFn: fetchCandidates })
}

export function useImportPages() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (v: { userToken: string; pageIds: string[] }) =>
      importPages(v.userToken, v.pageIds),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['pages'] }),
  })
}

export function useRemovePages() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: removePages,
    onSuccess: () =>
      Promise.all(
        ['pages', 'groups', 'targets', 'inbox', 'dashboard', 'alerts'].map(
          (key) => qc.invalidateQueries({ queryKey: [key] }),
        ),
      ),
  })
}

export function useSetPageStatus() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (v: { id: string; status: string }) =>
      setPageStatus(v.id, v.status),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['pages'] }),
  })
}

export function useCheckPage() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: checkPage,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['pages'] }),
  })
}

/** Đổi chế độ đăng cho nhiều trang, gom các bài xoá lỗi trên Facebook. */
export function useSetPublishMode() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (v: { ids: string[]; mode: PublishMode }) => {
      const failed: { id: string; error: string }[] = []
      for (const id of v.ids) {
        failed.push(...(await setPublishMode(id, v.mode)).failed)
      }
      return { failed }
    },
    onSettled: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: ['pages'] }),
        qc.invalidateQueries({ queryKey: ['targets'] }),
      ]),
  })
}

/** Số bài đang chờ đăng (queued + đã hẹn trên Facebook) theo trang. */
export function usePendingCounts() {
  return useQuery({
    queryKey: ['targets', 'pending-counts'],
    queryFn: async () => {
      const lists = await Promise.all([
        fetchTargets({ status: 'queued' }),
        fetchTargets({ status: 'scheduled_on_fb' }),
      ])
      const counts: Record<string, number> = {}
      for (const t of lists.flat()) {
        counts[t.pageId] = (counts[t.pageId] ?? 0) + 1
      }
      return counts
    },
  })
}
