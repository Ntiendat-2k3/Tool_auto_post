# Thiết kế Đợt 3: Kho Tiểu Sử (`Bio Pool` + Áp dụng/Hoàn tác Page/Nhóm) & AI Viết Content (Gemini API)

**Ngày:** 2026-12-16
**Phạm vi:** Hai tính năng Đợt 3 còn lại từ LoHa Page 6.3.2:
1. **Cấu hình TIỂU SỬ (Bio Pool):** loại kho `'bio'` (giới hạn 255 ký tự/mục), áp dụng tiểu sử lên 1 Page / nhiều Page / Nhóm Trang theo chế độ đơn lẻ hoặc quay vòng `i mod pool`, theo dõi tiến độ mẻ qua worker `pg-boss`, và **Hoàn tác cả mẻ (Undo)**.
2. **AI viết Content (Gemini API):** cấu hình `geminiApiKey` mã hóa + `geminiModel` trong Cài đặt, sinh nhiều biến thể caption theo yêu cầu/câu mẫu/kiểu chữ/hashtag/spintax, kiểm tra rủi ro trùng lặp & `nextSeq` cho kho Khớp STT, xem trước và nạp thẳng vào Kho `caption` / `comment` / `bio`.

---

## 1. Kiến trúc dữ liệu & Shared Contracts (`@tap/shared`)

### 1.1. Mở rộng Kho Tiểu Sử (`packages/shared/src/pools/pool.schema.ts`)

- `BIO_MAX_LENGTH = 255`
- `POOL_KINDS = ['caption', 'comment', 'link', 'comment_image', 'bio'] as const`
- Giữ `ASSIGNABLE_POOL_KINDS = ['caption', 'comment', 'link'] as const` — kho `'bio'` không gắn vào `pool_assignments` (áp dụng trực tiếp qua API `/api/page-bio/*`).
- Mở rộng `importPoolItemsBody` (trong `pool.schema.ts`): chấp nhận **hoặc** `{ rawText, format: 'txt' | 'csv', mode }` **hoặc** `{ items: Array<{ seq: number (>=1), text: string }>, mode: 'append' | 'replace' }` để `AiCaptionModal` lưu trực tiếp các caption nhiều dòng vào kho `sequential` mà không bị lỗi parse `.txt`.
- Kho `'bio'` chỉ dùng `strategy = 'random'` (từ chối `'sequential'`, `linkedLinkPoolId`, `importSequential`, `addImageItems`). Mọi item thêm vào hoặc thay thế trong kho `'bio'` bắt buộc `text.length <= 255` (`HttpError 400 bio_too_long`).

### 1.2. Schemas Bio Batch & Undo (`packages/shared/src/pages/bio.schema.ts` & `page.schema.ts`)

- Mở rộng `pageDto` (`packages/shared/src/pages/page.schema.ts`): thêm `about: z.string().nullable().optional()` (giữ optional để tương thích mọi test/mock hiện có).
- Trong `packages/shared/src/pages/bio.schema.ts` (export qua `packages/shared/src/index.ts`):
  - `BIO_APPLY_MODES = ['single', 'pool'] as const`
  - `BIO_BATCH_SCOPES = ['page', 'pages', 'group'] as const`
  - `BIO_BATCH_STATUSES = ['queued', 'running', 'completed', 'undone'] as const`
  - `BIO_ITEM_STATUSES = ['pending', 'succeeded', 'failed', 'undone', 'undo_failed'] as const`
  - `applySinglePageBioBody`: `{ mode: 'single' | 'pool', about?: string (1..255), poolId?: uuid }` (`superRefine`: `'single'` bắt buộc `about`; `'pool'` bắt buộc `poolId`).
  - `applyBulkBioBody`: `{ scope: 'pages' | 'group', pageIds?: string[], groupId?: uuid, mode: 'single' | 'pool', about?: string (1..255), poolId?: uuid }` (`'pages'` bắt buộc `pageIds.length >= 1`; `'group'` bắt buộc `groupId`; `'single'` bắt buộc `about`; `'pool'` bắt buộc `poolId`).
  - `undoBioBatchBody`: `{ batchId: z.string().uuid() }`.
  - `bioBatchItemDto`: `{ id, batchId, pageId, pageName, previousAbout, nextAbout, status, errorMessage, updatedAt }`.
  - `bioBatchDto`: `{ id, scope, groupId, mode, poolId, status, totalCount, doneCount, failedCount, undoneCount, createdAt, updatedAt, items?: BioBatchItemDto[] }`.
    - Ý nghĩa bộ đếm nhất quán: `doneCount` = số item đã `succeeded` (hoặc `undone` sau hoàn tác), `undoneCount` = số item `undone`, `failedCount` = số item `failed` + `undo_failed` (tính lại từ DB bằng SQL `COUNT`).

### 1.3. Schemas Settings & Caption AI (`packages/shared/src/settings/settings.schema.ts` & `packages/shared/src/pools/caption-ai.schema.ts`)

- Mở rộng `settings.schema.ts`:
  - `DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash'`
  - `settingsSchema`: thêm `geminiApiKey: z.string().optional()` (write-only), `geminiModel: z.string().trim().min(1).max(80).default('gemini-2.5-flash')`.
  - `settingsResponseSchema`: thêm `hasGeminiApiKey: z.boolean()`, `geminiModel: z.string()`.
- Tạo `packages/shared/src/pools/caption-ai.schema.ts` (export qua `packages/shared/src/index.ts`):
  - `CAPTION_TEXT_CASES = ['preserve', 'AA', 'Aa', 'aa'] as const`
  - `CAPTION_AI_SUPPORTED_POOL_KINDS = ['caption', 'comment', 'bio'] as const`
  - `generateCaptionsBody`:
    - `poolId: z.string().uuid().optional()`
    - `prompt: z.string().trim().min(1).max(1000)`
    - `sample: z.string().trim().max(600).optional()`
    - `textCase: z.enum(CAPTION_TEXT_CASES).default('preserve')`
    - `count: z.number().int().min(1).max(100).default(20)`
    - `generateHashtags: z.boolean().default(false)`
    - `allowSpintax: z.boolean().default(false)`
    - `maxLength: z.number().int().min(20).max(5000).optional()`
  - `captionAiStatusDto`: `{ ready: boolean, source: 'settings' | 'env' | 'none', model: string }`
  - `captionAiPoolContextDto`: `{ poolId: string, kind: 'caption' | 'comment' | 'bio', strategy: 'random' | 'sequential', existingCount: number, nextSeq: number | null, maxLength: number | null }`
  - `generatedCaptionCandidateDto`: `{ text: string, hasSpintax: boolean, duplicateRisk: boolean, overLimit: boolean }`
  - `generateCaptionsResponseDto`: `{ candidates: GeneratedCaptionCandidate[], duplicateRiskCount: number, nextSeq: number | null, model: string }`
- Helper thuần trong `packages/shared/src/pools/caption-ai.helpers.ts`:
  - `applyCaptionTextCase(text, textCase)`: bảo toàn nguyên vẹn `{caption}`, `{link}`, `{a|b}` token/dấu ngăn cách, `[r]`/`[r0..r8]`/`[n]`/`[w]`/`[d]`/`[t]`, URL `https?://\S+`, và `#hashtag` (chỉ biến đổi phần chữ thường theo `'AA'`/`'Aa'`/`'aa'`).
  - `normalizeForDedup(text)` & `hasSpintaxSyntax(text)` (`/\{[^}]*\|[^}]*\}/` kiểm tra ký tự `\` escape).

---

## 2. Cơ sở dữ liệu & Migration `0007` (`apps/server/src/db/`)

### 2.1. Cập nhật bảng `pages` (`apps/server/src/db/schema/pages.ts`)
- Thêm `about: text('about')` (nullable). Note: `pages.repository.ts` `upsertMany` giữ nguyên danh sách cột cập nhật (không đụng `about`), thêm helper `setAbout(id, about)`. `PageRow` giữ `about?: string | null` optional để không vỡ mock cũ.

### 2.2. Bảng mới `bio_batches` & `bio_batch_items`
- **`apps/server/src/db/schema/bio-batches.ts`:**
  - `id`: `uuid` PK `defaultRandom()`
  - `scope`: `text` (`'page' | 'pages' | 'group'`) NOT NULL
  - `groupId`: `uuid` FK → `page_groups.id` (`ON DELETE SET NULL`), nullable
  - `mode`: `text` (`'single' | 'pool'`) NOT NULL
  - `poolId`: `uuid` FK → `content_pools.id` (`ON DELETE SET NULL`), nullable
  - `status`: `text` (`'queued' | 'running' | 'completed' | 'undone'`) NOT NULL DEFAULT `'queued'`
  - `totalCount`: `integer` NOT NULL
  - `doneCount`: `integer` NOT NULL DEFAULT `0`
  - `failedCount`: `integer` NOT NULL DEFAULT `0`
  - `undoneCount`: `integer` NOT NULL DEFAULT `0`
  - `createdAt`, `updatedAt`: `timestamptz` NOT NULL DEFAULT NOW()
- **`apps/server/src/db/schema/bio-batch-items.ts`:**
  - `id`: `uuid` PK `defaultRandom()`
  - `batchId`: `uuid` NOT NULL FK → `bio_batches.id` (`ON DELETE CASCADE`)
  - `pageId`: `text` NOT NULL FK → `pages.id` (`ON DELETE CASCADE`)
  - `pageName`: `text` NOT NULL
  - `previousAbout`: `text` (nullable — `''` nghĩa là đã đọc được từ FB và trang đang trống bio; `null` nghĩa là không đọc được dữ liệu gốc)
  - `nextAbout`: `text` NOT NULL
  - `status`: `text` (`'pending' | 'succeeded' | 'failed' | 'undone' | 'undo_failed'`) NOT NULL DEFAULT `'pending'`
  - `errorMessage`: `text` (nullable)
  - `createdAt`, `updatedAt`: `timestamptz` NOT NULL DEFAULT NOW()
  - Indexes: `bio_batch_items_batch_idx` on `(batchId)`, `bio_batch_items_page_idx` on `(pageId)`.
- Export cả 2 trong `apps/server/src/db/schema/index.ts`, sinh `0007_*.sql` qua `drizzle-kit generate` và verify `drizzle-kit check`.

---

## 3. Backend Services, Graph API & Workers (`apps/server`)

### 3.1. Cập nhật `PoolsService` cho kho `'bio'` (`apps/server/src/modules/pools/pools.service.ts`)
- `validateStrategy`: chỉ cho `'random'` trên `'link'` và `'bio'`.
- `update`: cấm `linkedLinkPoolId` trên `'link' | 'comment_image' | 'bio'`.
- `normalizeAssignment`: từ chối `kind === 'comment_image' || kind === 'bio'` (`HttpError 400`).
- `addItems` & `replaceItems`: nếu `pool.kind === 'bio'`, kiểm tra từng phần tử `text.length <= BIO_MAX_LENGTH` (`255`); vượt quá ném `HttpError(400, 'bio_too_long', ...)` kèm vị trí mục.
- `importSequential`: từ chối `'link' | 'comment_image' | 'bio'` (`HttpError 400`).

### 3.2. Facebook Page Bio & Worker (`page-bio.ts`, `bio.repository.ts`, `bio.service.ts`, `bio.routes.ts`, `jobs/bio-batch.ts`)
- **Graph API (`apps/server/src/modules/facebook/publishers/page-bio.ts`):**
  - `fetchPageAbout(graph, fbPageId, pageToken): Promise<string>`: gọi `GET /${fbPageId}` với `{ fields: 'about' }` — nếu API trả `200`, trả `typeof res.about === 'string' ? res.about : ''` (phân biệt rõ bio rỗng `''` với lỗi không đọc được!).
  - `updatePageAbout(graph, fbPageId, pageToken, about)`: `POST /${fbPageId}` với `{ about }`.
- **`BioService` (`apps/server/src/modules/pages/bio.service.ts`):**
  - `startBatch(input)`:
    - Giải quyết danh sách Page đích (1 page, `pageIds`, hoặc `groupId`), lọc các page `status === 'active'` (`400` nếu rỗng).
    - Chuẩn bị `nextAbout`: nếu `mode === 'pool'`, lấy items từ `bio` pool (`400` nếu không đúng `kind === 'bio'` hoặc rỗng), quay vòng `items[i % items.length].text` + `renderSpintax(..., rng, { now })`. Nếu `mode === 'single'`, `renderSpintax(input.about, rng, { now })`.
    - Kiểm tra `rendered.trim().length >= 1 && rendered.length <= BIO_MAX_LENGTH` (`255`) **sau** khi render Spintax (`400 bio_too_long`).
    - Lưu `bio_batches` (`status: 'queued'`) + `bio_batch_items` (`status: 'pending'`) trong transaction rồi gọi `enqueueBioBatch({ batchId, action: 'apply' })` sau commit.
  - `undoBatch(batchId)`:
    - Chuyển nguyên tử `UPDATE bio_batches SET status = 'queued' WHERE id = $1 AND status = 'completed'` (`404` nếu không tồn tại, `409` nếu `'queued' | 'running'`, `400` nếu đã `'undone'` hoặc không còn item `'succeeded'`). Sau commit, gọi `enqueueBioBatch({ batchId, action: 'undo' })`.
  - `listBatches(limit = 20)` & `getBatch(batchId)`: trả `BioBatchDto` (kèm danh sách `items`).
- **Worker (`apps/server/src/jobs/bio-batch.ts` + `queues.ts` + `worker.ts`):**
  - Thêm `BIO_BATCH = 'bio-batch'`, `BioBatchJob = { batchId: string; action: 'apply' | 'undo' }`, `enqueueBioBatch(boss, job)` (`retryLimit: 0`).
  - `createBioBatchHandler`:
    - **Claim nguyên tử mẻ:** `UPDATE bio_batches SET status = 'running' WHERE id = $1 AND status = 'queued' RETURNING ...` (tránh worker giao trùng).
    - **Action `'apply'`:** duyệt từng item `'pending'` tuần tự (nghỉ `sleep(stepDelayMs)` mặc định `2500ms`, `0ms` trong test giữa các trang). Trong `try/catch` từng trang:
      1. `getPageToken(item.pageId)` (bắt `409 token_missing` làm fail riêng trang đó).
      2. Đọc `prevAbout`: gọi `fetchPageAbout`. Nếu lỗi `GraphError.kind === 'token'`, đánh dấu trang `token_invalid` & fail item; nếu lỗi quyền đọc (`permission`), ghi `prevAbout = null` (vẫn cho phép tiếp tục cập nhật bio nếu user muốn, nhưng đánh dấu rõ chưa lấy được bio gốc).
      3. Gọi `updatePageAbout(graph, item.pageId, pageToken, item.nextAbout)`.
      4. Claim/cập nhật item (`WHERE id = ? AND status = 'pending'`) → `'succeeded'`, lưu `previousAbout: prevAbout`, cập nhật `pages.about = item.nextAbout`.
      5. Lỗi: `classifyGraphError` + `scrubToken` lưu `'failed'`. Nếu `token`, gọi `markTokenInvalid`. Nếu `rate_limit`, đánh dấu tất cả item `'pending'` còn lại trong batch thành `'failed'` với thông báo rate-limit rồi thoát vòng lặp sạch.
    - **Action `'undo'`:** duyệt các item `'succeeded'`:
      1. Nếu `item.previousAbout === null`: **bỏ qua gọi Graph API** (không xóa nhầm bio thật bằng chuỗi rỗng), cập nhật item thành `'undo_failed'` với `'Không có dữ liệu tiểu sử gốc để hoàn tác'`.
      2. Nếu `item.previousAbout !== null` (gồm cả `''`): lấy token, gọi `updatePageAbout(graph, item.pageId, pageToken, item.previousAbout)`, cập nhật `'undone'` & `pages.about = item.previousAbout` (hoặc `'undo_failed'` nếu lỗi).
    - **Hoàn tất mẻ:** tính lại `doneCount`, `failedCount`, `undoneCount` trực tiếp bằng SQL `COUNT` trên `bio_batch_items`; đặt batch `status = 'undone'` nếu là action `'undo'` và không còn item `'succeeded'` lẫn `'undo_failed'` (hoặc mọi item trước đó đều đã `'undone'`), ngược lại `'completed'`.
- **Routes (`apps/server/src/modules/pages/bio.routes.ts` gắn tại `/api/page-bio` trong `app.ts` với `bio?: BioService` optional):**
  - `POST /api/page-bio/page/:id`
  - `POST /api/page-bio/apply`
  - `GET /api/page-bio/batches`
  - `GET /api/page-bio/batches/:id`
  - `POST /api/page-bio/undo`

### 3.3. Gemini Settings & Caption AI (`apps/server`)
- **Settings (`env.ts`, `settings.service.ts`):**
  - `envSchema`: thêm `GEMINI_API_KEY: z.string().optional()`.
  - `settings.service.ts`: nhận optional `envGeminiKey?: string` trong `deps` (để unit test không đụng `process.env`). Mã hóa `geminiApiKey` bằng `cipher.encrypt`; `toView` trả `hasGeminiApiKey: Boolean(kv.geminiApiKey)` và `geminiModel: kv.geminiModel?.trim() || DEFAULT_GEMINI_MODEL`; `getGeminiConfig()` trả `{ apiKey: decryptedSettingsKey ?? envKey ?? null, source, model }`.
- **Caption AI (`caption-ai.service.ts` & `caption-ai.routes.ts` gắn tại `/api/caption-ai` trong `app.ts` với `captionAi?: CaptionAiService` optional):**
  - `testConnection()`: gọi `GET https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}` với header `x-goog-api-key: apiKey` (không đốt token), `scrubToken` mọi lỗi.
  - `generate(input)`:
    - Gọi `POST .../models/${encodeURIComponent(model)}:generateContent` với header `x-goog-api-key: apiKey`, `generationConfig: { responseMimeType: 'application/json', temperature: 0.9, responseSchema: { type: 'OBJECT', properties: { captions: { type: 'ARRAY', items: { type: 'STRING' } } }, required: ['captions'] } }`, timeout `60_000ms`.
    - Kiểm tra `promptFeedback?.blockReason` / `candidates?.[0]?.finishReason === 'SAFETY'` và bóc fence `` ```json `` nếu có; nếu JSON hỏng trả `HttpError(502, 'gemini_invalid_response', ...)`, luôn `scrubToken` `[apiKey]`.
    - Hậu xử lý: áp dụng `applyCaptionTextCase`, gắn cờ `hasSpintax`, `duplicateRisk` (so khớp chuẩn hóa với item trong `poolId` + trong batch), `overLimit` (`effectiveMaxLength != null && text.length > effectiveMaxLength`), tính `nextSeq`.
  - Routes (`caption-ai.routes.ts`) + mở rộng `importBody` trong `pools.routes.ts`:
    - `GET /api/caption-ai/status`
    - `POST /api/caption-ai/test`
    - `GET /api/caption-ai/pools/:id/context`
    - `POST /api/caption-ai/generate`
    - `POST /api/pools/:id/items/import` chấp nhận cả `{ items: [{ seq, text }], mode }`.

---

## 4. Giao diện Web (`apps/web`)

1. **`Kho Nội Dung` (`kho-noi-dung.tsx`, `pools.api.ts`, `PoolList.tsx`, `PoolItemsEditor.tsx`, `PoolAssign.tsx`, `AiCaptionModal.tsx`):**
   - Thêm tab thứ 5 **`Tiểu sử`** (`kind = 'bio'`).
   - `PoolList.tsx`: `supportsStrategy = resolvedKind !== 'link' && resolvedKind !== 'bio'`.
   - `PoolItemsEditor.tsx`: đếm `len/255` từng block cho `kind = 'bio'` và khóa nút Thêm / Thay thế khi có block `> 255` ký tự; hiện nút **`AI viết nội dung`** cho `kind = 'caption' | 'comment' | 'bio'` mở `AiCaptionModal` (chọn/bỏ chọn, sửa, cảnh báo `Trùng lặp` / `Có Spintax` / `Quá 255 ký tự`, lưu vào `random`/`bio` via `add` hoặc `sequential` via `{ items, mode: 'append' }` từ `nextSeq`).
   - `kho-noi-dung.tsx` & `PoolAssign.tsx`: ẩn `PoolAssign` và `BulkContentConfigModal` khi `kind === 'bio'` (tương tự `comment_image`), hiển thị Alert hướng dẫn sang `/fanpage`.

2. **`Fanpage & Nhóm` (`fanpage.tsx`, `pages.api.ts`, `GroupManager.tsx`, `PagesTable.tsx`, `BioBatchModal.tsx`, `BioHistoryDrawer.tsx`):**
   - `PagesTable`: nút `Tiểu sử` trên dòng trang; `GroupManager`: menu `Đổi tiểu sử nhóm`; `fanpage.tsx`: nút `Đổi tiểu sử (N trang)` theo `selection` thực tế trên bảng và nút `Lịch sử Bio / Hoàn tác` trên header.
   - `BioBatchModal`: chế độ `single` (nhập text `<= 255`, hỗ trợ Spintax) hoặc `pool` (chọn `bio` pool quay vòng `i mod pool`), tự polling tiến độ batch (`refetchInterval: 2000` khi `queued | running`).
   - `BioHistoryDrawer`: danh sách các mẻ, chi tiết `previousAbout -> nextAbout`, nút **Hoàn tác cả mẻ** (`Popconfirm`) gọi `POST /api/page-bio/undo`.

3. **`Cài đặt` (`cai-dat.tsx`, `settings.api.ts`, `GeminiSettings.tsx`):**
   - Thêm `<Panel title="Gemini AI" ...>` với ô `geminiApiKey` dạng masked password (`placeholder: "Đã lưu"`), `geminiModel`, nút **Kiểm tra kết nối**.
   - `settings.api.ts` (`saveSettingsPatch`): destructure bỏ thêm `hasGeminiApiKey` cùng `hasAppSecret` & `hasTelegramBot`.
