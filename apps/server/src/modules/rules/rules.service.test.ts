import { NATURAL_DEFAULTS, type ScheduleRule } from '@tap/shared'
import { describe, expect, it } from 'vitest'
import { createRulesService } from './rules.service'

const rule: ScheduleRule = {
  type: 'interval',
  intervalMinutes: 60,
  firstPostImmediately: false,
  quietHours: false,
}

function setup(extra: { now?: () => Date } = {}) {
  const rows = new Map<string, ScheduleRule>()
  const svc = createRulesService({
    repo: {
      getEffectiveRule: async () => null,
      getEffectiveWithSource: async () => ({ rule: null, source: null }),
      getOwnerRule: async (type, id) => rows.get(`${type}:${id}`) ?? null,
      listPageRules: async () => ({}),
      async upsertMany(targets, r) {
        for (const t of targets) rows.set(`${t.type}:${t.id}`, r)
      },
      deleteOwner: async () => {},
      setGlobal: async () => {},
      deleteGlobal: async () => {},
      getGlobal: async () => null,
    },
    existingOwnerIds: async (_t, ids) => ids.filter((i) => i !== 'zz'),
    busyByPage: async () => ({}),
    rng: () => 0,
    ...extra,
  })
  return { svc, rows }
}

describe('rules service', () => {
  it('đọc quy tắc riêng của trang vừa đặt', async () => {
    const { svc } = setup()
    await svc.applyToTargets([{ type: 'page', id: 'p1' }], rule)
    expect(await svc.getOwn('page', 'p1')).toEqual({ rule })
  })

  it('loại chủ sở hữu nhóm không còn hợp lệ', async () => {
    const { svc } = setup()
    await expect(svc.getOwn('group', 'g1')).rejects.toMatchObject({
      status: 400,
      code: 'invalid_input',
    })
  })

  it('áp một quy tắc cho 3 trang ⇒ 3 dòng', async () => {
    const { svc, rows } = setup()
    await svc.applyToTargets(
      [
        { type: 'page', id: 'p1' },
        { type: 'page', id: 'p2' },
        { type: 'page', id: 'p3' },
      ],
      rule,
    )
    expect(rows.size).toBe(3)
  })

  it('id trang không tồn tại thì 400 và không ghi dòng nào', async () => {
    const { svc, rows } = setup()
    await expect(
      svc.applyToTargets(
        [
          { type: 'page', id: 'p1' },
          { type: 'page', id: 'zz' },
        ],
        rule,
      ),
    ).rejects.toMatchObject({ status: 400, code: 'not_found' })
    expect(rows.size).toBe(0)
  })

  it('quy tắc sai schema thì 400 và không ghi dòng nào', async () => {
    const { svc, rows } = setup()
    await expect(
      svc.applyToTargets([{ type: 'page', id: 'p1' }], {
        ...rule,
        intervalMinutes: 1,
      }),
    ).rejects.toMatchObject({ status: 400 })
    expect(rows.size).toBe(0)
  })

  it('xem trước quy tắc tự nhiên 2 bài/ngày trong 3 ngày', async () => {
    const { svc } = setup({ now: () => new Date('2026-12-20T05:00:00+07:00') })
    const { times } = await svc.preview('p1', {
      ...NATURAL_DEFAULTS,
      postsPerDay: { min: 2, max: 2 },
    })
    expect(times).toHaveLength(6)
  })
})
