import type { GroupDto } from '@tap/shared'
import { and, eq, inArray, sql } from 'drizzle-orm'
import type { createDb } from '../../db/client'
import {
  pageGroups,
  pages,
  poolAssignments,
  scheduleRules,
} from '../../db/schema'

export type GroupsRepository = {
  list(): Promise<GroupDto[]>
  get(id: string): Promise<GroupDto | null>
  findByName(name: string): Promise<{ id: string } | null>
  create(name: string): Promise<string>
  rename(id: string, name: string): Promise<void>
  /** Xoá nhóm: trang rời nhóm (FK set null), xoá quy tắc + kho gán cho nhóm, một transaction. */
  remove(id: string): Promise<void>
  /** Gán các trang vào nhóm (mỗi trang chỉ một nhóm nên tự rời nhóm cũ). */
  assignPages(groupId: string, pageIds: string[]): Promise<void>
}

export function createGroupsRepository(
  db: ReturnType<typeof createDb>['db'],
): GroupsRepository {
  async function load(id?: string): Promise<GroupDto[]> {
    const groups = await db
      .select({ id: pageGroups.id, name: pageGroups.name })
      .from(pageGroups)
      .where(id ? eq(pageGroups.id, id) : undefined)
      .orderBy(pageGroups.name)
    if (groups.length === 0) return []
    const members = await db
      .select({ id: pages.id, groupId: pages.groupId })
      .from(pages)
      .where(
        inArray(
          pages.groupId,
          groups.map((g) => g.id),
        ),
      )
      .orderBy(pages.name)
    return groups.map((g) => ({
      ...g,
      pageIds: members.filter((m) => m.groupId === g.id).map((m) => m.id),
    }))
  }

  return {
    list: () => load(),
    async get(id) {
      return (await load(id))[0] ?? null
    },
    async findByName(name) {
      const rows = await db
        .select({ id: pageGroups.id })
        .from(pageGroups)
        .where(eq(pageGroups.name, name))
      return rows[0] ?? null
    },
    async create(name) {
      const [row] = await db
        .insert(pageGroups)
        .values({ name })
        .returning({ id: pageGroups.id })
      return (row as { id: string }).id
    },
    async rename(id, name) {
      await db.update(pageGroups).set({ name }).where(eq(pageGroups.id, id))
    },
    async remove(id) {
      await db.transaction(async (tx) => {
        await tx
          .delete(scheduleRules)
          .where(
            and(
              eq(scheduleRules.ownerType, 'group'),
              eq(scheduleRules.ownerId, id),
            ),
          )
        await tx
          .delete(poolAssignments)
          .where(
            and(
              eq(poolAssignments.ownerType, 'group'),
              eq(poolAssignments.ownerId, id),
            ),
          )
        await tx
          .update(pages)
          .set({ groupId: null, updatedAt: sql`now()` })
          .where(eq(pages.groupId, id))
        await tx.delete(pageGroups).where(eq(pageGroups.id, id))
      })
    },
    async assignPages(groupId, pageIds) {
      await db.transaction(async (tx) => {
        // Thay thành viên: trang đang ở nhóm này mà không có trong danh sách thì rời nhóm.
        await tx
          .update(pages)
          .set({ groupId: null, updatedAt: sql`now()` })
          .where(eq(pages.groupId, groupId))
        if (pageIds.length === 0) return
        await tx
          .update(pages)
          .set({ groupId, updatedAt: sql`now()` })
          .where(inArray(pages.id, pageIds))
      })
    },
  }
}
