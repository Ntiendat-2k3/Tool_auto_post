import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  type VideoFilters,
  videoCaptionResultSchema,
  videoListSchema,
} from '@tap/shared'
import { z } from 'zod'
import { http } from '../../shared/lib/http'
import { saveSettingsPatch } from '../settings/settings.api'

export const inboxOverviewSchema = z.object({
  dir: z.string(),
  folders: z.array(
    z.object({
      name: z.string(),
      pageOrGroup: z.enum(['page', 'root']),
      pendingFiles: z.number().int(),
    }),
  ),
  legacyFiles: z.array(z.string()).optional(),
  groupFolderFiles: z.array(z.string()).optional(),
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

export function useInbox(refetchInterval = 15_000) {
  return useQuery({
    queryKey: ['inbox'],
    queryFn: fetchInbox,
    refetchInterval,
    refetchOnWindowFocus: 'always',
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
      state.data?.counts.processing ? 3000 : 15000,
    refetchOnWindowFocus: 'always',
  })
}

export function useInboxActions() {
  const qc = useQueryClient()
  const refresh = () => qc.invalidateQueries({ queryKey: ['inbox'] })
  // Duyệt, bỏ duyệt hay caption mới đều đổi bài trong Hàng đợi.
  const refreshAll = () =>
    Promise.all([refresh(), qc.invalidateQueries({ queryKey: ['targets'] })])
  const sync = useMutation({ mutationFn: syncInbox, onSuccess: refresh })
  const open = useMutation({ mutationFn: openInbox })
  const changeDir = useMutation({
    mutationFn: changeInboxDir,
    onSuccess: async (data) => {
      qc.setQueryData(['settings'], data)
      await refresh()
    },
  })
  const removeVideos = useMutation({
    mutationFn: (videoIds: string[]) =>
      http('/api/inbox/videos/remove', {
        method: 'POST',
        json: { videoIds },
        schema: z.object({ removed: z.number(), skipped: z.number() }),
      }),
    onSuccess: refresh,
  })
  const updateCaption = useMutation({
    mutationFn: ({ id, text }: { id: string; text: string }) =>
      http(`/api/inbox/videos/${encodeURIComponent(id)}/caption`, {
        method: 'PATCH',
        json: { text },
        schema: videoCaptionResultSchema,
      }),
    onSuccess: refreshAll,
  })
  const regenerateCaption = useMutation({
    mutationFn: (id: string) =>
      http(`/api/inbox/videos/${encodeURIComponent(id)}/regenerate-caption`, {
        method: 'POST',
        schema: videoCaptionResultSchema,
      }),
    onSuccess: refreshAll,
  })
  const approve = useMutation({
    mutationFn: (id: string) =>
      http(`/api/inbox/videos/${encodeURIComponent(id)}/approve`, {
        method: 'POST',
        schema: z.object({ scheduledAt: z.string() }),
      }),
    onSuccess: refreshAll,
  })
  const unapprove = useMutation({
    mutationFn: (id: string) =>
      http(`/api/inbox/videos/${encodeURIComponent(id)}/unapprove`, {
        method: 'POST',
        schema: z.object({ status: z.string() }),
      }),
    onSuccess: refreshAll,
  })
  return {
    approve,
    unapprove,
    sync,
    open,
    changeDir,
    removeVideos,
    updateCaption,
    regenerateCaption,
  }
}
