import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { CreatePost, PageDto, ScheduleRule } from '@tap/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { InboxRecent, InboxRecentStore } from './inbox.repository'
import { createInboxService } from './inbox.service'

const NOW = new Date('2026-12-08T10:00:00Z')
const RULE: ScheduleRule = {
  type: 'interval',
  intervalMinutes: 60,
  firstPostImmediately: true,
  quietHours: false,
}

let tmp: string
beforeEach(async () => {
  tmp = await mkdtemp(join(tmpdir(), 'inbox-test-'))
})
afterEach(async () => {
  await rm(tmp, { recursive: true, force: true })
})

function setup(
  opts: {
    rule?: ScheduleRule | null
    pool?: string | null
    store?: InboxRecentStore
  } = {},
) {
  const entries: InboxRecent[] = []
  const store: InboxRecentStore = opts.store ?? {
    add: async (e) => {
      entries.unshift(e)
    },
    list: async () => entries,
  }
  const page: PageDto = {
    id: '123',
    name: 'Trang A',
    pictureUrl: null,
    status: 'active',
    publishMode: 'tool',
    groupId: null,
    rule: null,
  }
  const inbox = join(tmp, 'inbox')
  const rows: { id: string; sha256?: string }[] = []
  const create = vi.fn(
    async (_input: CreatePost, _opts?: { draft?: boolean }) => ({
      postId: 'post1',
      targetIds: ['t1'],
    }),
  )
  const svc = createInboxService({
    settings: {
      get: async () => ({
        inboxDir: inbox,
        inboxCaptionSource: 'pool_then_filename' as const,
      }),
    },
    pages: { list: async () => [page] },
    groups: { list: async () => [] },
    rules: { getEffectiveRule: async () => opts.rule ?? null },
    pools: { pick: async () => opts.pool ?? null },
    media: {
      insert: async (r) => {
        const row = { ...r, id: `m${rows.length + 1}` }
        rows.push(row)
        return row
      },
      findBySha256: async (h) => rows.find((r) => r.sha256 === h)?.id ?? null,
      remove: async () => {},
    },
    posts: { create, busyByPage: async () => ({}) },
    mediaDir: join(tmp, 'media'),
    recent: store,
    now: () => NOW,
    rng: () => 0,
  })
  const drop = async (name: string, content: string) => {
    const dir = join(inbox, 'Trang A_123')
    await mkdir(dir, { recursive: true })
    const p = join(dir, name)
    await writeFile(p, content)
    return p
  }
  return { svc, rows, create, drop, inbox, store }
}

describe('inboxService.ingest', () => {
  it('cùng nội dung khác tên: lần hai bị bỏ qua, chỉ có 1 media', async () => {
    const { svc, rows, create, drop, inbox } = setup({ rule: RULE })
    await svc.ingest(await drop('a.jpg', 'noi dung'))
    await svc.ingest(await drop('b.jpg', 'noi dung'))
    expect(rows).toHaveLength(1)
    expect(create).toHaveBeenCalledTimes(1)
    expect(await readdir(join(inbox, 'Trang A_123'))).toEqual([])
  })

  it('trang không có quy tắc: target draft, không enqueue', async () => {
    const { svc, create, drop } = setup({ rule: null })
    await svc.ingest(await drop('a.jpg', 'x'))
    expect(create).toHaveBeenCalledTimes(1)
    expect(create.mock.calls[0]?.[1]).toEqual({ draft: true })
  })

  it('kho rỗng và pool_then_filename: caption lấy từ tên file', async () => {
    const { svc, create, drop } = setup({ rule: RULE, pool: null })
    await svc.ingest(await drop('canh_chua_ngay_mua.mp4', 'khong phai mp4'))
    const input = create.mock.calls[0]?.[0]
    expect(input?.content).toBe('canh chua ngay mua')
    expect(input?.targets[0]?.renderedContent).toBe('canh chua ngay mua')
  })

  it('create lỗi: file sang _loi, không trả về thư mục trang, có ghi kết quả', async () => {
    const { svc, create, drop, inbox } = setup({ rule: RULE })
    create.mockRejectedValueOnce(new Error('db down'))
    await svc.ingest(await drop('a.jpg', 'x'))
    expect(await readdir(join(inbox, 'Trang A_123'))).toEqual([])
    expect(await readdir(join(inbox, '_loi'))).toHaveLength(1)
    expect((await svc.overview()).recent[0]?.result).toContain('db down')
  })

  it('kết quả ghi bởi một service đọc được từ service khác dùng chung kho', async () => {
    const a = setup({ rule: RULE })
    const b = setup({ store: a.store })
    await a.svc.ingest(await a.drop('a.jpg', 'x'))
    const seen = (await b.svc.overview()).recent
    expect(seen).toHaveLength(1)
    expect(seen[0]?.file).toContain('a.jpg')
  })
})
