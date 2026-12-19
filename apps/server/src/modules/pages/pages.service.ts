import {
  type PageDto,
  type PublishMode,
  type ScheduleRule,
  type SlotDto,
  slotDto,
} from '@tap/shared'
import { HttpError } from '../../lib/http-error'
import type { TokensService } from '../accounts/tokens.service'
import { type GraphClient, GraphError } from '../facebook/graph-client'
import { scrubToken } from '../facebook/graph-error'
import type { RulesRepository } from '../rules/rules.repository'
import type { SettingsService } from '../settings/settings.service'
import type { PageRow, PagesRepository } from './pages.repository'

type Cipher = { encrypt(plain: string): string; decrypt(enc: string): string }

/** Target đã hẹn trên Facebook nhưng gỡ lỗi khi đổi trang về `tool`. */
export type PublishModeFailure = { id: string; error: string }

export type PageCandidate = {
  id: string
  name: string
  pictureUrl: string | null
}

type AccountsResponse = {
  data: {
    id: string
    name: string
    access_token?: string
    picture?: { data?: { url?: string } }
  }[]
  paging?: { next?: string; cursors?: { after?: string } }
}

const MAX_ACCOUNT_PAGES = 20

function toDto(r: PageRow, rule: ScheduleRule | null = null): PageDto {
  return {
    id: r.id,
    name: r.name,
    about: r.about,
    pictureUrl: r.pictureUrl,
    status: r.status,
    publishMode: r.publishMode,
    rule,
  }
}

function mapGraphError(e: unknown, secrets: string[] = []): never {
  if (e instanceof GraphError) {
    const msg = scrubToken(e.message, secrets)
    if (e.kind === 'token') throw new HttpError(400, 'invalid_user_token', msg)
    throw new HttpError(502, 'facebook_error', msg)
  }
  throw e
}

export function createPagesService(deps: {
  repo: PagesRepository
  rules: Pick<
    RulesRepository,
    'getOwnerRule' | 'listPageRules' | 'upsertMany' | 'deleteOwner'
  >
  graph: GraphClient
  cipher: Cipher
  settings: Pick<SettingsService, 'getAppCredentials' | 'get'>
  /** Có ⇒ token đọc từ page_tokens (vòng xoay); thiếu thì dùng token cũ của trang. */
  tokens?: Pick<TokensService, 'pickToken' | 'checkPage'>
  /**
   * Gọi sau khi đã lưu chế độ đăng mới (chỉ khi thật sự đổi): xử lý bài đã đẩy lên
   * Facebook khi chuyển facebook ↔ tool. Trả về các target gỡ trên Facebook bị lỗi.
   */
  onPublishModeChange?: (change: {
    pageId: string
    from: PublishMode
    to: PublishMode
  }) => Promise<{ failed: PublishModeFailure[] } | undefined>
}) {
  const { repo, rules, graph, cipher, settings } = deps

  async function requireCredentials() {
    const creds = await settings.getAppCredentials()
    if (!creds) {
      throw new HttpError(
        400,
        'app_not_configured',
        'Chưa cấu hình Facebook App ID/Secret',
      )
    }
    return creds
  }

  async function withRule(r: PageRow): Promise<PageDto> {
    return toDto(r, await rules.getOwnerRule('page', r.id))
  }

  async function requirePage(id: string): Promise<PageRow> {
    const page = await repo.get(id)
    if (!page) throw new HttpError(404, 'not_found', 'Không tìm thấy trang')
    return page
  }

  async function fetchAccounts(userToken: string) {
    const creds = await requireCredentials()
    try {
      const exchanged = await graph.get<{ access_token: string }>(
        '/oauth/access_token',
        {
          grant_type: 'fb_exchange_token',
          client_id: creds.appId,
          client_secret: creds.appSecret,
          fb_exchange_token: userToken,
        },
        userToken,
      )
      const longToken = exchanged.access_token
      const all: AccountsResponse['data'] = []
      let after: string | undefined
      for (let i = 0; i < MAX_ACCOUNT_PAGES; i++) {
        const params: Record<string, string> = {
          fields: 'id,name,picture{url},access_token,tasks',
        }
        if (after) params.after = after
        const res = await graph.get<AccountsResponse>(
          '/me/accounts',
          params,
          longToken,
        )
        all.push(...res.data)
        after = res.paging?.cursors?.after
        if (!res.paging?.next || !after) break
      }
      return all
    } catch (e) {
      return mapGraphError(e, [creds.appSecret, userToken])
    }
  }

  function validateSlots(slots: SlotDto[]) {
    const out: { timeOfDay: string; weekdays: number[] }[] = []
    for (const s of slots) {
      const parsed = slotDto.safeParse(s)
      const m =
        parsed.success && /^(\d{2}):(\d{2})$/.exec(parsed.data.timeOfDay)
      if (!parsed.success || !m || Number(m[1]) > 23 || Number(m[2]) > 59) {
        throw new HttpError(400, 'invalid_input', 'Khung giờ không hợp lệ')
      }
      const weekdays = [...new Set(parsed.data.weekdays)].sort((a, b) => a - b)
      if (weekdays.length === 0) {
        throw new HttpError(400, 'invalid_input', 'Phải chọn ít nhất một ngày')
      }
      out.push({ timeOfDay: parsed.data.timeOfDay, weekdays })
    }
    return out
  }

  return {
    async listCandidates(userToken: string): Promise<PageCandidate[]> {
      const accounts = await fetchAccounts(userToken)
      return accounts.map((a) => ({
        id: a.id,
        name: a.name,
        pictureUrl: a.picture?.data?.url ?? null,
      }))
    },

    async importPages(
      userToken: string,
      pageIds: string[],
    ): Promise<PageDto[]> {
      const ids = [...new Set(pageIds)]
      const accounts = await fetchAccounts(userToken)
      const byId = new Map(accounts.map((a) => [a.id, a]))
      const missing = ids.filter((id) => !byId.get(id)?.access_token)
      if (missing.length > 0) {
        throw new HttpError(
          400,
          'page_not_found',
          `Không tìm thấy trang trong tài khoản: ${missing.join(', ')}`,
        )
      }
      const { defaultPublishMode } = await settings.get()
      await repo.upsertMany(
        ids.map((id) => {
          const a = byId.get(id)
          return {
            id,
            name: a?.name ?? id,
            pictureUrl: a?.picture?.data?.url ?? null,
            accessToken: cipher.encrypt(a?.access_token ?? ''),
            publishMode: defaultPublishMode,
          }
        }),
      )
      return Promise.all((await repo.getMany(ids)).map(withRule))
    },

    async removeMany(pageIds: string[]) {
      if (!repo.removeMany) throw new Error('Chưa kết nối kho trang')
      const ids = [...new Set(pageIds)]
      const removed = await repo.removeMany(ids)
      return { removed: removed.length, skipped: ids.length - removed.length }
    },

    async list(): Promise<PageDto[]> {
      const [rows, pageRules] = await Promise.all([
        repo.list(),
        rules.listPageRules(),
      ])
      return rows.map((r) => toDto(r, pageRules[r.id] ?? null))
    },

    async setStatus(id: string, status: string): Promise<PageDto> {
      if (status !== 'active' && status !== 'disabled') {
        throw new HttpError(400, 'invalid_input', 'Trạng thái không hợp lệ')
      }
      const page = await requirePage(id)
      await repo.setStatus(id, status)
      if (page.publishMode === 'facebook' && page.status !== status) {
        // Tắt trang: gỡ bài đã hẹn trên Facebook về `queued` như khi đổi về `tool`
        // (đến giờ sẽ failed "Trang đang tắt" thay vì Facebook tự đăng).
        // Bật lại: gửi job để đẩy lịch lại các bài `queued`.
        const r = await deps.onPublishModeChange?.({
          pageId: id,
          from: status === 'disabled' ? 'facebook' : 'tool',
          to: status === 'disabled' ? 'tool' : 'facebook',
        })
        for (const f of r?.failed ?? []) {
          console.error(
            `[pages] tắt trang ${id}: không gỡ được bài hẹn ${f.id} trên Facebook: ${f.error}`,
          )
        }
      }
      return withRule(await requirePage(id))
    },

    async setPublishMode(
      id: string,
      mode: string,
    ): Promise<{ page: PageDto; failed: PublishModeFailure[] }> {
      if (mode !== 'tool' && mode !== 'facebook') {
        throw new HttpError(400, 'invalid_input', 'Chế độ đăng không hợp lệ')
      }
      const page = await requirePage(id)
      let failed: PublishModeFailure[] = []
      if (page.publishMode !== mode) {
        await repo.setPublishMode(id, mode)
        const r = await deps.onPublishModeChange?.({
          pageId: id,
          from: page.publishMode,
          to: mode,
        })
        failed = r?.failed ?? []
      }
      return { page: await withRule(await requirePage(id)), failed }
    },

    async get(id: string): Promise<PageDto> {
      return withRule(await requirePage(id))
    },

    async check(id: string): Promise<PageDto> {
      if (deps.tokens) {
        await requirePage(id)
        await deps.tokens.checkPage(id)
        return withRule(await requirePage(id))
      }
      const page = await requirePage(id)
      const creds = await requireCredentials()
      // Ý định của người dùng thắng: trang đã tắt thì check không đổi status.
      const locked = page.status === 'disabled'
      if (!page.accessToken) {
        if (!locked) await repo.setStatus(id, 'token_invalid')
        return withRule(await requirePage(id))
      }
      let valid: boolean
      try {
        const res = await graph.get<{ data?: { is_valid?: boolean } }>(
          '/debug_token',
          { input_token: cipher.decrypt(page.accessToken) },
          `${creds.appId}|${creds.appSecret}`,
        )
        valid = res.data?.is_valid === true
      } catch (e) {
        if (e instanceof GraphError && e.kind === 'token') valid = false
        else {
          return mapGraphError(e, [
            creds.appSecret,
            cipher.decrypt(page.accessToken),
          ])
        }
      }
      if (locked) return withRule(page)
      if (!valid) {
        if (page.status !== 'token_invalid') {
          await repo.setStatus(id, 'token_invalid')
        }
      } else if (page.status === 'token_invalid') {
        await repo.setStatus(id, 'active')
      }
      return withRule(await requirePage(id))
    },

    async getSlots(id: string): Promise<SlotDto[]> {
      await requirePage(id)
      const rule = await rules.getOwnerRule('page', id)
      if (rule?.type !== 'fixed_slots') return []
      return rule.slots
        .map((s, i) => ({ id: String(i), ...s }))
        .sort((a, b) => a.timeOfDay.localeCompare(b.timeOfDay))
    },

    async replaceSlots(id: string, slots: SlotDto[]): Promise<SlotDto[]> {
      const valid = validateSlots(slots)
      await requirePage(id)
      // Khung giờ của trang lưu thành quy tắc fixed_slots riêng của trang.
      if (valid.length === 0) {
        await rules.deleteOwner('page', id)
        return []
      }
      const existing = await rules.getOwnerRule('page', id)
      const keep = existing?.type === 'fixed_slots' ? existing : null
      await rules.upsertMany([{ type: 'page', id }], {
        type: 'fixed_slots',
        slots: valid,
        firstPostImmediately: keep?.firstPostImmediately ?? false,
        quietHours: keep?.quietHours ?? false,
      })
      return this.getSlots(id)
    },

    /** Token để thao tác trên trang; không đổi vòng xoay. */
    async getPageToken(id: string): Promise<string> {
      if (deps.tokens) return (await deps.tokens.pickToken(id)).token
      const page = await repo.get(id)
      if (!page?.accessToken) {
        throw new HttpError(409, 'token_missing', 'Trang chưa có token')
      }
      return cipher.decrypt(page.accessToken)
    },

    async getPublishMode(id: string): Promise<PublishMode | null> {
      return (await repo.get(id))?.publishMode ?? null
    },

    async getStatus(id: string): Promise<PageRow['status'] | null> {
      return (await repo.get(id))?.status ?? null
    },

    async markTokenInvalid(id: string): Promise<void> {
      await repo.setStatus(id, 'token_invalid')
    },
  }
}

export type PagesService = ReturnType<typeof createPagesService>
