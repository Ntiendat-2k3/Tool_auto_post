# Xoay vòng quản trị viên — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mỗi trang có nhiều page token (từ nhiều quản trị viên thật), đăng bài xoay vòng theo token dùng lâu nhất chưa dùng, token lỗi thì chuyển ngay sang token khác.

**Architecture:** Hai bảng mới `fb_accounts`, `page_tokens` và cột `post_targets.published_by_account_id`. Module mới `apps/server/src/modules/accounts/` gồm repository, `tokens.service.ts` (chọn/đánh dấu token) và `accounts.service.ts` (thêm/làm mới/xoá tài khoản). `pages.getPageToken` giữ tên nhưng đọc từ `page_tokens` (không đổi vòng xoay), nên mọi việc phụ không phải sửa. Chỉ `publish-target` (đăng bài chính và đẩy lịch Facebook) dùng vòng xoay và chuyển token khi lỗi.

**Tech Stack:** TypeScript, Hono, Drizzle/Postgres, pg-boss, zod (`@tap/shared`), React + antd + TanStack Query, vitest.

**Spec:** `docs/superpowers/specs/2026-12-19-lich-tu-nhien-xoay-vong-admin-design.md` (mục 7; ràng buộc mục 2, 8, 9)

## Global Constraints

- Token (user token và page token) luôn mã hoá bằng `cipher` hiện có trước khi ghi DB; mọi thông báo lỗi ra ngoài đi qua `scrubToken(msg, secrets)`; không bao giờ trả token qua HTTP.
- Vòng xoay: trong các `page_tokens` `active` của trang mà tài khoản không `disabled`, chọn `last_used_at` cũ nhất (null trước), hoà thì ngẫu nhiên.
- `last_used_at` chỉ cập nhật khi **đăng bài chính thành công** (tool) hoặc **đẩy lịch Facebook thành công** (chế độ facebook). Việc phụ (bình luận, xác nhận, sửa/xoá lịch, bio, insights) không đổi vòng xoay.
- Lỗi token = `GraphError.kind === 'token'` hoặc `'permission'` (mã 10, 200–299): đánh token đó `invalid` + `last_error`, thử token kế tiếp **trong cùng lần chạy, không tăng `attempts`**. Hết token ⇒ trang `token_invalid`, target `failed` như hiện nay.
- Mỗi lần một token bị đánh invalid, gửi Telegram: `Tài khoản {tên} mất quyền đăng trang {tên trang}`.
- `fb_accounts.status` chỉ phản ánh `user_token`; chỉ `disabled` mới loại token của tài khoản khỏi vòng xoay.
- Test: chỉ happy-path, **trừ** các case 7.6 (xoay đều; lỗi → token khác cùng lần chạy; hết token → failed + `token_invalid`; việc phụ không đổi vòng xoay).
- Commit kết thúc bằng `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Quyết định của người viết kế hoạch (ngoài spec)

1. **Dự phòng chuyển tiếp:** trang **chưa có dòng `page_tokens` nào** (job chuyển dữ liệu chưa chạy được, vd chưa cấu hình App) thì `pickToken` dùng `pages.access_token` với `accountId: null`. Có ít nhất một dòng thì không đọc cột cũ nữa. Lý do: mục "không được xảy ra" — không để bài `failed` chỉ vì job chuyển chưa chạy.
2. **Chuyển dữ liệu cũ chạy lúc worker khởi động** (`backfillLegacyTokens`), idempotent; trang nào lỗi mạng thì lần khởi động sau thử lại. Token mà `debug_token` không trả `user_id` thì tài khoản có id `legacy:<pageId>`.
3. `importPages` vẫn ghi `pages.access_token` (để dự phòng 1) **và** ghi `fb_accounts` + `page_tokens`.
4. Việc phụ không có chuyển token khi lỗi (giữ hành vi hiện tại) — spec chỉ đòi chuyển token cho bài chính.
5. `pages.check(id)` chuyển sang kiểm tra từng `page_tokens` của trang (`tokens.checkPage`), trang `active` nếu còn ≥ 1 token active.

## Review Focus

1. **Trang chưa chuyển dữ liệu vẫn đăng được** (chỉ có `pages.access_token`, chưa có `page_tokens`). (Task 2.)
2. **Hai token cùng lỗi liên tiếp trong một lần đăng** — thử token thứ ba, `attempts` không tăng. (Task 3.)
3. **Lỗi mơ hồ ở bước cuối (`phase: 'final'`, mạng) không bị coi là lỗi token** — vẫn `failed` "không rõ đã đăng hay chưa", không thử token khác (tránh đăng trùng). (Task 3.)
4. **Xoá tài khoản cuối cùng của một trang** ⇒ trang `token_invalid`, không còn đăng bằng token đã xoá. (Task 5.)
5. **Tài khoản `disabled`** ⇒ token của nó không được chọn, kể cả khi là token duy nhất (trang coi như hết token). (Task 2.)

---

### Task 1: Bảng, migration và repository token

**Files:**
- Create: `apps/server/src/db/schema/fb-accounts.ts` (`fbAccounts`, `pageTokens`), export trong `apps/server/src/db/schema/index.ts`
- Modify: `apps/server/src/db/schema/post-targets.ts` (`publishedByAccountId: text('published_by_account_id').references(() => fbAccounts.id, { onDelete: 'set null' })`)
- Create: migration `0017_*` bằng `pnpm --filter server exec drizzle-kit generate --name xoay_vong_admin`
- Create: `apps/server/src/modules/accounts/accounts.repository.ts`, `choose-token.ts`
- Test: `apps/server/src/modules/accounts/choose-token.test.ts`, `accounts.repository.db.test.ts`
- Create: `packages/shared/src/accounts/account.schema.ts` (+ export ở `packages/shared/src/index.ts`)

**Interfaces:**
- Produces:
  ```ts
  // shared
  export const ACCOUNT_STATUSES = ['active', 'token_invalid', 'disabled'] as const
  export const PAGE_TOKEN_STATUSES = ['active', 'invalid'] as const
  export type AccountStatus, PageTokenStatus
  export const accountDto = z.object({ id, name, status: z.enum(ACCOUNT_STATUSES),
    pageCount: z.number().int(), activePageCount: z.number().int(),
    lastCheckedAt: z.string().nullable(), hasUserToken: z.boolean() })
  // choose-token.ts
  export type TokenRow = { pageId: string; accountId: string; accessToken: string
    status: PageTokenStatus; lastUsedAt: Date | null; accountStatus: AccountStatus }
  export function chooseToken(rows: TokenRow[], rng: () => number, exclude?: Set<string>): TokenRow | null
  // accounts.repository.ts — createAccountsRepository(db)
  upsertAccount(a: { id: string; name: string; userToken: string | null }): Promise<void>  // userToken đã mã hoá; null không ghi đè token cũ
  setAccountStatus(id: string, status: AccountStatus, checkedAt?: Date): Promise<void>
  getAccount(id: string): Promise<{ id; name; userToken: string | null; status: AccountStatus } | null>
  listAccounts(): Promise<{ id; name; status; lastCheckedAt: Date | null; hasUserToken: boolean; pageCount: number; activePageCount: number }[]>
  deleteAccount(id: string): Promise<{ pageIds: string[] }>     // xoá page_tokens rồi tài khoản; trả các trang bị ảnh hưởng
  upsertPageToken(t: { pageId; accountId; accessToken /* đã mã hoá */ }): Promise<void>  // status về 'active', last_error null
  tokensOfPage(pageId: string): Promise<TokenRow[]>   // join fb_accounts lấy accountStatus
  markUsed(pageId: string, accountId: string, at: Date): Promise<void>
  markInvalid(pageId: string, accountId: string, error: string): Promise<void>
  setTokenStatus(pageId: string, accountId: string, status: PageTokenStatus): Promise<void>
  allTokens(): Promise<TokenRow[]>
  pagesWithoutTokens(): Promise<string[]>  // trang chưa xoá, có access_token, chưa có page_tokens
  adminsByPage(): Promise<Record<string, { active: number; total: number; names: string[] }>>
  ```
  Bảng theo spec 7.1; `page_tokens` PK `(page_id, account_id)`, FK `pages.id` và `fb_accounts.id` `onDelete: 'cascade'`.

- [ ] **Step 1: Viết test `chooseToken`**

```ts
const row = (accountId: string, lastUsedAt: Date | null, over: Partial<TokenRow> = {}): TokenRow => ({
  pageId: 'p1', accountId, accessToken: `enc-${accountId}`, status: 'active',
  lastUsedAt, accountStatus: 'active', ...over })
it('chọn token dùng lâu nhất chưa dùng, null trước', () => {
  const rows = [row('a', new Date(2000)), row('b', null), row('c', new Date(1000))]
  expect(chooseToken(rows, () => 0)?.accountId).toBe('b')
})
it('bỏ token invalid, tài khoản disabled và token đã thử', () => {
  const rows = [row('a', null, { status: 'invalid' }), row('b', null, { accountStatus: 'disabled' }), row('c', new Date(5)), row('d', new Date(1))]
  expect(chooseToken(rows, () => 0, new Set(['d']))?.accountId).toBe('c')
})
it('tài khoản token_invalid (user token hết hạn) vẫn được chọn', () => {
  expect(chooseToken([row('a', null, { accountStatus: 'token_invalid' })], () => 0)?.accountId).toBe('a')
})
it('xoay đều giữa 3 token sau 6 lần dùng', () => {
  const rows = [row('a', null), row('b', null), row('c', null)]
  const count: Record<string, number> = {}
  for (let i = 0; i < 6; i++) {
    const r = chooseToken(rows, () => 0.5) as TokenRow
    count[r.accountId] = (count[r.accountId] ?? 0) + 1
    r.lastUsedAt = new Date(i + 1)
  }
  expect(count).toEqual({ a: 2, b: 2, c: 2 })
})
```

- [ ] **Step 2: Chạy `pnpm vitest run apps/server/src/modules/accounts/choose-token.test.ts` → FAIL** (module không có). **Step 3:** cài `chooseToken` (lọc, sắp `lastUsedAt` tăng dần với null = −∞, lấy nhóm bằng nhau đầu tiên, chọn `floor(rng() * n)`).

- [ ] **Step 4: Schema + migration + repository.** Chạy generate, đọc SQL sinh ra (chỉ CREATE TABLE/ALTER ADD COLUMN), `pnpm --filter server db:migrate` (hoặc lệnh migrate dự án đang dùng). Viết `accounts.repository.db.test.ts` theo mẫu `*.db.test.ts` hiện có: `upsertAccount` + `upsertPageToken` rồi `tokensOfPage` trả 1 dòng `active` với `accountStatus: 'active'`; `deleteAccount` trả `pageIds: ['<page>']` và `tokensOfPage` rỗng.

- [ ] **Step 5: Chạy `pnpm typecheck && pnpm vitest run apps/server/src/modules/accounts packages/shared` → PASS; `pnpm --filter server exec drizzle-kit check` → sạch.**

- [ ] **Step 6: Commit** — `feat(db): bảng tài khoản Facebook và page token`

---

### Task 2: Dịch vụ token và `getPageToken` mới

**Files:**
- Create: `apps/server/src/modules/accounts/tokens.service.ts` (+ `tokens.service.test.ts`)
- Modify: `apps/server/src/modules/pages/pages.service.ts` (`getPageToken`, `check`), `apps/server/src/container.ts`

**Interfaces:**
- Consumes: `AccountsRepository`, `chooseToken` (Task 1).
- Produces:
  ```ts
  export type PickedToken = { token: string; accountId: string | null }
  export function createTokensService(deps: {
    repo: AccountsRepository
    pages: Pick<PagesRepository, 'get' | 'setStatus'>
    cipher: Cipher; graph: GraphClient
    settings: Pick<SettingsService, 'getAppCredentials'>
    notify?: (text: string) => Promise<void>
    now?: () => Date; rng?: () => number
  }): {
    pickToken(pageId: string, exclude?: Set<string>): Promise<PickedToken>   // không có ⇒ HttpError(409,'token_missing','Trang chưa có token')
    markUsed(pageId: string, accountId: string | null): Promise<void>        // null ⇒ bỏ qua
    markInvalid(pageId: string, accountId: string | null, error: string): Promise<void> // ghi invalid + notify; accountId null ⇒ không làm gì
    checkPage(pageId: string): Promise<{ active: number }>                   // debug_token từng token, bật/tắt status; cập nhật pages.status
    checkAll(): Promise<void>                                                 // checkPage mọi trang có token
  }
  export type TokensService = ReturnType<typeof createTokensService>
  ```
  `pickToken`: dòng `page_tokens` của trang rỗng ⇒ dự phòng `pages.access_token` (quyết định 1), có dòng nhưng `chooseToken` trả null ⇒ `token_missing`. `markInvalid` gửi `notify` với tên tài khoản và tên trang. `checkPage` giữ quy tắc "trang `disabled` không bị đổi status" như `check` hiện có.
  `pages.service`: thêm dep `tokens: Pick<TokensService, 'pickToken' | 'checkPage'>`; `getPageToken(id)` = `(await tokens.pickToken(id)).token` (không `markUsed`); `check(id)` gọi `tokens.checkPage(id)` rồi trả `withRule`.

- [ ] **Step 1: Viết test** (fake repo trong bộ nhớ, `cipher` giả `enc:`/`dec`)

```ts
it('trang chưa có page_tokens dùng token cũ của trang', async () => {
  const svc = setup({ pageToken: 'enc:old', tokens: [] })
  expect(await svc.pickToken('p1')).toEqual({ token: 'old', accountId: null })
})
it('xoay vòng: đánh dấu dùng xong thì lần sau chọn token khác', async () => {
  const svc = setup({ tokens: [tok('a'), tok('b')] })
  const first = await svc.pickToken('p1')
  await svc.markUsed('p1', first.accountId)
  expect((await svc.pickToken('p1')).accountId).not.toBe(first.accountId)
})
it('getPageToken của trang không đổi vòng xoay', async () => {
  const { pages, repo } = setupPages({ tokens: [tok('a'), tok('b')] })
  await pages.getPageToken('p1'); await pages.getPageToken('p1')
  expect(repo.usedCalls).toBe(0)
})
it('tài khoản disabled là token duy nhất ⇒ token_missing', async () => {
  const svc = setup({ tokens: [tok('a', { accountStatus: 'disabled' })] })
  await expect(svc.pickToken('p1')).rejects.toMatchObject({ code: 'token_missing' })
})
it('markInvalid gửi Telegram tên tài khoản và trang', async () => {
  const notify = vi.fn(async () => {})
  const svc = setup({ tokens: [tok('a')], notify })
  await svc.markInvalid('p1', 'a', 'OAuth 190')
  expect(notify).toHaveBeenCalledWith('Tài khoản An mất quyền đăng trang Trang 1')
})
```

- [ ] **Step 2: Chạy `pnpm vitest run apps/server/src/modules/accounts/tokens.service.test.ts` → FAIL. Step 3: Cài; sửa `pages.service` và nối ở `container.ts` (`notify` = notifier Telegram hiện có nếu container có; nếu không có hàm gửi văn bản thô thì thêm `sendText(text)` vào notifier).**

- [ ] **Step 4: Chạy `pnpm typecheck && pnpm vitest run apps/server/src/modules/accounts apps/server/src/modules/pages` → PASS** (test `pages.service.test.ts` cũ về `check`/`getPageToken` sửa fake cho có `tokens`; ghi ruling).

- [ ] **Step 5: Commit** — `feat(accounts): chọn page token theo vòng xoay`

---

### Task 3: Đăng bài xoay vòng và chuyển token khi lỗi

**Files:**
- Modify: `apps/server/src/jobs/publish-target.ts`, `apps/server/src/modules/posts/publish.repository.ts` (`PublishPatch.publishedByAccountId`), `apps/server/src/worker.ts`
- Test: `apps/server/src/jobs/publish-target.test.ts`

**Interfaces:**
- Consumes: `TokensService.pickToken | markUsed | markInvalid` (Task 2).
- Produces: `PublishTargetDeps.tokens: Pick<TokensService, 'pickToken' | 'markUsed' | 'markInvalid'>` (bắt buộc; `pages.getPageToken` không còn dùng trong file này). `buildInput(target, content, token)` nhận token từ ngoài.

Vòng lặp cho cả đăng chính (bước 6) và `pushToFacebook`:

```
tried = new Set<string>()
loop:
  picked = tokens.pickToken(pageId, tried)        // token_missing ⇒ thoát vòng, xử lý như lỗi token hiện tại (check trang + failed MSG_TOKEN_INVALID / đẩy lịch: về queued + FB_PUSH_FAILED_NOTE)
  try publish/scheduleOnFb với picked.token
  catch err:
    cause = GraphError của err (PublishError.cause hoặc chính nó)
    if cause.kind ∈ {'token','permission'} và không phải (phase 'final' và cause.kind ∈ WRITE_CAUSE_KINDS):
      tokens.markInvalid(pageId, picked.accountId, scrubToken(cause.message, [picked.token]))
      if picked.accountId === null: xử lý như hiện tại (không còn token khác)
      tried.add(picked.accountId); continue
    xử lý như hiện tại (onPublishError / nhánh đẩy lịch)
success: tokens.markUsed(pageId, picked.accountId); ghi publishedByAccountId: picked.accountId cùng patch published / scheduled_on_fb
```

Khi vòng thoát vì hết token sau ít nhất một lỗi token: gọi `pages.markTokenInvalid(pageId)` rồi `fail(... MSG_TOKEN_INVALID)` với `attempts` của lần chạy này (đăng chính) — giống nhánh `cause.kind === 'token'` hiện có.

- [ ] **Step 1: Viết test** (thêm option `tokens` vào `setup`: danh sách `{ accountId, token }`, fake `pickToken` theo thứ tự bỏ `exclude`, ghi lại `used`/`invalid`)

```ts
it('token đầu lỗi ⇒ đăng bằng token kế tiếp trong cùng lần chạy', async () => {
  const s = setup({}, { tokens: ['a', 'b'], publish: failFirstWith(tokenErr) })
  await s.handler('t1')
  expect(s.row.status).toBe('published')
  expect(s.row.attempts).toBe(1)
  expect(s.tokens.invalid).toEqual(['a'])
  expect(s.tokens.used).toEqual(['b'])
  expect(s.row.publishedByAccountId).toBe('b')
})
it('mọi token lỗi ⇒ failed và trang token_invalid', async () => {
  const s = setup({}, { tokens: ['a', 'b'], publish: async () => { throw tokenErr } })
  await s.handler('t1')
  expect(s.row.status).toBe('failed')
  expect(s.row.errorMessage).toBe(MSG_TOKEN_INVALID)
  expect(s.markTokenInvalid).toHaveBeenCalledWith('p1')
})
it('đăng thành công ghi markUsed đúng tài khoản', async () => {
  const s = setup({}, { tokens: ['a'] })
  await s.handler('t1')
  expect(s.tokens.used).toEqual(['a'])
})
it('đẩy lịch Facebook: token lỗi ⇒ token khác, ghi publishedByAccountId', async () => {
  const s = setup({ scheduledAt: min(60) }, { publishMode: 'facebook', tokens: ['a', 'b'], scheduleOnFb: failFirstWith(tokenErr) })
  await s.handler('t1')
  expect(s.row.status).toBe('scheduled_on_fb')
  expect(s.row.publishedByAccountId).toBe('b')
})
```

`tokenErr = new PublishError('prepare', new GraphError('token', 'Error validating access token', { code: 190 }))` (khớp chữ ký thật của hai lớp lỗi trong code).

- [ ] **Step 2: Chạy `pnpm vitest run apps/server/src/jobs/publish-target.test.ts` → FAIL. Step 3: Cài; cập nhật các fake cũ (dùng `tokens` một token `'a'`).**

- [ ] **Step 4: Chạy `pnpm typecheck && pnpm vitest run apps/server/src/jobs` → PASS.**

- [ ] **Step 5: Commit** — `feat(publish): xoay vòng token và chuyển token khi lỗi`

---

### Task 4: Chuyển token cũ sang `page_tokens`

**Files:**
- Create: `apps/server/src/modules/accounts/backfill-legacy-tokens.ts` (+ test)
- Modify: `apps/server/src/worker.ts` (gọi một lần sau khi khởi động, lỗi chỉ log)

**Interfaces:**
- Consumes: `AccountsRepository.pagesWithoutTokens | upsertAccount | upsertPageToken | markInvalid`.
- Produces: `backfillLegacyTokens(deps: { repo: AccountsRepository; pages: Pick<PagesRepository, 'get'>; graph: GraphClient; cipher: Cipher; settings: Pick<SettingsService, 'getAppCredentials'>; log: (m: string) => void }): Promise<{ moved: number; invalid: number; skipped: number }>`. Không có App credentials ⇒ trả `skipped` = số trang, không làm gì. Mỗi trang: `/debug_token?input_token=<token>` bằng app token; `user_id` có ⇒ tài khoản `user_id` (tên tạm = `user_id`, `userToken: null`), không có ⇒ `legacy:<pageId>`; `is_valid === false` ⇒ `upsertPageToken` rồi `markInvalid(..., 'Token không còn hợp lệ')`. Lỗi mạng/khác ⇒ `skipped++`, để lần sau.

- [ ] **Step 1: Viết test** — fake graph trả `{ data: { is_valid: true, user_id: 'u1' } }` cho trang `p1` có `access_token`: kết quả `{ moved: 1, invalid: 0, skipped: 0 }`, repo có tài khoản `u1` tên `u1` và page token `p1/u1` mang đúng chuỗi mã hoá cũ (không giải mã rồi mã hoá lại).
- [ ] **Step 2: Chạy → FAIL. Step 3: Cài + nối worker. Step 4: `pnpm typecheck && pnpm vitest run apps/server/src/modules/accounts` → PASS.**
- [ ] **Step 5: Commit** — `feat(accounts): chuyển token cũ của trang sang vòng xoay`

---

### Task 5: Dịch vụ và API tài khoản

**Files:**
- Create: `apps/server/src/modules/accounts/accounts.service.ts`, `accounts.routes.ts` (+ `accounts.service.test.ts`)
- Modify: `apps/server/src/app.ts`, `apps/server/src/container.ts`, `apps/server/src/modules/pages/pages.service.ts` (`importPages` ghi tài khoản + page token; tách `fetchAccounts` thành hàm dùng chung `fetchUserAccounts(graph, creds, userToken)` trả `{ longToken, me: { id, name }, accounts }` đặt ở `apps/server/src/modules/accounts/facebook-accounts.ts`)

**Interfaces:**
- Consumes: `AccountsRepository`, `TokensService` (Task 1–2).
- Produces:
  ```ts
  createAccountsService(deps: { repo; pages: Pick<PagesRepository,'list'|'setStatus'|'get'>; graph; cipher; settings: Pick<SettingsService,'getAppCredentials'> })
  add(userToken: string): Promise<{ account: AccountDto; linked: number; candidates: PageCandidate[] }>
  refresh(id: string): Promise<{ account: AccountDto; linked: number; candidates: PageCandidate[] }> // không có user_token ⇒ 400 'no_user_token'; lỗi token ⇒ status token_invalid, 400 'invalid_user_token'
  list(): Promise<AccountDto[]>
  setStatus(id: string, status: 'active' | 'disabled'): Promise<AccountDto>
  remove(id: string): Promise<void>   // trang hết token active ⇒ pages.setStatus(id,'token_invalid') trừ trang disabled
  ```
  Routes `/api/accounts`: `GET /`, `POST /` `{ userToken }`, `POST /:id/refresh`, `PATCH /:id` `{ status }`, `DELETE /:id`. "Liên kết" = trang đã có trong tool, có `access_token` từ `/me/accounts`, và `tasks` chứa `CREATE_CONTENT`. `candidates` = trang trong `/me/accounts` chưa có trong tool. Lưu `user_token` = long-lived token đã mã hoá; `/me` thất bại ⇒ lỗi qua `mapGraphError` với `scrubToken`.
  `importPages(userToken, ids)`: sau khi upsert trang, gọi cùng logic liên kết cho các trang vừa nhập.

- [ ] **Step 1: Viết test**

```ts
it('thêm tài khoản: liên kết trang đã có trong tool, liệt kê trang mới', async () => {
  const s = setup({ pagesInTool: ['p1'], me: { id: 'u2', name: 'Bình' },
    accounts: [acc('p1', ['CREATE_CONTENT']), acc('p9', ['CREATE_CONTENT'])] })
  const r = await s.svc.add('short-token')
  expect(r.account).toMatchObject({ id: 'u2', name: 'Bình', status: 'active' })
  expect(r.linked).toBe(1)
  expect(r.candidates.map((c) => c.id)).toEqual(['p9'])
  expect(s.repo.tokens.get('p1/u2')?.accessToken).toBe('enc:tok-p1')
})
it('xoá tài khoản cuối cùng của trang ⇒ trang token_invalid', async () => {
  const s = setup({ pagesInTool: ['p1'], tokens: [['p1', 'u2']] })
  await s.svc.remove('u2')
  expect(s.pageStatus.get('p1')).toBe('token_invalid')
})
```

- [ ] **Step 2: Chạy → FAIL. Step 3: Cài service, routes, nối app/container, sửa `importPages`.**
- [ ] **Step 4: `pnpm typecheck && pnpm vitest run apps/server/src/modules/accounts apps/server/src/modules/pages` → PASS.**
- [ ] **Step 5: Commit** — `feat(accounts): thêm, làm mới, tắt và xoá tài khoản Facebook`

---

### Task 6: Kiểm tra định kỳ và bài hẹn Facebook khi mất token

**Files:**
- Modify: `apps/server/src/worker.ts` (gọi `tokens.checkAll()` trong job `DAILY_SUMMARY` hoặc thêm lịch hằng ngày 03:00 nếu `queues.ts` có mẫu; lỗi chỉ log)
- Create: `apps/server/src/modules/accounts/recheck-scheduled.ts` (+ test)
- Modify: `apps/server/src/modules/accounts/tokens.service.ts` (`markInvalid` gọi `onInvalid?(pageId, accountId)`), `apps/server/src/modules/posts/targets.repository.ts` nếu cần lọc `publishedByAccountId`

**Interfaces:**
- Produces: `recheckScheduledAfterTokenLoss(deps: { targets: { scheduledOnFbBy(pageId: string, accountId: string): Promise<{ id: string; fbPostId: string }[]>; requeue(id: string): Promise<boolean> }; pickToken: TokensService['pickToken']; graph: GraphClient; enqueue: (id: string, at: Date) => Promise<void>; now: () => Date; log }, pageId: string, accountId: string): Promise<{ kept: number; requeued: number }>`. Mỗi bài: `GET /{fbPostId}?fields=id` bằng token khác của trang; thành công ⇒ giữ; `GraphError` mã 100 (không tồn tại) ⇒ `requeue` (`scheduled_on_fb` → `queued`, xoá `fbPostId`, `fbScheduledAt`, `publishedByAccountId`) rồi `enqueue(id, now)`; lỗi khác ⇒ giữ, log. `requeue` thêm vào `targets.repository.ts` dùng `updateIf(id, ['scheduled_on_fb'], …)`.

- [ ] **Step 1: Viết test** — 2 bài `scheduled_on_fb` của `u2`: graph trả `{ id }` cho bài 1, ném `GraphError` mã 100 cho bài 2 ⇒ `{ kept: 1, requeued: 1 }`, `enqueue` gọi với bài 2.
- [ ] **Step 2: Chạy → FAIL. Step 3: Cài; nối `onInvalid` trong container/worker để gọi hàm này (bắt lỗi, chỉ log); thêm `checkAll` hằng ngày.**
- [ ] **Step 4: `pnpm typecheck && pnpm vitest run apps/server/src/modules/accounts apps/server/src/jobs` → PASS.**
- [ ] **Step 5: Commit** — `feat(accounts): kiểm tra token hằng ngày và đẩy lại bài hẹn bị mất`

---

### Task 7: Giao diện

**Files:**
- Modify: `packages/shared/src/pages/page.schema.ts` (`admins: z.object({ active, total, names: z.array(z.string()) }).optional()` trong `PageDto`), `apps/server/src/modules/pages/pages.service.ts` (`list` gắn `admins` từ `adminsByPage`)
- Modify: shared target DTO + `targets.repository.ts` list (`publishedByName: string | null` qua join `fb_accounts`)
- Create: `apps/web/src/features/accounts/accounts.api.ts`, `apps/web/src/features/accounts/ui/AccountsPanel.tsx` (+ `AccountsPanel.test.tsx`)
- Modify: `apps/web/src/routes/fanpage.tsx` (nút/khối "Tài khoản Facebook"), `apps/web/src/features/pages/ui/PagesTable.tsx` (dòng "Quản trị viên: {active}/{total}", `title` = tên), `apps/web/src/features/queue/ui/QueueTable.tsx` ("Đăng bởi: {tên}" khi có)

**Interfaces:**
- Consumes: routes Task 5, `accountDto` Task 1.
- Produces: `useAccounts()`, `useAddAccount()`, `useRefreshAccount()`, `useSetAccountStatus()`, `useRemoveAccount()` (invalidate `['accounts']` và `['pages']`).

AccountsPanel: ô dán user token (`Input.Password`) + nút "Thêm tài khoản"; sau khi thêm hiện "Đã liên kết {linked} trang" và, nếu có `candidates`, danh sách trang mới kèm nút nhập (dùng luồng nhập trang hiện có với chính token vừa dán). Bảng: tên, trạng thái (Hoạt động / Cần dán lại token / Đã tắt), số trang `{activePageCount}/{pageCount}`, kiểm tra lần cuối, nút Làm mới, Tắt/Bật, Xoá (antd `Popconfirm`). Trạng thái `token_invalid` hiện gợi ý "Dán lại token để làm mới danh sách trang".

- [ ] **Step 1: Viết test AccountsPanel** — mock `accounts.api` trả 1 tài khoản `{ name: 'An', status: 'token_invalid', pageCount: 3, activePageCount: 2 }` ⇒ thấy "An", "2/3", "Dán lại token để làm mới danh sách trang".
- [ ] **Step 2: Chạy → FAIL. Step 3: Cài UI và các cột.**
- [ ] **Step 4: `pnpm typecheck && pnpm vitest run apps/web` → PASS; biome sạch trên file đã sửa.**
- [ ] **Step 5: Commit** — `feat(web): quản lý tài khoản Facebook và hiện người đăng`

---

### Task 8: Kiểm tra cuối

- [ ] **Step 1:** `pnpm typecheck && pnpm vitest run -t '^(?!.*pickSequential)'` → PASS.
- [ ] **Step 2:** `pnpm exec biome check` trên file đã đổi → sạch; `pnpm --filter server exec drizzle-kit check` → sạch.
- [ ] **Step 3:** Sao lưu DB (`docker compose exec -T db pg_dump -U postgres tool_auto_post > <scratchpad>/backup-truoc-0017.sql`) trước khi migrate DB dev; sau khi worker khởi động: `select count(*) from page_tokens` = số trang có `access_token`; `GET /api/accounts` trả các tài khoản tạm; `GET /api/pages` có `admins`.
