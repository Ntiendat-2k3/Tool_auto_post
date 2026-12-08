# Kế hoạch B: Đăng bài tự động lên Fanpage Facebook — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Trên khung của Kế hoạch A, làm tool kết nối Fanpage qua Graph API, soạn bài (chữ, link, ảnh, video, Reels, comment đầu bài, spintax), xếp lịch, để worker tự đăng, quản lý hàng đợi, và tự chạy khi đăng nhập Windows.

**Architecture:** Mỗi bài (`posts`) sinh ra các target (`post_targets`), mỗi target là một bài trên một trang. Mỗi target có một job pg-boss `publish-target` với `startAfter = scheduled_at`. Handler idempotent: chỉ xử lý target `queued` có `scheduled_at` đã đến. Retry do handler tự quản bằng cách gửi job mới; pg-boss để `retryLimit: 0`. Worker xử lý tuần tự từng job một. Gọi Graph API qua `graphClient` được truyền vào; mỗi loại bài có một publisher riêng, chia rõ bước chuẩn bị (an toàn để thử lại) và bước cuối làm bài xuất hiện.

**Tech Stack:** như Kế hoạch A, thêm `busboy` (upload dạng stream), `date-fns` + `@date-fns/tz` (khung giờ theo `Asia/Ho_Chi_Minh`), `node:crypto` (AES-256-GCM), `fetch`/`FormData`/`fs.openAsBlob` có sẵn trong Node 26.

**Spec:** `docs/superpowers/specs/2026-12-08-dang-bai-facebook-design.md`. Kế hoạch này giả định Kế hoạch A đã xong, gồm `createApp(deps)`, `parseEnv`, `createDb`, `createBoss`, `http`, `AppShell` và `menuItems`.

**Mockup giao diện:** https://claude.ai/artifact/GJDuoAkLtpLnx2asZ2ThQ2. Gồm 4 màn ở cả theme tối và sáng: Tổng quan, Soạn bài, Hàng đợi, Fanpage.

**Phạm vi:** spec mục 1–8 và phần giao diện ở 6.10. Các tính năng giống LoHa ở spec mục 9 làm ở **Kế hoạch C** (`2026-12-08-C-tinh-nang-giong-loha.md`). Kế hoạch này chỉ chừa sẵn chỗ để Kế hoạch C dùng mà không phải migrate lại: cột `pages.publish_mode`, các trạng thái `draft` và `scheduled_on_fb`, và Task 0 thử thêm phần hẹn lịch trên Facebook.

## Bổ sung từ review Kế hoạch A (bắt buộc)
Review toàn nhánh của Kế hoạch A để lại các việc sau. Mỗi việc thuộc về task được ghi trong ngoặc:
- **Chặn Host và Origin** (Task 2, trước khi có token): thêm middleware trong `createApp`.
  - Từ chối request có `Host` khác `127.0.0.1:<PORT>` / `localhost:<PORT>`. Khi dev, cho phép thêm cổng web 5173, hoặc đặt proxy Vite `changeOrigin: true`.
  - Từ chối request thay đổi dữ liệu (POST/PUT/PATCH/DELETE) nếu có `Origin` mà không cùng origin.
  - Lý do: API không có đăng nhập. Không chặn thì trang web khác đang mở trong trình duyệt có thể gửi form POST tới API, hoặc dùng DNS rebinding để đọc dữ liệu và đăng bài.
  - Test: `Host` lạ ⇒ 403. POST có `Origin: https://evil.example` ⇒ 403. Cùng origin ⇒ qua.
- `drizzle(pool, { schema })` trong `db/client.ts`, và `connectionTimeoutMillis: 5000` cho Pool (Task 3).
- `createBoss(url, opts?)` nhận thêm tuỳ chọn. Process API chỉ dùng boss để gửi job nên tắt supervise/schedule. API tắt gọn cả boss lẫn pool khi nhận SIGINT/SIGTERM (Task 9).
- `http()` phía web:
  - thêm tuỳ chọn `json?: unknown` (tự `JSON.stringify` và tự đặt `content-type`);
  - response sai schema thì bọc thành `ApiError(status, 'invalid_response')`, không ném ZodError ra ngoài.
  - Có test cho cả hai (Task 13).
- Worker (Task 11):
  - `boss.start()` lỗi (ví dụ DB chưa lên) thì thử lại có backoff, không để chết hẳn;
  - `boss.stop({ graceful: true, timeout: 10_000 })` phải xong trước mốc hard-exit 15 giây.

## Global Constraints
- Múi giờ khung giờ và hiển thị: `Asia/Ho_Chi_Minh`. DB dùng `timestamptz`.
- Phiên bản Graph API ghim trong một hằng số duy nhất là `GRAPH_VERSION` (`apps/server/src/modules/facebook/graph-version.ts`). Lấy bản ổn định mới nhất lúc làm.
- Quyền cần cấp: `pages_show_list`, `pages_read_engagement`, `pages_manage_posts`, `pages_manage_engagement`.
- Token người dùng **không lưu**. Page token và App Secret lưu dạng `iv:tag:ciphertext` (AES-256-GCM, khoá `TOKEN_ENC_KEY` là 32 byte base64).
- Mặc định `spacing_min_minutes=3`, `spacing_max_minutes=8`, `missed_grace_hours=6` (spec 9.3 đổi từ 12 xuống 6). Retry lỗi tạm thời: tối đa 3 lần, sau 1, 5 rồi 15 phút. Target kẹt ở `publishing` quá **15 phút** thì thành `failed`.
- Thông báo cho target kẹt và cho lỗi mơ hồ ở bước cuối, đúng nguyên văn: `Không rõ đã đăng hay chưa, hãy kiểm tra trên trang`.
- Giới hạn media:
  - ảnh jpg/png/webp, tối đa **10 MB**, tối đa **10 ảnh**;
  - video mp4/mov, tối đa **1 GB**;
  - Reels: mp4, dọc **9:16**, **3–90 giây**. Không đọc được thông tin file thì chỉ cảnh báo, không chặn.
- Nội dung bài tối đa **63.206** ký tự sau khi đã chọn biến thể spintax.
- Media lưu ở `data/media/<yyyy-mm>/<uuid>.<ext>`, log ở `data/logs/`. Không xoá media sau khi đăng.
- Đăng bù dời giờ thì cập nhật `scheduled_at`. `missed_grace_hours` tính từ `original_scheduled_at`.
- Lỗi comment đầu bài **không** làm target `failed` và **không** đổi trạng thái trang, chỉ ghi vào `comment_warning`.
- Server bind `127.0.0.1`, không có đăng nhập.
- Các quy tắc chung của Kế hoạch A vẫn áp dụng: mỗi file một trách nhiệm, phụ thuộc truyền qua tham số, không sao chép từ `_reference/`.
- **Giao diện:**
  - Font **Be Vietnam Pro**, đóng gói cục bộ bằng `@fontsource/be-vietnam-pro` (các độ đậm 400, 500, 600, 700, 800) để dùng được khi không có mạng.
  - Có **theme tối và theme sáng**. Lựa chọn lưu ở `localStorage` với khoá `tap.theme`. Chưa lưu thì theo `prefers-color-scheme`.
  - Card bo góc **10px** (`borderRadiusLG`), ô nhập liệu **8px** (`borderRadius`). Nút bo tròn hẳn (`shape="round"`).
  - Bám theo màu và bố cục của mockup. Không sao chép giao diện LoHa.

## Review Focus
- **Spintax lệch ngoặc hoặc có ký tự escape** (`{a|b`, `a}`, `\{`): giữ nguyên thành chữ, không crash, không nuốt mất nội dung. Có test ở Task 1.
- **Khung giờ tính sai múi giờ** khi máy hoặc CI chạy UTC: khung `07:00` phải ra `00:00Z`. Khung đã qua hôm nay thì sang ngày mai, và phải lọc đúng thứ trong tuần theo giờ Việt Nam. Có test ở Task 7.
- **Upload bị ngắt giữa chừng hoặc vượt giới hạn:** file dở dang bị xoá, trả lỗi 413 hoặc 400 rõ ràng. Có test ở Task 8.
- **Trang bị tắt hoặc token hỏng khi còn target đang chờ:** target thành `failed` với lý do rõ ràng, **không gọi Graph API**. Có test ở Task 11.
- **Sửa hoặc đổi giờ đúng lúc target đang `publishing` hoặc đã `published`:** API trả 409, không ghi đè. Có test ở Task 9.

---

### Task 0: Spike kiểm tra bài đăng có hiện công khai không (cần người dùng)

**Files:**
- Create: `docs/notes/2026-12-xx-spike-hien-thi-cong-khai.md`

- [ ] **Step 1:** Dừng lại và hướng dẫn người dùng:
  1. Tạo app Meta loại Business.
  2. Thêm quyền như trong Global Constraints.
  3. Dùng Graph API Explorer lấy token, đăng thử `POST /{page-id}/feed` lên một Fanpage test, **khi app còn ở chế độ Development**.
  4. Mở bài bằng tài khoản khác hoặc trình duyệt ẩn danh.
- [ ] **Step 2:** Nếu bài không hiện công khai, chuyển app sang **Live** (Standard Access, cần URL chính sách quyền riêng tư) rồi thử lại.
- [ ] **Step 2b (cho Kế hoạch C):** Trên cùng trang test, thử hẹn lịch trên Facebook:
  - `POST /{page-id}/feed {message, published:false, scheduled_publish_time:<unix sau 15 phút>}`;
  - một ảnh với `published:false` kèm `scheduled_publish_time`;
  - Reels: `finish` với `video_state:'SCHEDULED'` kèm `scheduled_publish_time` (xem tài liệu Meta hiện hành);
  - sửa nội dung và xoá một bài đã hẹn.

  Ghi lại loại nào hẹn được, bài có tự lên đúng giờ không, và ID trả về dùng được cho comment không.
- [ ] **Step 3:** Ghi kết quả vào file ghi chú: chế độ nào cho bài hiện công khai, các bước bấm cụ thể, và kết quả Step 2b. Task 13 viết hướng dẫn trong trang Cài đặt dựa trên file này.
- [ ] **Step 4:** Commit `docs: kết quả spike hiển thị công khai`.

### Task 1: Shared gồm spintax, enum, schema

**Files:**
- Create:
  - `packages/shared/src/spintax/render-spintax.ts`
  - `packages/shared/src/posts/post.enums.ts`
  - `packages/shared/src/posts/post.schema.ts`
  - `packages/shared/src/pages/page.schema.ts`
  - `packages/shared/src/settings/settings.schema.ts`
- Modify: `packages/shared/src/index.ts`
- Test: `packages/shared/src/spintax/render-spintax.test.ts`, `packages/shared/src/posts/post.schema.test.ts`

**Interfaces:**
- Produces:
  - `renderSpintax(text: string, rng?: () => number): string`
  - `POST_KINDS = ['text','link','photos','video','reel'] as const` và `PostKind`
  - `TARGET_STATUSES = ['draft','queued','scheduled_on_fb','publishing','published','failed','missed','cancelled'] as const` và `TargetStatus`. Kế hoạch B chưa tạo ra `draft` và `scheduled_on_fb`. Hai trạng thái này có sẵn để Kế hoạch C dùng.
  - `PAGE_STATUSES = ['active','token_invalid','disabled'] as const`
  - `PUBLISH_MODES = ['tool','facebook'] as const` và `PublishMode`
  - `MAX_CONTENT_LENGTH = 63206`
  - `settingsSchema` `{ fbAppId: string; fbAppSecret?: string; spacingMinMinutes: int≥0; spacingMaxMinutes: int≥min; missedGraceHours: int≥1 }`. `fbAppSecret` chỉ có chiều ghi, GET trả `hasAppSecret: boolean`.
  - `pageDto` `{ id, name, pictureUrl, status, publishMode }`, `slotDto` `{ id?, timeOfDay: /^\d{2}:\d{2}$/, weekdays: int[0..6][] }`
  - `postDraftSchema` `{ kind, content, linkUrl?, firstComment?, mediaIds: string[], pageIds: string[] (≥1), schedule: { mode:'now' } | { mode:'at', at: iso } | { mode:'slots' } }`. Có refine:
    - `link` cần `linkUrl`;
    - `photos` cần 1–10 media;
    - `video`/`reel` cần đúng 1 media;
    - `text` cần `content` không rỗng.
  - `plannedTargetSchema` `{ pageId, scheduledAt: iso, renderedContent, renderedComment: string|null }`
  - `createPostSchema` = `postDraftSchema` cộng `targets: plannedTarget[]`
  - `targetDto` `{ id, postId, pageId, pageName, kind, scheduledAt, originalScheduledAt, status, attempts, renderedContent, renderedComment, fbPostId, permalink, errorCode, errorMessage, commentWarning, publishedAt }`
  - `updateTargetSchema` `{ scheduledAt?: iso, renderedContent?: string, renderedComment?: string|null }`

- [ ] **Step 1: Write the failing tests** (`rng` cố định, ví dụ `() => 0` chọn phương án đầu, `() => 0.99` chọn phương án cuối).
  - `renderSpintax('{Chào|Hello} {bạn|cả nhà}', () => 0) === 'Chào bạn'`
  - Lồng nhau: `renderSpintax('{a {x|y}|b}', () => 0) === 'a x'`, và với `() => 0.99` ra `'b'`
  - Escape: `renderSpintax('\\{giữ\\} \\| nguyên') === '{giữ} | nguyên'`
  - Lệch ngoặc: `renderSpintax('{a|b')` và `renderSpintax('a}')` trả nguyên chuỗi đầu vào
  - `renderSpintax('')` trả `''`
  - `postDraftSchema`:
    - `kind:'link'` thiếu `linkUrl` ⇒ fail;
    - `photos` có 11 media ⇒ fail;
    - `reel` có 1 media ⇒ ok.
- [ ] **Step 2:** Chạy `pnpm vitest run packages/shared`. Expected: FAIL.
- [ ] **Step 3:** Viết `renderSpintax`. Phân tích theo kiểu đệ quy xuống: khi gặp `{` tìm `}` cân bằng, tách theo `|` ở cấp hiện tại, bỏ qua ký tự đã escape. Không tìm được `}` cân bằng thì coi `{` là chữ thường. Viết các schema còn lại.
- [ ] **Step 4:** Chạy test. Expected: PASS.
- [ ] **Step 5:** Commit `feat(shared): spintax và schema bài đăng`.

### Task 2: Mã hoá token và biến môi trường

**Files:**
- Create: `apps/server/src/lib/crypto.ts`, `scripts/setup-env.mjs`
- Modify: `apps/server/src/config/env.ts`, `.env.example`, `package.json` gốc (script `setup`)
- Test: `apps/server/src/lib/crypto.test.ts`, bổ sung `apps/server/src/config/env.test.ts`

**Interfaces:**
- Produces:
  - `createCipher(keyBase64: string): { encrypt(plain: string): string; decrypt(enc: string): string }`
  - `Env` thêm `TOKEN_ENC_KEY: string` (bắt buộc, giải mã base64 ra đúng 32 byte) và `MEDIA_DIR: string` (mặc định `data/media`)
  - `pnpm setup`: nếu `.env` chưa có `TOKEN_ENC_KEY` thì sinh 32 byte ngẫu nhiên base64 và ghi vào. Không ghi đè khoá đã có.

- [ ] **Step 1: Write the failing tests.**
  - `decrypt(encrypt('abc')) === 'abc'`
  - Hai lần `encrypt('abc')` cho hai chuỗi khác nhau (IV ngẫu nhiên)
  - Đổi một ký tự ciphertext ⇒ `decrypt` ném lỗi
  - `createCipher` với khoá 16 byte ⇒ ném lỗi
  - `parseEnv` thiếu `TOKEN_ENC_KEY` ⇒ lỗi có chứa `TOKEN_ENC_KEY`
- [ ] **Step 2:** Chạy test. Expected: FAIL.
- [ ] **Step 3:** Viết code bằng `node:crypto`: `aes-256-gcm`, IV 12 byte, lưu dạng `iv:tag:ciphertext` (base64). Viết thêm `setup-env.mjs`.
- [ ] **Step 4:** Chạy test, sau đó chạy `pnpm setup` hai lần. Expected: test PASS, `.env` có đúng một dòng `TOKEN_ENC_KEY`.
- [ ] **Step 5:** Commit `feat(server): mã hoá token AES-256-GCM, pnpm setup`.

### Task 3: Schema DB và migration

**Files:**
- Create:
  - `apps/server/src/db/schema/settings.ts`, `pages.ts`, `page-slots.ts`, `posts.ts`, `media.ts`, `post-targets.ts`
  - `apps/server/src/db/migrations/*` (do drizzle-kit sinh)
- Modify: `apps/server/src/db/schema/index.ts`

**Interfaces:**
- Produces bảng Drizzle (tên cột snake_case trong DB, camelCase trong TS):
  - `settings(key text pk, value text not null)`
  - `pages(id text pk, name, picture_url, access_token text, status text default 'active', publish_mode text default 'tool', created_at, updated_at)`. Kế hoạch B luôn đăng theo kiểu `tool`. Kế hoạch C mới đọc `publish_mode`.
  - `page_slots(id uuid pk, page_id fk→pages on delete cascade, time_of_day text, weekdays smallint[] default {0..6})`
  - `posts(id uuid pk, kind, content text, link_url, first_comment, created_at)`
  - `media(id uuid pk, post_id uuid null fk→posts, path, mime, size bigint, kind text 'image'|'video', width int null, height int null, duration_sec real null, order int default 0, created_at)`. `post_id` để null cho đến khi tạo bài.
  - `post_targets(id uuid pk, post_id fk, page_id fk, scheduled_at timestamptz, original_scheduled_at timestamptz, rendered_content, rendered_comment, status default 'queued', attempts int default 0, publishing_started_at, fb_post_id, permalink, error_code, error_message, comment_warning, published_at, created_at, updated_at)`
    - `unique(post_id, page_id)`
    - `index(status, scheduled_at)`
    - `index(page_id, published_at)`

- [ ] **Step 1:** Viết từng file bảng và export ở `index.ts`.
- [ ] **Step 2:** Chạy `pnpm --filter server db:generate`, rồi `pnpm --filter server db:migrate`. Expected: migration được tạo và áp vào DB không lỗi.
- [ ] **Step 3:** Chạy `docker compose exec db psql -U postgres tool_auto_post -c '\dt'`. Expected: thấy đủ 6 bảng.
- [ ] **Step 4:** Commit `feat(db): bảng pages, slots, posts, media, targets, settings`.

### Task 4: Graph client và phân loại lỗi

**Files:**
- Create:
  - `apps/server/src/modules/facebook/graph-version.ts`
  - `apps/server/src/modules/facebook/graph-error.ts`
  - `apps/server/src/modules/facebook/graph-client.ts`
- Test: `apps/server/src/modules/facebook/graph-error.test.ts`, `apps/server/src/modules/facebook/graph-client.test.ts`

**Interfaces:**
- Produces:
  - `GraphErrorKind = 'network' | 'server' | 'rate_limit' | 'transient' | 'token' | 'permission' | 'other'`
  - `class GraphError extends Error { kind; code?: number; subcode?: number; status?: number; fbMessage?: string }`
  - `classifyGraphError(input: { status?: number; body?: unknown; networkError?: unknown }): GraphError`. Quy tắc:
    - có `networkError` ⇒ `network`
    - status ≥ 500 và body không có `error.code` ⇒ `server`
    - code 4, 17, 32, 341, 613 ⇒ `rate_limit`
    - code 1, 2 ⇒ `transient`
    - code 190, 102 ⇒ `token`
    - code 10, 200 đến 299 ⇒ `permission`
    - còn lại ⇒ `other`
  - `type GraphClient = { get<T>(path, params, token): Promise<T>; post<T>(path, body: Record<string,string>|FormData, token, opts?: { host?: 'graph'|'graph-video' }): Promise<T>; postRaw<T>(url: string, body: BodyInit, headers: Record<string,string>): Promise<T> }`
  - `createGraphClient(deps: { fetch?: typeof fetch; timeoutMs?: number }): GraphClient`. Timeout mặc định 120 giây (`AbortSignal.timeout`). Host `https://graph.facebook.com/${GRAPH_VERSION}` và `https://graph-video.facebook.com/${GRAPH_VERSION}`.

- [ ] **Step 1: Write the failing tests.**
  - `classifyGraphError`, mỗi dòng của bảng quy tắc một case: `{status:400, body:{error:{code:190}}}` ⇒ `token`; `{status:400, body:{error:{code:200}}}` ⇒ `permission`; `{status:502}` ⇒ `server`; `{networkError:new TypeError()}` ⇒ `network`; `{status:400, body:{error:{code:613}}}` ⇒ `rate_limit`.
  - `graph-client` với `fetch` giả:
    - `get('/me/accounts', {fields:'id'}, 'T')` gọi đúng URL có `access_token=T` và `fields=id`;
    - trả 400 kèm lỗi ⇒ ném `GraphError`;
    - fetch bị abort do timeout ⇒ ném `GraphError` kind `network`.
- [ ] **Step 2:** Chạy test. Expected: FAIL.
- [ ] **Step 3:** Viết code. Khi `post` với `Record`, gửi `application/x-www-form-urlencoded`. Token đặt trong tham số `access_token`.
- [ ] **Step 4:** Chạy test. Expected: PASS.
- [ ] **Step 5:** Commit `feat(facebook): graph client và phân loại lỗi`.

### Task 5: Module settings

**Files:**
- Create:
  - `apps/server/src/modules/settings/settings.repository.ts`
  - `apps/server/src/modules/settings/settings.service.ts`
  - `apps/server/src/modules/settings/settings.routes.ts`
- Modify: `apps/server/src/app.ts` (thêm `deps.settings`), `apps/server/src/index.ts` (nối dây)
- Test: `apps/server/src/modules/settings/settings.service.test.ts`

**Interfaces:**
- Consumes: `createCipher`, `settingsSchema`.
- Produces:
  - `createSettingsService(deps: { repo: { getAll(): Promise<Record<string,string>>; setMany(kv: Record<string,string>): Promise<void> }; cipher }): { get(): Promise<SettingsView>; update(input): Promise<SettingsView>; getAppCredentials(): Promise<{ appId: string; appSecret: string } | null>; getSchedulingParams(): Promise<{ spacingMinMinutes; spacingMaxMinutes; missedGraceHours }> }`
  - `SettingsView` = settings không có secret, cộng thêm `hasAppSecret`.
  - Routes `GET /api/settings`, `PUT /api/settings`.

- [ ] **Step 1: Write the failing tests** (repo giả bằng `Map`).
  - DB trống ⇒ `get()` trả mặc định `3/8/6` và `hasAppSecret:false`.
  - `update({ fbAppSecret:'s' })` ⇒ repo lưu giá trị **khác** `'s'`, `getAppCredentials().appSecret === 's'`.
  - `update` với `spacingMax < spacingMin` ⇒ ném `HttpError` 400.
  - `update` không gửi `fbAppSecret` ⇒ giữ nguyên secret cũ.
- [ ] **Step 2:** Chạy test. Expected: FAIL.
- [ ] **Step 3:** Viết repository (Drizzle upsert), service, routes. Nối dây trong `index.ts`.
- [ ] **Step 4:** Chạy test. Expected: PASS.
- [ ] **Step 5:** Commit `feat(settings): app meta và tham số lịch`.

### Task 6: Module pages (nhập token, chọn trang, kiểm tra, khung giờ)

**Files:**
- Create:
  - `apps/server/src/modules/pages/pages.repository.ts`
  - `apps/server/src/modules/pages/pages.service.ts`
  - `apps/server/src/modules/pages/pages.routes.ts`
  - `apps/server/src/modules/pages/page-slots.repository.ts`
- Modify: `apps/server/src/app.ts`, `apps/server/src/index.ts`
- Test: `apps/server/src/modules/pages/pages.service.test.ts`

**Interfaces:**
- Consumes: `GraphClient`, `createCipher`, `settingsService.getAppCredentials`.
- Produces:
  - `createPagesService(deps: { repo; slotsRepo; graph: GraphClient; cipher; settings })`, gồm các hàm:
    - `listCandidates(userToken): Promise<{id,name,pictureUrl}[]>`
    - `importPages(userToken, pageIds: string[]): Promise<PageDto[]>`
    - `list(): Promise<PageDto[]>`
    - `setStatus(id, 'active'|'disabled')`
    - `check(id): Promise<PageDto>`
    - `getSlots(id): Promise<SlotDto[]>`
    - `replaceSlots(id, slots: SlotDto[])`
    - `getPageToken(id): Promise<string>` (giải mã)
    - `markTokenInvalid(id)`
  - Routes:
    - `POST /api/pages/candidates {userToken}`
    - `POST /api/pages/import {userToken, pageIds}`
    - `GET /api/pages`
    - `PATCH /api/pages/:id {status}`
    - `POST /api/pages/:id/check`
    - `GET|PUT /api/pages/:id/slots`
  - Luồng nhập:
    1. `GET /oauth/access_token?grant_type=fb_exchange_token&client_id&client_secret&fb_exchange_token` để lấy token dài hạn.
    2. `GET /me/accounts?fields=id,name,picture{url},access_token,tasks`, có xử lý phân trang `paging.next`.
  - `check`: `GET /debug_token?input_token=<page token>&access_token=<appId>|<appSecret>`. `is_valid:false` ⇒ `token_invalid`.

- [ ] **Step 1: Write the failing tests** (`graph` và `repo` giả).
  - Chưa cấu hình app ⇒ `listCandidates` ném `HttpError` 400 có code `app_not_configured`.
  - `importPages(token, ['p1'])` khi `/me/accounts` trả p1 và p2 ⇒ chỉ lưu p1. Token lưu đã mã hoá (khác token gốc). Không lưu token người dùng ở đâu cả.
  - `/me/accounts` có 2 trang kết quả ⇒ gộp đủ.
  - Nhập lại trang đã có ⇒ cập nhật token và tên, `status` về `active`.
  - `check` với `is_valid:false` ⇒ trả `status:'token_invalid'`.
  - `replaceSlots` với `timeOfDay:'25:00'` ⇒ 400.
- [ ] **Step 2:** Chạy test. Expected: FAIL.
- [ ] **Step 3:** Viết code.
- [ ] **Step 4:** Chạy test. Expected: PASS.
- [ ] **Step 5:** Commit `feat(pages): nhập token, chọn trang, kiểm tra, khung giờ`.

### Task 7: Tính lịch (hàm thuần)

**Files:**
- Create: `apps/server/src/modules/scheduling/plan-schedule.ts`
- Test: `apps/server/src/modules/scheduling/plan-schedule.test.ts`

**Interfaces:**
- Produces:
  - `planSchedule(input: { mode: 'now'|'at'|'slots'; pageIds: string[]; at?: Date; now: Date; spacing: { minMinutes: number; maxMinutes: number }; slotsByPage: Record<string, { timeOfDay: string; weekdays: number[] }[]>; busyByPage: Record<string, Date[]>; rng: () => number; timeZone?: string }): { pageId: string; scheduledAt: Date }[]`
  - Ném `ScheduleError { code: 'no_slots'; pageId }` khi trang không có khung giờ, hoặc không còn khung trống trong **14 ngày** tới.
  - `now` và `at`: trang thứ i lúc `start + Σ gap_k`, với `gap = min + rng*(max-min)` phút, làm tròn đến phút.
  - `slots`: mỗi trang lấy khung sớm nhất **sau `now`**, đúng thứ trong tuần theo múi giờ, và chưa nằm trong `busyByPage` (so khớp theo phút).

- [ ] **Step 1: Write the failing tests** (test phải chạy đúng kể cả khi `TZ=UTC`).
  - `now` với 3 trang, `rng=()=>0`, spacing 3–8 ⇒ các mốc `now`, `+3'`, `+6'`.
  - `slots`, trang có khung `07:00`, `now = 2026-12-08T01:00:00Z` (8:00 giờ VN) ⇒ `2026-12-09T00:00:00Z`.
  - Khung `07:00` chỉ chạy thứ Hai (`weekdays:[1]`), `now` là thứ Ba ⇒ ra thứ Hai tuần sau lúc `00:00Z`.
  - Khung bận (đã có trong `busyByPage`) ⇒ nhảy sang khung kế tiếp.
  - Trang không có khung giờ ⇒ ném `ScheduleError` có đúng `pageId`.
  - `at` ở quá khứ ⇒ ném lỗi `at_in_past`.
- [ ] **Step 2:** Chạy test. Expected: FAIL.
- [ ] **Step 3:** Viết code dùng `TZDate` của `@date-fns/tz` với `timeZone` mặc định `Asia/Ho_Chi_Minh`.
- [ ] **Step 4:** Chạy test. Expected: PASS.
- [ ] **Step 5:** Commit `feat(scheduling): tính lịch đăng theo chế độ và khung giờ`.

### Task 8: Module media (upload stream, kiểm tra, đọc header MP4)

**Files:**
- Create:
  - `apps/server/src/modules/media/mp4-info.ts`
  - `apps/server/src/modules/media/media-rules.ts`
  - `apps/server/src/modules/media/media.repository.ts`
  - `apps/server/src/modules/media/media.service.ts`
  - `apps/server/src/modules/media/media.routes.ts`
- Modify: `apps/server/src/app.ts`, `apps/server/src/index.ts`
- Test: `apps/server/src/modules/media/mp4-info.test.ts`, `apps/server/src/modules/media/media-rules.test.ts`, `apps/server/src/modules/media/media.routes.test.ts`

**Interfaces:**
- Produces:
  - `readMp4Info(path: string): Promise<{ durationSec: number; width: number; height: number } | null>`. Đọc box `moov/mvhd` (timescale, duration) và `trak/tkhd` của track video đầu tiên (width, height dạng fixed 16.16). Header hỏng thì trả `null`.
  - `checkMedia(input: { mime: string; size: number; info: Mp4Info|null }, purpose: 'image'|'video'|'reel'): { ok: boolean; error?: string; warnings: string[] }`
  - `POST /api/media?purpose=image|video|reel` (multipart, một file) ⇒ `{ id, kind, width, height, durationSec, warnings }`. `GET /api/media/:id/file` trả file.
  - Upload dạng stream bằng `busboy` trên `c.env.incoming` (`@hono/node-server`), với `limits.fileSize` theo `purpose`. Vượt giới hạn hoặc bị ngắt thì xoá file dở dang.

- [ ] **Step 1: Write the failing tests.**
  - `readMp4Info`: dựng buffer MP4 tối thiểu trong test (gồm `ftyp`, `moov>mvhd` timescale 1000 duration 15000, `trak>tkhd` 1080×1920) ⇒ `{ durationSec:15, width:1080, height:1920 }`. File rác ⇒ `null`.
  - `checkMedia`:
    - reel 120 giây ⇒ `ok:false`;
    - reel 1920×1080 (ngang) ⇒ `ok:false`;
    - reel `info:null` ⇒ `ok:true` và có 1 cảnh báo;
    - ảnh 11 MB ⇒ `ok:false`;
    - ảnh `image/gif` ⇒ `ok:false`.
  - Route:
    - upload ảnh 12 MB ⇒ 413, và thư mục `MEDIA_DIR` tạm của test không còn file nào;
    - upload ảnh hợp lệ ⇒ 200, file tồn tại tại `data/media/<yyyy-mm>/<uuid>.png`.
- [ ] **Step 2:** Chạy test. Expected: FAIL.
- [ ] **Step 3:** Viết code. Ảnh không cần đọc kích thước. Sau khi kiểm tra không đạt thì xoá file và trả 400 kèm `error`.
- [ ] **Step 4:** Chạy test. Expected: PASS.
- [ ] **Step 5:** Commit `feat(media): upload stream, kiểm tra ảnh/video/reels`.

### Task 9: Module posts và targets (xem trước, tạo, hàng đợi, thao tác)

**Files:**
- Create:
  - `apps/server/src/jobs/queues.ts`
  - `apps/server/src/modules/posts/posts.repository.ts`
  - `apps/server/src/modules/posts/targets.repository.ts`
  - `apps/server/src/modules/posts/posts.service.ts`
  - `apps/server/src/modules/posts/targets.service.ts`
  - `apps/server/src/modules/posts/posts.routes.ts`
  - `apps/server/src/modules/posts/targets.routes.ts`
- Modify: `apps/server/src/jobs/boss.ts`, `apps/server/src/app.ts`, `apps/server/src/index.ts` (API cũng `start()` boss để gửi job, không đăng ký handler)
- Test: `apps/server/src/modules/posts/posts.service.test.ts`, `apps/server/src/modules/posts/targets.service.test.ts`

**Interfaces:**
- Consumes: `planSchedule`, `renderSpintax`, `pagesService`, `settingsService.getSchedulingParams`, các schema ở Task 1.
- Produces:
  - `PUBLISH_TARGET = 'publish-target'`
  - `ensureQueues(boss)`
  - `enqueueTarget(boss, targetId: string, at: Date): Promise<void>`, gọi `send(PUBLISH_TARGET, { targetId }, { startAfter: at, retryLimit: 0 })`
  - `createPostsService(deps: { posts; targets; pages; settings; enqueue: (id, at) => Promise<void>; now; rng })`, gồm:
    - `preview(draft): Promise<PlannedTarget[]>`: tính lịch và chọn biến thể spintax cho từng trang. Trang có trạng thái khác `active` ⇒ 400.
    - `create(input: CreatePost): Promise<{ postId; targetIds }>`: trong một transaction, insert `posts`, gắn `media.post_id`, insert `targets` (`original_scheduled_at = scheduled_at`), rồi enqueue từng target.
  - `createTargetsService(deps: { targets; posts; enqueue; now; rng })`, gồm:
    - `list(filter: { pageId?; status? })`
    - `cancel(id)`: chỉ cho `queued`, `failed`, `missed`
    - `retry(id, at?: Date)`: chỉ cho `failed`, `missed`. Đặt `status='queued'`, `attempts=0`, `scheduled_at` và `original_scheduled_at` bằng `at ?? now`, xoá lỗi cũ, enqueue.
    - `update(id, patch)`: chỉ cho `queued`, `failed`, `missed`. Đổi giờ thì enqueue lại và cập nhật cả `original_scheduled_at`. Kiểm tra độ dài nội dung không vượt `MAX_CONTENT_LENGTH`.
    - `freshVariant(id): { renderedContent; renderedComment }`: chọn lại biến thể từ bài gốc, **không lưu**.
    - `dashboard(): { upcoming24h; recentPublished[10]; failedCount; invalidPages[] }`
  - Mọi thao tác ghi dùng `UPDATE ... WHERE id=$1 AND status IN (...)`. Không có dòng nào bị ảnh hưởng ⇒ `HttpError(409,'conflict')`.
  - Routes:
    - `POST /api/posts/preview`, `POST /api/posts`
    - `GET /api/targets?pageId&status`
    - `POST /api/targets/:id/cancel`, `POST /api/targets/:id/retry {at?}`
    - `PATCH /api/targets/:id`, `GET /api/targets/:id/variant`
    - `GET /api/dashboard`

- [ ] **Step 1: Write the failing tests** (repo giả, `enqueue` là spy).
  - `preview` với 2 trang, nội dung `'{A|B}'`, `rng` cố định ⇒ 2 target, nội dung đã chọn biến thể, giờ cách nhau đúng.
  - `preview` có trang `token_invalid` ⇒ 400.
  - `preview` mode `slots` với trang không có khung giờ ⇒ 400, message chứa tên trang.
  - `create` ⇒ `enqueue` được gọi một lần cho mỗi target, với đúng `scheduledAt`.
  - Nội dung sau khi chọn biến thể dài hơn 63.206 ký tự ⇒ 400.
  - `update` target đang `publishing` ⇒ 409. Target `published` ⇒ 409.
  - `update({ scheduledAt })` target `queued` ⇒ `enqueue` được gọi lại, `original_scheduled_at` bằng giờ mới.
  - `retry` target `failed` ⇒ `status 'queued'`, `attempts 0`, `errorMessage null`.
  - `cancel` target `published` ⇒ 409.
- [ ] **Step 2:** Chạy test. Expected: FAIL.
- [ ] **Step 3:** Viết code.
- [ ] **Step 4:** Chạy test. Expected: PASS.
- [ ] **Step 5:** Commit `feat(posts): xem trước lịch, tạo bài, hàng đợi, sửa/huỷ/thử lại`.

### Task 10: Publisher theo loại bài

**Files:**
- Create:
  - `apps/server/src/modules/facebook/publishers/publish-error.ts`
  - `apps/server/src/modules/facebook/publishers/publish-feed.ts` (text, link)
  - `apps/server/src/modules/facebook/publishers/publish-photos.ts` (1 hoặc nhiều ảnh)
  - `apps/server/src/modules/facebook/publishers/publish-video.ts`
  - `apps/server/src/modules/facebook/publishers/publish-reel.ts`
  - `apps/server/src/modules/facebook/publishers/post-comment.ts`
  - `apps/server/src/modules/facebook/publishers/index.ts`
- Test: một file `*.test.ts` cho mỗi publisher

**Interfaces:**
- Consumes: `GraphClient`, `GraphError`.
- Produces:
  - `PublishInput = { pageId; pageToken; kind: PostKind; content: string; linkUrl?: string; media: { path: string; mime: string }[] }`
  - `PublishResult = { fbPostId: string; permalink: string | null; commentObjectId: string }`
  - `class PublishError extends Error { phase: 'prepare' | 'final'; cause: GraphError }`. Mỗi publisher gói mọi `GraphError` lại kèm `phase` tương ứng.
  - `publish(graph: GraphClient, input: PublishInput): Promise<PublishResult>`, rẽ nhánh theo `kind`.
  - `postComment(graph, objectId, pageToken, message): Promise<void>`
  - Từng loại bài:
    - **feed:** một lời gọi `final` là `POST /{page}/feed {message, link?}`.
    - **1 ảnh:** một lời gọi `final` là `POST /{page}/photos` (FormData `source` = `await fs.openAsBlob(path)`, `message`). Lấy `post_id` làm `fbPostId`.
    - **nhiều ảnh:** mỗi ảnh một lời gọi `prepare` là `POST /{page}/photos {published:false}`, sau đó một lời gọi `final` là `POST /{page}/feed {message, attached_media[i]}`.
    - **video:** một lời gọi `final` là `POST graph-video /{page}/videos` (FormData `source`, `description`).
    - **reel:**
      - `prepare`: `POST /{page}/video_reels {upload_phase:'start'}`, rồi `postRaw` lên `upload_url` với headers `Authorization: OAuth <token>`, `offset: 0`, `file_size`.
      - `final`: `POST /{page}/video_reels {upload_phase:'finish', video_id, video_state:'PUBLISHED', description}`.
      - Sau `final`: thăm dò `GET /{video_id}?fields=status` mỗi 5 giây, tối đa 10 phút. Lỗi trong lúc thăm dò **không** làm target thất bại, vì bài đã được gửi lên.
  - `permalink`: `GET /{fbPostId}?fields=permalink_url`, lỗi thì để `null`. Với video và reel thì dùng `https://www.facebook.com/{video_id}`.
  - Người làm phải **đối chiếu tài liệu Meta hiện hành** cho từng endpoint trước khi viết.

- [ ] **Step 1: Write the failing tests** (`GraphClient` giả, ghi lại các lời gọi).
  - feed với link ⇒ đúng một lời gọi `post('/{page}/feed', {message, link})`.
  - 3 ảnh ⇒ 3 lời gọi `published:'false'`, rồi 1 lời gọi feed có `attached_media[0..2]`.
  - Lỗi ở ảnh thứ 2 ⇒ `PublishError` với `phase:'prepare'`.
  - Lỗi ở feed cuối ⇒ `phase:'final'`.
  - reel: thứ tự lời gọi là start, rồi rupload, rồi finish. Lỗi ở rupload ⇒ `prepare`. Lỗi ở finish ⇒ `final`.
  - `postComment` gọi `POST /{objectId}/comments {message}`.
- [ ] **Step 2:** Chạy test. Expected: FAIL.
- [ ] **Step 3:** Viết các publisher.
- [ ] **Step 4:** Chạy test. Expected: PASS.
- [ ] **Step 5:** Commit `feat(facebook): publisher feed, ảnh, video, reels, comment`.

### Task 11: Handler `publish-target`, khôi phục target kẹt, nối worker

**Files:**
- Create: `apps/server/src/jobs/publish-target.ts`, `apps/server/src/jobs/recover-stuck.ts`
- Modify: `apps/server/src/worker.ts`
- Test: `apps/server/src/jobs/publish-target.test.ts`, `apps/server/src/jobs/recover-stuck.test.ts`

**Interfaces:**
- Consumes: `publish`, `postComment`, `PublishError`, `pagesService.getPageToken/markTokenInvalid`, `settingsService.getSchedulingParams`, `enqueueTarget`, targets repository.
- Produces:
  - `createPublishTargetHandler(deps: { targets; posts; pages; settings; graph; publish; postComment; enqueue; now; rng; log }): (targetId: string) => Promise<void>`
  - `recoverStuckTargets(deps: { targets; now }): Promise<number>`
  - Thứ tự xử lý trong handler, đúng như sau:
    1. Đọc target. Nếu `status !== 'queued'` hoặc `scheduled_at > now + 30s` thì return. Job cũ sau khi đổi giờ sẽ rơi vào nhánh này.
    2. Nếu `now - original_scheduled_at > missedGraceHours` ⇒ `missed`, return.
    3. Trang có `status !== 'active'` ⇒ `failed` với message `Trang đang tắt` hoặc `Token trang hỏng, hãy nhập lại`. **Không gọi graph.**
    4. **Giãn cách:** lần đăng cuối của trang (`max(published_at)`) cộng `spacingMin` mà vẫn lớn hơn `now` ⇒ đặt `scheduled_at = lần cuối + gap ngẫu nhiên`, enqueue, return. Không đổi `original_scheduled_at`.
    5. Chuyển `queued` sang `publishing` (đặt `publishing_started_at = now`) bằng `UPDATE ... WHERE status='queued'`. Không có dòng nào bị ảnh hưởng ⇒ return.
    6. Gọi `publish`. Thành công ⇒ `published` với `fb_post_id`, `permalink`, `published_at`. Sau đó, nếu có `rendered_comment`, gọi `postComment`. Lỗi comment thì ghi `comment_warning`.
    7. Lỗi thì xử lý như sau, với `attempts += 1`:
       - `phase:'final'` và kind là `network`, `server` hoặc `transient` ⇒ `failed` với message `Không rõ đã đăng hay chưa, hãy kiểm tra trên trang`.
       - kind `token` ⇒ gọi `pages.check(pageId)`. Kết quả hỏng ⇒ trang `token_invalid`. Target `failed`.
       - kind `permission` ⇒ `failed`, message `Thiếu quyền: <fbMessage>`, trang giữ nguyên trạng thái.
       - `rate_limit` (ở cả hai phase), hoặc `prepare` cùng `network`/`server`/`transient`, và `attempts < 3` ⇒ quay về `queued`, `scheduled_at = now + [1,5,15][attempts-1]` phút, enqueue.
       - Hết lượt thử hoặc kind `other` ⇒ `failed`, lưu `error_code` và `error_message`.
  - `recoverStuckTargets`: các target `publishing` có `publishing_started_at < now - 15'` ⇒ `failed` với message `Không rõ đã đăng hay chưa, hãy kiểm tra trên trang`.
  - `worker.ts`:
    1. `ensureQueues`.
    2. `recoverStuckTargets`.
    3. `boss.work(PUBLISH_TARGET, { batchSize: 1 }, ...)`, tuần tự từng job một. Worker chỉ chạy một tiến trình.

- [ ] **Step 1: Write the failing tests** (deps giả). Mỗi nhánh một test:
  - thành công kèm comment;
  - comment lỗi ⇒ vẫn `published`, có `comment_warning`, trang không đổi;
  - job chạy trùng khi target đã `published` ⇒ không gọi `publish`;
  - job cũ khi `scheduled_at` đã dời ra sau ⇒ không gọi `publish`;
  - trễ 7 giờ ⇒ `missed`;
  - trang `disabled` ⇒ `failed` và **không có lời gọi graph nào**;
  - vừa đăng trang này 1 phút trước ⇒ dời giờ và enqueue, `original_scheduled_at` giữ nguyên;
  - `final` + `network` ⇒ `failed` đúng message, không enqueue;
  - `prepare` + `server` ⇒ `queued` sau 1 phút. Lần thứ 3 ⇒ `failed`;
  - `rate_limit` ở `final` ⇒ retry;
  - `token` + check báo hỏng ⇒ trang `token_invalid`;
  - `permission` ⇒ trang giữ nguyên.

  Thêm `recoverStuckTargets`: target `publishing` từ 20 phút trước ⇒ `failed`. Target từ 5 phút trước thì giữ nguyên.
- [ ] **Step 2:** Chạy test. Expected: FAIL.
- [ ] **Step 3:** Viết code và nối dây trong `worker.ts`.
- [ ] **Step 4:** Chạy test. Expected: PASS.
- [ ] **Step 5:** Commit `feat(worker): đăng target, retry, giãn cách, đăng bù, khôi phục kẹt`.

### Task 12: Theme tối/sáng, font và khung giao diện

**Files:**
- Create:
  - `apps/web/src/app/theme.ts`
  - `apps/web/src/app/theme-mode.ts`
  - `apps/web/src/shared/ui/molecules/ThemeSwitch.tsx`
- Modify:
  - `apps/web/src/main.tsx` (import font, bọc `ConfigProvider`)
  - `apps/web/src/shared/ui/organisms/AppShell.tsx`
  - `apps/web/package.json` (thêm `@fontsource/be-vietnam-pro`)
- Test: `apps/web/src/app/theme.test.ts`, `apps/web/src/app/theme-mode.test.ts`, cập nhật test của `AppShell`

**Interfaces:**
- Produces:
  - `PALETTE: Record<'dark'|'light', Palette>`. Giá trị lấy đúng từ mockup:
    - **dark:**
      - nền: `bg #131218`, `nav #17161D`, `navBorder #2A2932`, `panel #1B1A21`, `active #25232D`, `chip #2A2833`
      - chữ: `text #ECE6DC`, `muted #A39DAF`, `dim #8A8496`
      - đường kẻ và ô nhập: `rowLine #26252D`, `lineStrong #3A3843`, `inputBg #15141A`, `inputBorder #33313C`
      - nhấn: `accent #F2A86F`, `onAccent #24160A`, `accentText #F2A86F`
      - trạng thái: `mint #86CFB4`, `amber #E6C36B`, `lilac #B4A3F2`, `rose #EE8F8F`, `sky #8EC1F0`
    - **light:**
      - nền: `bg #F3F0E9`, `nav #ECE8DF`, `navBorder #DDD8CD`, `panel #FBF9F5`, `active #E2DDD2`, `chip #E9E4DA`
      - chữ: `text #1F1D25`, `muted #5C5766`, `dim #6B6674`
      - đường kẻ và ô nhập: `rowLine #ECE7DE`, `lineStrong #CFC9BD`, `inputBg #F6F3ED`, `inputBorder #D6D0C4`
      - nhấn: `accent #F2A86F`, `onAccent #24160A`, `accentText #A6501A`
      - trạng thái: `mint #2E7A5E`, `amber #855F0C`, `lilac #5F4BB8`, `rose #B03A3A`, `sky #2D6698`
  - `buildTheme(mode): ThemeConfig` (antd):
    - `algorithm`: `darkAlgorithm` cho theme tối, `defaultAlgorithm` cho theme sáng;
    - `token`: `fontFamily: "'Be Vietnam Pro', system-ui, sans-serif"`, `colorPrimary: accent`, `colorBgLayout: bg`, `colorBgContainer: panel`, `colorText: text`, `colorTextSecondary: muted`, `colorBorder: inputBorder`, `borderRadius: 8`, `borderRadiusLG: 10`;
    - `components.Button.borderRadius: 999`;
    - `components.Layout.siderBg: nav`.
  - `STATUS_COLOR: Record<TargetStatus, keyof Palette>`: `queued`→amber, `scheduled_on_fb`→lilac, `published`→mint, `failed`→rose, `missed`→sky, còn lại→muted. Badge trạng thái dùng màu này làm chữ, nền là chính màu đó với độ trong suốt 14%.
  - `useThemeMode(): { mode; setMode(m) }` và hàm thuần `initialMode(stored: string|null, prefersDark: boolean): 'dark'|'light'`.
  - `AppShell`:
    - menu đánh số `01 Tổng quan`, `02 Soạn bài`, `03 Hàng đợi`, `04 Fanpage`, `05 Cài đặt`;
    - logo chữ `nhịp.`, dấu chấm tô màu `accent`;
    - cuối menu có `ThemeSwitch` (hai nút Tối và Sáng) và ô trạng thái worker lấy từ health.

- [ ] **Step 1: Write the failing tests.**
  - `initialMode(null, true) === 'dark'`, `initialMode(null, false) === 'light'`, `initialMode('light', true) === 'light'`. Giá trị rác ⇒ theo `prefersDark`.
  - `buildTheme('light').token.borderRadiusLG === 10`, `fontFamily` chứa `Be Vietnam Pro`, `colorBgLayout === '#F3F0E9'`.
  - `setMode('light')` ghi `localStorage['tap.theme'] = 'light'`.
  - `menuItems` có đúng 5 mục theo thứ tự trên. Bấm "Sáng" trong `ThemeSwitch` ⇒ `setMode('light')` được gọi.
- [ ] **Step 2:** Chạy test. Expected: FAIL.
- [ ] **Step 3:** Viết code. Đặt `color-scheme` trên `<html>` theo mode, để thanh cuộn và ô nhập của trình duyệt đổi màu theo.
- [ ] **Step 4:** Chạy test, rồi `pnpm dev`. Chuyển qua lại hai theme. Expected: test PASS, trang Tổng quan đổi màu, font Be Vietnam Pro hiện đúng dấu tiếng Việt.
- [ ] **Step 5:** Commit `feat(web): theme tối/sáng, font Be Vietnam Pro, app shell mới`.

### Task 13: Web cho Cài đặt và Fanpage

**Files:**
- Create:
  - `apps/web/src/features/settings/settings.api.ts`, `use-settings.ts`, `ui/SettingsForm.tsx`, `ui/MetaAppGuide.tsx`
  - `apps/web/src/features/pages/pages.api.ts`, `use-pages.ts`, `ui/ImportPagesModal.tsx`, `ui/PagesTable.tsx`, `ui/SlotsEditor.tsx`
  - `apps/web/src/routes/cai-dat.tsx`, `apps/web/src/routes/fanpage.tsx`
- Test: `apps/web/src/features/pages/ui/SlotsEditor.test.tsx`
- Giao diện: màn Fanpage theo mockup 04 (danh sách trang dạng thẻ, khung chỉnh bên phải). Kế hoạch B chỉ có phần khung giờ cố định. Phần "Ai giữ lịch" và quy tắc khoảng nghỉ thuộc Kế hoạch C.

**Interfaces:**
- Consumes: các route ở Task 5 và Task 6, schema ở Task 1.
- Produces:
  - `MetaAppGuide` viết theo kết quả spike ở Task 0.
  - `ImportPagesModal`: hai bước, dán token rồi tích chọn trang từ `candidates`, sau đó gọi `import`.
  - `PagesTable`: hiện avatar, tên, `StatusBadge` (`active`/`token_invalid`/`disabled`), các nút Kiểm tra, Bật/Tắt, Khung giờ.
  - `SlotsEditor`: danh sách giờ (`TimePicker` định dạng `HH:mm`) kèm chọn thứ trong tuần.

- [ ] **Step 1: Write the failing test.** `SlotsEditor`: thêm khung `08:00` thứ 2–6 rồi bấm Lưu ⇒ `onSave` nhận `[{ timeOfDay:'08:00', weekdays:[1,2,3,4,5] }]`. Bỏ chọn hết các thứ ⇒ nút Lưu bị disable.
- [ ] **Step 2:** Chạy test. Expected: FAIL.
- [ ] **Step 3:** Viết các màn hình.
- [ ] **Step 4:** Chạy test, rồi `pnpm dev`, nhập thử một token thật. Expected: test PASS, danh sách trang hiện đúng.
- [ ] **Step 5:** Commit `feat(web): cài đặt app meta, quản lý fanpage và khung giờ`.

### Task 14: Web cho Soạn bài

**Files:**
- Create:
  - `apps/web/src/features/composer/composer.api.ts`
  - `apps/web/src/features/composer/ui/ComposerForm.tsx`
  - `apps/web/src/features/composer/ui/MediaPicker.tsx`
  - `apps/web/src/features/composer/ui/SpintaxPreview.tsx`
  - `apps/web/src/features/composer/ui/SchedulePreviewTable.tsx`
  - `apps/web/src/routes/soan-bai.tsx`
- Test: `apps/web/src/features/composer/ui/ComposerForm.test.tsx`
- Giao diện: theo mockup 02 (form bên trái; xem trước biến thể và lịch dự kiến bên phải).

**Interfaces:**
- Consumes: `postDraftSchema`, `renderSpintax`, `POST /api/media`, `POST /api/posts/preview`, `POST /api/posts`.
- Produces: luồng gồm chọn loại bài, nhập nội dung (bấm "Xem biến thể" để chọn lại ngẫu nhiên), chọn media (upload ngay, hiện cảnh báo nếu có), comment đầu bài, chọn trang (chỉ trang `active`), chọn chế độ lịch, bấm **Xem trước lịch** (bảng gồm trang, giờ, nội dung đã chọn biến thể), rồi **Xác nhận** (gửi `createPostSchema` kèm `targets` lấy từ bảng xem trước). Xong thì chuyển sang Hàng đợi.

- [ ] **Step 1: Write the failing tests.**
  - Chọn `link` nhưng để trống URL ⇒ nút "Xem trước lịch" bị disable và hiện lỗi.
  - Sau khi xem trước, bấm Xác nhận ⇒ hàm gửi được gọi với `targets` đúng bằng dữ liệu xem trước.
- [ ] **Step 2:** Chạy test. Expected: FAIL.
- [ ] **Step 3:** Viết các màn hình.
- [ ] **Step 4:** Chạy test. Expected: PASS.
- [ ] **Step 5:** Commit `feat(web): soạn bài, media, xem trước lịch`.

### Task 15: Web cho Hàng đợi và Tổng quan

**Files:**
- Create:
  - `apps/web/src/features/queue/queue.api.ts`
  - `apps/web/src/features/queue/target-actions.ts`
  - `apps/web/src/features/queue/ui/QueueTable.tsx`
  - `apps/web/src/features/queue/ui/EditTargetModal.tsx`
  - `apps/web/src/features/queue/ui/RescheduleModal.tsx`
  - `apps/web/src/features/dashboard/dashboard.api.ts`
  - `apps/web/src/features/dashboard/ui/DashboardCards.tsx`
  - `apps/web/src/routes/hang-doi.tsx`
- Modify: `apps/web/src/routes/index.tsx` (thêm `DashboardCards`, giữ `HealthStatusCard`)
- Test: `apps/web/src/features/queue/target-actions.test.ts`

**Interfaces:**
- Produces: `allowedActions(status: TargetStatus): ('edit'|'reschedule'|'cancel'|'retry'|'open')[]`
  - `queued` ⇒ edit, reschedule, cancel
  - `failed` và `missed` ⇒ edit, retry, cancel
  - `published` ⇒ open
  - `draft` ⇒ edit, reschedule, cancel (Kế hoạch C mới tạo ra trạng thái này)
  - `scheduled_on_fb` ⇒ edit, cancel, open (Kế hoạch C)
  - `publishing` và `cancelled` ⇒ không có thao tác nào
- Giao diện: Hàng đợi theo mockup 03 (nút lọc trạng thái có số đếm, thao tác theo từng dòng). Tổng quan theo mockup 01 (tiêu đề "Hôm nay còn N bài chờ lên sóng.", thẻ 24 giờ tới, dòng thời gian trong ngày có vạch "BÂY GIỜ", danh sách Fanpage).
- `QueueTable` lọc theo trang và trạng thái, tự làm mới mỗi 15 giây. Bấm "Chọn lại biến thể" trong `EditTargetModal` sẽ gọi `GET /api/targets/:id/variant`. Lỗi 409 thì báo "Bài vừa bắt đầu đăng, không sửa được nữa" và tải lại danh sách.

- [ ] **Step 1: Write the failing test.** `allowedActions` cho từng trạng thái, đúng như bảng trên.
- [ ] **Step 2:** Chạy test. Expected: FAIL.
- [ ] **Step 3:** Viết các màn hình.
- [ ] **Step 4:** Chạy test. Expected: PASS.
- [ ] **Step 5:** Commit `feat(web): hàng đợi, sửa/đổi giờ/thử lại, tổng quan`.

### Task 16: Chạy thật và tự khởi động khi đăng nhập Windows

**Files:**
- Create: `apps/server/src/lib/serve-web.ts`, `scripts/start.ps1`, `scripts/autostart-install.ps1`, `scripts/autostart-remove.ps1`
- Modify: `apps/server/src/app.ts`, `package.json` gốc (`start`, `autostart:install`, `autostart:remove`), `apps/server/package.json` (`start:api`, `start:worker` chạy `tsx` không watch)
- Test: `apps/server/src/lib/serve-web.test.ts`

**Interfaces:**
- Produces:
  - `serveWeb(app: Hono, distDir: string)`: phục vụ file tĩnh. Đường dẫn không bắt đầu bằng `/api` và không phải file có thật thì trả `index.html` (SPA fallback). Chỉ bật khi `distDir` tồn tại.
  - `pnpm start`: build web, rồi chạy song song `start:api` và `start:worker`. Server vẫn chạy bằng `tsx` để `@tap/shared` tiếp tục được dùng thẳng từ source.
  - `scripts/start.ps1` làm lần lượt:
    1. đợi `docker info` chạy được, tối đa 5 phút;
    2. `docker compose up -d db`;
    3. đợi `pg_isready`;
    4. `pnpm --filter server db:migrate`;
    5. `pnpm start`, ghi log `stdout`/`stderr` ra `data/logs/app-<yyyy-mm-dd>.log`.
  - `autostart:install`: đăng ký Task Scheduler tên `ToolAutoPost`, trigger *At log on* của người dùng hiện tại, chạy `powershell -WindowStyle Hidden -ExecutionPolicy Bypass -File <repo>\scripts\start.ps1`. `autostart:remove`: xoá task đó.

- [ ] **Step 1: Write the failing test.**
  - `serveWeb` với thư mục tạm có `index.html` và `assets/a.js`:
    - `GET /assets/a.js` ⇒ nội dung file;
    - `GET /hang-doi` ⇒ nội dung `index.html`;
    - `GET /api/khong-co` ⇒ 404 dạng JSON.
- [ ] **Step 2:** Chạy test. Expected: FAIL.
- [ ] **Step 3:** Viết code và các script.
- [ ] **Step 4:** Chạy test, rồi `pnpm start`, mở `http://127.0.0.1:3000`. Expected: test PASS, app chạy.
- [ ] **Step 5:** Chạy `pnpm autostart:install`, đăng xuất rồi đăng nhập lại Windows. Expected: sau khi Docker lên, `http://127.0.0.1:3000` mở được, có log trong `data/logs/`.
- [ ] **Step 6:** Commit `feat: pnpm start, tự khởi động bằng Task Scheduler`.

### Task 17: Kiểm chứng thật trên Fanpage test (cần người dùng)

- [ ] **Step 1:** Chạy `pnpm typecheck && pnpm lint && pnpm test`. Expected: tất cả qua.
- [ ] **Step 2:** Cùng người dùng, đăng mỗi loại một bài lên Fanpage test, mỗi bài có comment đầu bài: chữ, link, 1 ảnh, 3 ảnh, video, Reels. Expected: cả 6 bài thành `published`, link mở đúng bài, comment hiện với tư cách trang.
- [ ] **Step 3:** Lên lịch một bài sau 3 phút, dừng worker, đợi 5 phút, bật lại worker. Expected: bài được đăng bù. Sửa `original_scheduled_at` của một target về 7 giờ trước ⇒ target thành `missed`.
- [ ] **Step 4:** Sửa nội dung một target `queued`. Expected: bài đăng ra đúng nội dung đã sửa.
- [ ] **Step 5:** Ghi kết quả vào `docs/notes/` rồi commit `docs: kết quả kiểm chứng đăng thật`.
