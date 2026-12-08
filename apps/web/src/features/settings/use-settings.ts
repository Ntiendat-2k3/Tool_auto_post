import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  fetchSettings,
  type SettingsPatch,
  saveSettingsPatch,
} from './settings.api'

export function useSettings() {
  return useQuery({ queryKey: ['settings'], queryFn: fetchSettings })
}

/** Lưu một phần cài đặt (giữ nguyên các trường khác, xem saveSettingsPatch). */
export function useSaveSettings() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (patch: SettingsPatch) => saveSettingsPatch(patch),
    onSuccess: (data) => qc.setQueryData(['settings'], data),
  })
}
