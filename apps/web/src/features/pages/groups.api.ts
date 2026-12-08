import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { type GroupDto, groupDto } from '@tap/shared'
import { z } from 'zod'
import { http } from '../../shared/lib/http'

const enc = encodeURIComponent

export function fetchGroups(): Promise<GroupDto[]> {
  return http('/api/groups', { schema: z.array(groupDto) })
}

export function createGroup(name: string): Promise<GroupDto> {
  return http('/api/groups', {
    method: 'POST',
    json: { name },
    schema: groupDto,
  })
}

export function renameGroup(id: string, name: string): Promise<GroupDto> {
  return http(`/api/groups/${enc(id)}`, {
    method: 'PATCH',
    json: { name },
    schema: groupDto,
  })
}

export function deleteGroup(id: string) {
  return http(`/api/groups/${enc(id)}`, { method: 'DELETE' })
}

/** Thay TOÀN BỘ danh sách thành viên của nhóm. */
export function setGroupPages(id: string, pageIds: string[]) {
  return http(`/api/groups/${enc(id)}/pages`, {
    method: 'PUT',
    json: { pageIds },
    schema: groupDto,
  })
}

/**
 * Chuyển các trang vào nhóm `to` (null = bỏ khỏi nhóm). API thay cả danh sách
 * nên nhóm cũ được gửi lại phần còn lại, nhóm mới nhận thành viên cũ + trang mới.
 */
export async function movePages(
  groups: GroupDto[],
  pageIds: string[],
  to: string | null,
): Promise<void> {
  const moving = new Set(pageIds)
  for (const g of groups) {
    if (g.id === to || !g.pageIds.some((id) => moving.has(id))) continue
    await setGroupPages(
      g.id,
      g.pageIds.filter((id) => !moving.has(id)),
    )
  }
  const target = groups.find((g) => g.id === to)
  if (target) {
    await setGroupPages(target.id, [
      ...new Set([...target.pageIds, ...pageIds]),
    ])
  }
}

export function useGroups() {
  return useQuery({ queryKey: ['groups'], queryFn: fetchGroups })
}

// Nhóm đổi thì trang (groupId) và quy tắc hiệu lực cũng đổi theo.
function useInvalidateGroups() {
  const qc = useQueryClient()
  return () =>
    Promise.all(
      ['groups', 'pages', 'rules'].map((k) =>
        qc.invalidateQueries({ queryKey: [k] }),
      ),
    )
}

export function useGroupMutations() {
  const onSuccess = useInvalidateGroups()
  const create = useMutation({ mutationFn: createGroup, onSuccess })
  const rename = useMutation({
    mutationFn: (v: { id: string; name: string }) => renameGroup(v.id, v.name),
    onSuccess,
  })
  const remove = useMutation({ mutationFn: deleteGroup, onSuccess })
  const move = useMutation({
    mutationFn: (v: {
      groups: GroupDto[]
      pageIds: string[]
      to: string | null
    }) => movePages(v.groups, v.pageIds, v.to),
    onSuccess,
    // Lỗi giữa chừng vẫn phải tải lại để thấy trạng thái thật.
    onError: onSuccess,
  })
  return { create, rename, remove, move }
}
