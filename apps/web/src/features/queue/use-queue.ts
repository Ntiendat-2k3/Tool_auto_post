import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { BackfillCommentsBody, UpdateTarget } from '@tap/shared'
import { ApiError } from '../../shared/lib/http'
import {
  backfillComments,
  cancelTarget,
  cleanupPublishedMedia,
  fetchTargets,
  removeFromQueue,
  retryTarget,
  scheduleTarget,
  type TargetFilter,
  updateTarget,
} from './queue.api'

export function useTargets(filter: TargetFilter) {
  return useQuery({
    queryKey: ['targets', filter],
    queryFn: () => fetchTargets(filter),
    refetchInterval: 15_000,
  })
}

// Sau mỗi thao tác tải lại danh sách và tổng quan; lỗi 409 cũng tải lại.
export function useTargetMutations() {
  const qc = useQueryClient()
  const refresh = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ['targets'] }),
      qc.invalidateQueries({ queryKey: ['dashboard'] }),
    ])
  const opts = {
    onSuccess: refresh,
    onError: (e: unknown) => {
      if (e instanceof ApiError && e.status === 409) {
        void qc.invalidateQueries({ queryKey: ['targets'] })
      }
    },
  }
  return {
    remove: useMutation({
      mutationFn: (ids: string[]) => removeFromQueue(ids),
      onSuccess: () =>
        Promise.all([
          refresh(),
          qc.invalidateQueries({ queryKey: ['inbox', 'videos'] }),
          qc.invalidateQueries({ queryKey: ['alerts'] }),
        ]),
    }),
    cancel: useMutation({ mutationFn: cancelTarget, ...opts }),
    retry: useMutation({
      mutationFn: (v: { id: string; at?: string }) => retryTarget(v.id, v.at),
      ...opts,
    }),
    schedule: useMutation({ mutationFn: scheduleTarget, ...opts }),
    cleanup: useMutation({ mutationFn: cleanupPublishedMedia }),
    update: useMutation({
      mutationFn: (v: { id: string; body: UpdateTarget }) =>
        updateTarget(v.id, v.body),
      ...opts,
    }),
    backfill: useMutation({
      mutationFn: (body: BackfillCommentsBody) => backfillComments(body),
      ...opts,
    }),
  }
}
