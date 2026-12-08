import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { http } from '../../shared/lib/http'
import { fetchSettings, saveSettings } from '../settings/settings.api'

export const inboxOverviewSchema = z.object({
  dir: z.string(),
  folders: z.array(
    z.object({
      name: z.string(),
      pageOrGroup: z.enum(['page', 'group']),
      pendingFiles: z.number().int(),
    }),
  ),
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

/**
 * PUT /api/settings ghi đè mọi trường (thiếu thì về mặc định), nên phải đọc
 * cài đặt hiện tại rồi gửi lại đủ, chỉ đổi `inboxDir`. Bí mật chỉ có chiều ghi
 * và chỉ được ghi khi có gửi, nên bỏ qua (giữ nguyên giá trị cũ).
 */
export async function changeInboxDir(inboxDir: string) {
  const { hasAppSecret, hasTelegramBot, ...current } = await fetchSettings()
  const saved = await saveSettings({ ...current, inboxDir })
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
