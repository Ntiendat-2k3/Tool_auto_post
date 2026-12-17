import { randomBytes } from 'node:crypto'
import type { ScheduleRule } from '@tap/shared'
import { describe, expect, it } from 'vitest'
import { createCipher } from '../../lib/crypto'
import { GraphError } from '../facebook/graph-error'
import type { PageRow } from './pages.repository'
import { createPagesService } from './pages.service'

type Call = { path: string; params: Record<string, string>; token: string }

function setup(
  opts: {
    creds?: boolean
    responses?: Record<string, unknown[]>
    defaultMode?: 'tool' | 'facebook'
  } = {},
) {
  const rows = new Map<string, PageRow>()
  const calls: Call[] = []
  const pageRules = new Map<string, ScheduleRule>()
  const modeChanges: { pageId: string; from: string; to: string }[] = []
  const queues = { ...(opts.responses ?? {}) }
  const cipher = createCipher(randomBytes(32).toString('base64'))
  const repo = {
    async list() {
      return [...rows.values()]
    },
    async get(id: string) {
      return rows.get(id) ?? null
    },
    async getMany(ids: string[]) {
      return ids.flatMap((i) => (rows.has(i) ? [rows.get(i) as PageRow] : []))
    },
    async upsertMany(
      list: {
        id: string
        name: string
        pictureUrl: string | null
        accessToken: string
        publishMode: PageRow['publishMode']
      }[],
    ) {
      for (const r of list)
        rows.set(r.id, {
          ...r,
          status: rows.get(r.id)?.status === 'disabled' ? 'disabled' : 'active',
          groupId: null,
        })
    },
    async setPublishMode(id: string, mode: PageRow['publishMode']) {
      const r = rows.get(id)
      if (r) rows.set(id, { ...r, publishMode: mode })
    },
    async setStatus(id: string, status: PageRow['status']) {
      const r = rows.get(id)
      if (r) rows.set(id, { ...r, status })
    },
  }
  const rules = {
    async getOwnerRule(_t: 'page' | 'group', id: string) {
      return pageRules.get(id) ?? null
    },
    async listPageRules() {
      return Object.fromEntries(pageRules)
    },
    async upsertMany(
      targets: { type: 'page' | 'group'; id: string }[],
      rule: ScheduleRule,
    ) {
      for (const t of targets) pageRules.set(t.id, rule)
    },
    async deleteOwner(_t: 'page' | 'group', id: string) {
      pageRules.delete(id)
    },
  }
  const graph = {
    async get(path: string, params: Record<string, string>, token: string) {
      calls.push({ path, params, token })
      const q = queues[path]
      if (!q || q.length === 0) throw new Error(`no response for ${path}`)
      const next = q.shift()
      if (next instanceof Error) throw next
      return next
    },
    async post() {
      throw new Error('unused')
    },
    async postRaw() {
      throw new Error('unused')
    },
  } as never
  const settings = {
    async get() {
      return { defaultPublishMode: opts.defaultMode ?? 'tool' } as never
    },
    async getAppCredentials() {
      return opts.creds === false ? null : { appId: 'app', appSecret: 'sec' }
    },
  }
  const svc = createPagesService({
    repo,
    rules,
    graph,
    cipher,
    settings,
    onPublishModeChange: async (c) => {
      modeChanges.push(c)
    },
  })
  return { svc, rows, calls, pageRules, modeChanges }
}

const acct = (id: string) => ({
  id,
  name: `Page ${id}`,
  access_token: `tok-${id}`,
  picture: { data: { url: `http://img/${id}` } },
})

const exchange = { access_token: 'LONG' }

describe('pages service', () => {
  it.each(['Tiểu sử', '', null])(
    'list giữ nguyên about = %j',
    async (about) => {
      const { rows, svc } = setup()
      rows.set('p1', {
        id: 'p1',
        name: 'Page',
        about,
        pictureUrl: null,
        accessToken: null,
        status: 'active',
        publishMode: 'tool',
        groupId: null,
      })
      expect(await svc.list()).toMatchObject([{ about }])
    },
  )

  it('chưa cấu hình app thì listCandidates ném 400 app_not_configured', async () => {
    const { svc } = setup({ creds: false })
    await expect(svc.listCandidates('u')).rejects.toMatchObject({
      status: 400,
      code: 'app_not_configured',
    })
  })

  it('importPages chỉ lưu trang được chọn, token mã hoá, không lưu token người dùng', async () => {
    const { svc, rows, calls } = setup({
      responses: {
        '/oauth/access_token': [exchange],
        '/me/accounts': [{ data: [acct('p1'), acct('p2')] }],
      },
    })
    const out = await svc.importPages('USER', ['p1'])
    expect(out).toEqual([
      {
        id: 'p1',
        name: 'Page p1',
        pictureUrl: 'http://img/p1',
        status: 'active',
        publishMode: 'tool',
        groupId: null,
        rule: null,
      },
    ])
    expect([...rows.keys()]).toEqual(['p1'])
    const stored = rows.get('p1')?.accessToken
    expect(stored).toBeTruthy()
    expect(stored).not.toBe('tok-p1')
    expect(JSON.stringify([...rows.values()])).not.toContain('USER')
    expect(JSON.stringify([...rows.values()])).not.toContain('LONG')
    expect(JSON.stringify(out)).not.toContain('tok-p1')
    expect(calls[0]).toMatchObject({
      path: '/oauth/access_token',
      token: 'USER',
      params: {
        grant_type: 'fb_exchange_token',
        client_id: 'app',
        client_secret: 'sec',
        fb_exchange_token: 'USER',
      },
    })
    expect(calls[1]?.token).toBe('LONG')
  })

  it('id không có trong danh sách thì 400 page_not_found và không lưu gì', async () => {
    const { svc, rows } = setup({
      responses: {
        '/oauth/access_token': [exchange],
        '/me/accounts': [{ data: [acct('p1')] }],
      },
    })
    await expect(svc.importPages('U', ['p1', 'zz'])).rejects.toMatchObject({
      status: 400,
      code: 'page_not_found',
    })
    expect(rows.size).toBe(0)
  })

  it('gộp đủ các trang kết quả /me/accounts', async () => {
    const { svc, calls } = setup({
      responses: {
        '/oauth/access_token': [exchange],
        '/me/accounts': [
          {
            data: [acct('p1')],
            paging: { next: 'http://n', cursors: { after: 'C1' } },
          },
          { data: [acct('p2')], paging: { cursors: { after: 'C2' } } },
        ],
      },
    })
    const list = await svc.listCandidates('U')
    expect(list.map((c) => c.id)).toEqual(['p1', 'p2'])
    expect(calls[2]?.params.after).toBe('C1')
  })

  it('nhập lại trang đã có thì cập nhật token, tên và status về active', async () => {
    const { svc, rows } = setup({
      responses: {
        '/oauth/access_token': [exchange, exchange],
        '/me/accounts': [
          { data: [acct('p1')] },
          { data: [{ ...acct('p1'), name: 'Mới', access_token: 'tok-new' }] },
        ],
      },
    })
    await svc.importPages('U', ['p1'])
    const old = rows.get('p1')?.accessToken
    await svc.markTokenInvalid('p1')
    expect(rows.get('p1')?.status).toBe('token_invalid')
    await svc.importPages('U', ['p1'])
    expect(rows.get('p1')).toMatchObject({ name: 'Mới', status: 'active' })
    expect(rows.get('p1')?.accessToken).not.toBe(old)
    expect(await svc.getPageToken('p1')).toBe('tok-new')
  })

  it('nhập lại trang đang disabled thì giữ disabled', async () => {
    const { svc, rows } = setup({
      responses: {
        '/oauth/access_token': [exchange, exchange],
        '/me/accounts': [{ data: [acct('p1')] }, { data: [acct('p1')] }],
      },
    })
    await svc.importPages('U', ['p1'])
    const r = rows.get('p1')
    if (r) rows.set('p1', { ...r, status: 'disabled' })
    await svc.importPages('U', ['p1'])
    expect(rows.get('p1')?.status).toBe('disabled')
  })

  it('GraphError token khi nhập thành 400 invalid_user_token, lỗi khác thành 502', async () => {
    const a = setup({
      responses: {
        '/oauth/access_token': [new GraphError('token', 'hết hạn')],
      },
    })
    await expect(a.svc.listCandidates('U')).rejects.toMatchObject({
      status: 400,
      code: 'invalid_user_token',
    })
    const b = setup({
      responses: { '/oauth/access_token': [new GraphError('network', 'mạng')] },
    })
    await expect(b.svc.listCandidates('U')).rejects.toMatchObject({
      status: 502,
      code: 'facebook_error',
    })
  })

  it('message lỗi không lộ app secret', async () => {
    const { svc } = setup({
      responses: {
        '/oauth/access_token': [
          new GraphError('network', 'fail client_secret=sec&x=1 and sec raw'),
        ],
      },
    })
    const err = await svc.listCandidates('U').catch((e) => e)
    expect(err.status).toBe(502)
    expect(err.message).not.toContain('sec')
  })

  it('regex che giá trị chứa chữ s dù không nằm trong danh sách secret', async () => {
    const { svc } = setup({
      responses: {
        '/oauth/access_token': [
          new GraphError('network', 'bad client_secret=abcsXYZ&x=1'),
        ],
      },
    })
    const err = await svc.listCandidates('U').catch((e) => e)
    expect(err.message).not.toContain('abcsXYZ')
    expect(err.message).not.toContain('XYZ')
  })

  describe('check', () => {
    async function withPage(debug: unknown[]) {
      const s = setup({
        responses: {
          '/oauth/access_token': [exchange],
          '/me/accounts': [{ data: [acct('p1')] }],
          '/debug_token': debug,
        },
      })
      await s.svc.importPages('U', ['p1'])
      return s
    }

    it('is_valid:false thì token_invalid', async () => {
      const { svc, calls } = await withPage([{ data: { is_valid: false } }])
      expect((await svc.check('p1')).status).toBe('token_invalid')
      const c = calls.at(-1)
      expect(c?.params.input_token).toBe('tok-p1')
      expect(c?.token).toBe('app|sec')
    })

    it('hợp lệ trở lại thì token_invalid về active', async () => {
      const { svc } = await withPage([{ data: { is_valid: true } }])
      await svc.markTokenInvalid('p1')
      expect((await svc.check('p1')).status).toBe('active')
    })

    it('disabled vẫn giữ disabled khi token hợp lệ', async () => {
      const { svc } = await withPage([{ data: { is_valid: true } }])
      await svc.setStatus('p1', 'disabled')
      expect((await svc.check('p1')).status).toBe('disabled')
    })

    it('disabled giữ nguyên khi is_valid:false', async () => {
      const { svc } = await withPage([{ data: { is_valid: false } }])
      await svc.setStatus('p1', 'disabled')
      expect((await svc.check('p1')).status).toBe('disabled')
    })

    it('disabled giữ nguyên khi GraphError token', async () => {
      const { svc } = await withPage([new GraphError('token', 'hết hạn')])
      await svc.setStatus('p1', 'disabled')
      expect((await svc.check('p1')).status).toBe('disabled')
    })

    it('disabled giữ nguyên khi không có token', async () => {
      const { svc, rows } = await withPage([])
      const r = rows.get('p1') as PageRow
      rows.set('p1', { ...r, accessToken: null, status: 'disabled' })
      expect((await svc.check('p1')).status).toBe('disabled')
    })

    it('lỗi mạng thì 502 và giữ nguyên status', async () => {
      const { svc, rows } = await withPage([new GraphError('network', 'mạng')])
      await expect(svc.check('p1')).rejects.toMatchObject({ status: 502 })
      expect(rows.get('p1')?.status).toBe('active')
    })

    it('id lạ thì 404', async () => {
      const { svc } = setup()
      await expect(svc.check('nope')).rejects.toMatchObject({ status: 404 })
    })
  })

  it('setStatus chỉ nhận active|disabled', async () => {
    const { svc } = setup()
    await expect(svc.setStatus('p1', 'token_invalid')).rejects.toMatchObject({
      status: 400,
    })
  })

  describe('slots', () => {
    async function withPage() {
      const s = setup({
        responses: {
          '/oauth/access_token': [exchange],
          '/me/accounts': [{ data: [acct('p1')] }],
        },
      })
      await s.svc.importPages('U', ['p1'])
      return s
    }

    it('timeOfDay 25:00 hoặc phút > 59 thì 400', async () => {
      const { svc } = await withPage()
      await expect(
        svc.replaceSlots('p1', [{ timeOfDay: '25:00', weekdays: [1] }]),
      ).rejects.toMatchObject({ status: 400 })
      await expect(
        svc.replaceSlots('p1', [{ timeOfDay: '10:60', weekdays: [1] }]),
      ).rejects.toMatchObject({ status: 400 })
    })

    it('weekdays rỗng hoặc ngoài 0-6 thì 400', async () => {
      const { svc } = await withPage()
      await expect(
        svc.replaceSlots('p1', [{ timeOfDay: '10:00', weekdays: [] }]),
      ).rejects.toMatchObject({ status: 400 })
      await expect(
        svc.replaceSlots('p1', [{ timeOfDay: '10:00', weekdays: [7] }]),
      ).rejects.toMatchObject({ status: 400 })
    })

    it('thay thế khung giờ, loại trùng weekdays', async () => {
      const { svc, pageRules } = await withPage()
      const out = await svc.replaceSlots('p1', [
        { timeOfDay: '09:30', weekdays: [3, 1, 1] },
      ])
      expect(out).toMatchObject([{ timeOfDay: '09:30', weekdays: [1, 3] }])
      expect(await svc.getSlots('p1')).toHaveLength(1)
      // Lưu thành quy tắc fixed_slots riêng của trang.
      expect(pageRules.get('p1')).toMatchObject({
        type: 'fixed_slots',
        slots: [{ timeOfDay: '09:30', weekdays: [1, 3] }],
      })
      expect((await svc.list())[0]?.rule?.type).toBe('fixed_slots')
    })

    it('trang không tồn tại thì 404', async () => {
      const { svc } = setup()
      await expect(
        svc.replaceSlots('zz', [{ timeOfDay: '09:30', weekdays: [1] }]),
      ).rejects.toMatchObject({ status: 404 })
    })
  })

  describe('publishMode', () => {
    it('trang mới nhập lấy chế độ mặc định chung', async () => {
      const { svc } = setup({
        defaultMode: 'facebook',
        responses: {
          '/oauth/access_token': [exchange],
          '/me/accounts': [{ data: [acct('p1')] }],
        },
      })
      const out = await svc.importPages('U', ['p1'])
      expect(out[0]?.publishMode).toBe('facebook')
    })

    it('setPublishMode lưu chế độ và gọi hook khi có đổi', async () => {
      const { svc, modeChanges } = setup({
        responses: {
          '/oauth/access_token': [exchange],
          '/me/accounts': [{ data: [acct('p1')] }],
        },
      })
      await svc.importPages('U', ['p1'])
      const out = await svc.setPublishMode('p1', 'facebook')
      expect(out.page.publishMode).toBe('facebook')
      expect(out.failed).toEqual([])
      expect(modeChanges).toEqual([
        { pageId: 'p1', from: 'tool', to: 'facebook' },
      ])
    })
  })

  it('getPageToken trang thiếu thì 409 token_missing', async () => {
    const { svc } = setup()
    await expect(svc.getPageToken('x')).rejects.toMatchObject({
      status: 409,
      code: 'token_missing',
    })
  })
})
