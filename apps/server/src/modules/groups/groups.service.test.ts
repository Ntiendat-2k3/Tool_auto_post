import { describe, expect, it } from 'vitest'
import { createGroupsService } from './groups.service'

const ID = '11111111-1111-4111-8111-111111111111'

function setup() {
  const groups = new Map<string, { id: string; name: string }>()
  let n = 0
  const svc = createGroupsService({
    repo: {
      async list() {
        return [...groups.values()].map((g) => ({ ...g, pageIds: [] }))
      },
      async get(id) {
        const g = groups.get(id)
        return g ? { ...g, pageIds: [] } : null
      },
      async findByName(name) {
        return [...groups.values()].find((g) => g.name === name) ?? null
      },
      async create(name) {
        const id = ID.replace(/1/g, String(++n))
        groups.set(id, { id, name })
        return id
      },
      async rename() {},
      async remove() {},
      async assignPages() {},
    },
    existingPageIds: async (ids) => ids.filter((i) => i !== 'zz'),
  })
  return svc
}

describe('groups service', () => {
  it('tạo nhóm trùng tên thì 409', async () => {
    const svc = setup()
    const g = await svc.create(' Nhóm A ')
    expect(g.name).toBe('Nhóm A')
    await expect(svc.create('Nhóm A')).rejects.toMatchObject({ status: 409 })
  })

  it('gán trang không tồn tại thì 400', async () => {
    const svc = setup()
    const g = await svc.create('A')
    await expect(svc.assignPages(g.id, ['p1', 'zz'])).rejects.toMatchObject({
      status: 400,
    })
  })
})
