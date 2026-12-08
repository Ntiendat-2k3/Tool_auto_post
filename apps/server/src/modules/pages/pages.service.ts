import { type PageDto, type SlotDto, slotDto } from '@tap/shared'
import { HttpError } from '../../lib/http-error'
import { type GraphClient, GraphError } from '../facebook/graph-client'
import type { SettingsService } from '../settings/settings.service'
import type { PageSlotsRepository } from './page-slots.repository'
import type { PageRow, PagesRepository } from './pages.repository'

type Cipher = { encrypt(plain: string): string; decrypt(enc: string): string }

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

function toDto(r: PageRow): PageDto {
  return {
    id: r.id,
    name: r.name,
    pictureUrl: r.pictureUrl,
    status: r.status,
    publishMode: r.publishMode,
  }
}

function redact(msg: string, secrets: string[]): string {
  let out = msg.replace(
    /(access_token|client_secret|fb_exchange_token|input_token)=[^&\s"'<>]*/gi,
    '$1=***',
  )
  for (const s of secrets) if (s) out = out.split(s).join('***')
  return out
}

function mapGraphError(e: unknown, secrets: string[] = []): never {
  if (e instanceof GraphError) {
    const msg = redact(e.message, secrets)
    if (e.kind === 'token') throw new HttpError(400, 'invalid_user_token', msg)
    throw new HttpError(502, 'facebook_error', msg)
  }
  throw e
}

export function createPagesService(deps: {
  repo: PagesRepository
  slotsRepo: PageSlotsRepository
  graph: GraphClient
  cipher: Cipher
  settings: Pick<SettingsService, 'getAppCredentials'>
}) {
  const { repo, slotsRepo, graph, cipher, settings } = deps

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
      await repo.upsertMany(
        ids.map((id) => {
          const a = byId.get(id)
          return {
            id,
            name: a?.name ?? id,
            pictureUrl: a?.picture?.data?.url ?? null,
            accessToken: cipher.encrypt(a?.access_token ?? ''),
          }
        }),
      )
      return (await repo.getMany(ids)).map(toDto)
    },

    async list(): Promise<PageDto[]> {
      return (await repo.list()).map(toDto)
    },

    async setStatus(id: string, status: string): Promise<PageDto> {
      if (status !== 'active' && status !== 'disabled') {
        throw new HttpError(400, 'invalid_input', 'Trạng thái không hợp lệ')
      }
      await requirePage(id)
      await repo.setStatus(id, status)
      return toDto(await requirePage(id))
    },

    async check(id: string): Promise<PageDto> {
      const page = await requirePage(id)
      const creds = await requireCredentials()
      // Ý định của người dùng thắng: trang đã tắt thì check không đổi status.
      const locked = page.status === 'disabled'
      if (!page.accessToken) {
        if (!locked) await repo.setStatus(id, 'token_invalid')
        return toDto(await requirePage(id))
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
      if (locked) return toDto(page)
      if (!valid) {
        if (page.status !== 'token_invalid') {
          await repo.setStatus(id, 'token_invalid')
        }
      } else if (page.status === 'token_invalid') {
        await repo.setStatus(id, 'active')
      }
      return toDto(await requirePage(id))
    },

    async getSlots(id: string): Promise<SlotDto[]> {
      await requirePage(id)
      return slotsRepo.list(id)
    },

    async replaceSlots(id: string, slots: SlotDto[]): Promise<SlotDto[]> {
      const valid = validateSlots(slots)
      await requirePage(id)
      return slotsRepo.replace(id, valid)
    },

    async getPageToken(id: string): Promise<string> {
      const page = await repo.get(id)
      if (!page?.accessToken) {
        throw new HttpError(409, 'token_missing', 'Trang chưa có token')
      }
      return cipher.decrypt(page.accessToken)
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
