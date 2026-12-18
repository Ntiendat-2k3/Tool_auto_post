import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { type VideoFilters, videoListSchema } from '@tap/shared'
import { z } from 'zod'
import { http } from '../../shared/lib/http'
import { saveSettingsPatch } from '../settings/settings.api'

export const inboxOverviewSchema = z.object({
  dir: z.string(),
  folders: z.array(
    z.object({
      name: z.string(),
      pageOrGroup: z.enum(['page', 'group', 'root']),
      pendingFiles: z.number().int(),
    }),
  ),
  legacyFiles: z.array(z.string()).optional(),
  recent: z.array(
    z.object({ file: z.string(), result: z.string(), at: z.string() }),
  ),
})
export type InboxOverview = z.infer<typeof inboxOverviewSchema>
export type InboxRecent = InboxOverview['recent'][number]

const okSchema = z.object({ ok: z.boolean() })

export function fetchInbox(): Promise<InboxOverview> {
  return http('/api/inbox', { schema: inboxOverviewSchema })
}

export function syncInbox() {
  return http('/api/inbox/sync', { method: 'POST', schema: okSchema })
}

export function openInbox() {
  return http('/api/inbox/open', { method: 'POST', schema: okSchema })
}

/** Đổi thư mục nhập: chỉ đổi `inboxDir`, giữ nguyên các cài đặt khác. */
export async function changeInboxDir(inboxDir: string) {
  const saved = await saveSettingsPatch({ inboxDir })
  // Tạo ngay các thư mục con ở thư mục mới (bộ theo dõi tự chuyển ở lần quét kế tiếp).
  await syncInbox()
  return saved
}

export function useInbox() {
  return useQuery({
    queryKey: ['inbox'],
    queryFn: fetchInbox,
    refetchInterval: 15_000,
  })
}

export function useInboxVideos(filters: VideoFilters, enabled = true) {
  return useQuery({
    enabled,
    queryKey: ['inbox', 'videos', filters],
    queryFn: ({ signal }) => {
      const params = new URLSearchParams()
      for (const [key, value] of Object.entries(filters)) {
        if (value !== undefined) params.set(key, String(value))
      }
      return http(`/api/inbox/videos?${params}`, {
        schema: videoListSchema,
        signal,
      })
    },
    refetchInterval: ({ state }) =>
      state.data?.counts.analyzing ? 3000 : 15000,
    refetchOnWindowFocus: 'always',
  })
}

export function useInboxActions() {
  const qc = useQueryClient()
  const refresh = () => qc.invalidateQueries({ queryKey: ['inbox'] })
  const sync = useMutation({ mutationFn: syncInbox, onSuccess: refresh })
  const open = useMutation({ mutationFn: openInbox })
  const changeDir = useMutation({
    mutationFn: changeInboxDir,
    onSuccess: async (data) => {
      qc.setQueryData(['settings'], data)
      await refresh()
    },
  })
  return { sync, open, changeDir }
}
