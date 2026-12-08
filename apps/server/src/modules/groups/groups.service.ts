import type { GroupDto } from '@tap/shared'
import { HttpError } from '../../lib/http-error'
import type { GroupsRepository } from './groups.repository'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function cleanName(name: string): string {
  const n = name.trim()
  if (!n) throw new HttpError(400, 'invalid_input', 'Tên nhóm không được trống')
  return n
}

export function createGroupsService(deps: {
  repo: GroupsRepository
  /** Id các trang đang tồn tại (để kiểm tra khi gán). */
  existingPageIds(ids: string[]): Promise<string[]>
}) {
  const { repo } = deps

  async function requireGroup(id: string): Promise<GroupDto> {
    const g = UUID.test(id) ? await repo.get(id) : null
    if (!g) throw new HttpError(404, 'not_found', 'Không tìm thấy nhóm')
    return g
  }

  async function ensureNameFree(name: string, exceptId?: string) {
    const dup = await repo.findByName(name)
    if (dup && dup.id !== exceptId) {
      throw new HttpError(409, 'group_name_taken', 'Tên nhóm đã tồn tại')
    }
  }

  return {
    list: () => repo.list(),

    async create(input: string): Promise<GroupDto> {
      const name = cleanName(input)
      await ensureNameFree(name)
      const id = await repo.create(name)
      return requireGroup(id)
    },

    async rename(id: string, input: string): Promise<GroupDto> {
      const name = cleanName(input)
      await requireGroup(id)
      await ensureNameFree(name, id)
      await repo.rename(id, name)
      return requireGroup(id)
    },

    async remove(id: string): Promise<void> {
      await requireGroup(id)
      await repo.remove(id)
    },

    /** Thay toàn bộ thành viên của nhóm bằng danh sách đã cho. */
    async assignPages(id: string, pageIds: string[]): Promise<GroupDto> {
      await requireGroup(id)
      const ids = [...new Set(pageIds)]
      const found = new Set(await deps.existingPageIds(ids))
      const missing = ids.filter((p) => !found.has(p))
      if (missing.length > 0) {
        throw new HttpError(
          400,
          'page_not_found',
          `Không tìm thấy trang: ${missing.join(', ')}`,
        )
      }
      await repo.assignPages(id, ids)
      return requireGroup(id)
    },
  }
}

export type GroupsService = ReturnType<typeof createGroupsService>
