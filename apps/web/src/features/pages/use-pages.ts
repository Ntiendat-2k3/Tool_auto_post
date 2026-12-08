import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { SlotDto } from '@tap/shared'
import {
  checkPage,
  fetchCandidates,
  fetchPages,
  fetchSlots,
  importPages,
  saveSlots,
  setPageStatus,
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

export function useSlots(pageId: string) {
  return useQuery({
    queryKey: ['pages', pageId, 'slots'],
    queryFn: () => fetchSlots(pageId),
  })
}

export function useSaveSlots(pageId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (slots: SlotDto[]) => saveSlots(pageId, slots),
    onSuccess: (data) => qc.setQueryData(['pages', pageId, 'slots'], data),
  })
}
