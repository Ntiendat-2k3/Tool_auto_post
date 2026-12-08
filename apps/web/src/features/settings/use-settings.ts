import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchSettings, saveSettings } from './settings.api'

export function useSettings() {
  return useQuery({ queryKey: ['settings'], queryFn: fetchSettings })
}

export function useSaveSettings() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: saveSettings,
    onSuccess: (data) => qc.setQueryData(['settings'], data),
  })
}
