# Plan Đợt 3: Kho Tiểu Sử (`Bio Pool` + Áp dụng/Hoàn tác Page/Nhóm) & AI Viết Content (Gemini API)

**Spec tham chiếu:** [2026-12-16-bio-pool-ai-content-design.md](file:///d:/Tool_auto_post/docs/superpowers/specs/2026-12-16-bio-pool-ai-content-design.md)
**Ngăn xếp:** TypeScript (`packages/shared`, `apps/server` Hono/Drizzle/pg-boss, `apps/web` React/Ant Design/TanStack Query/Router), PostgreSQL, Gemini REST API (`fetch` thuần), Vitest + Biome.

## Global Constraints
- Các hàm thuần trong `packages/shared` không dùng `node:*`, DB hay biến môi trường.
- Mọi token Facebook Page và `geminiApiKey` phải được mã hóa AES-256-GCM trong DB và đi qua `scrubToken` khi log/báo lỗi; khóa Gemini **chỉ** gửi qua header `x-goog-api-key`, không bao giờ đặt vào query URL hay trả về qua `GET /api/settings`.
- Kho `'bio'` chỉ dùng `strategy = 'random'`, không gắn `linkedLinkPoolId` hay `pool_assignments`, và mọi item trong kho lẫn nội dung sau Spintax áp dụng lên Facebook bắt buộc `<= 255` ký tự (`BIO_MAX_LENGTH`).
- `fetchPageAbout` phân biệt rõ trang có bio rỗng (`''` khi HTTP 200) với trang không đọc được quyền (`null`); `undo` bắt buộc bỏ qua gọi Graph API nếu `previousAbout === null` (tránh ghi đè mất bio thật bằng rỗng).
- Batch `BIO_BATCH` phải claim nguyên tử (`status = 'queued'` → `'running'`), claim từng item, dừng sạch khi `rate_limit` (đánh dấu các item `'pending'` còn lại `'failed'`), và tính lại bộ đếm từ DB.
- Mọi dependency mới thêm vào `createApp`, `createSettingsService`, `createPagesRepository` đều là optional để tương thích với harness test cũ.
- Không chép code hay asset từ `_reference/`.
- Mọi task kết thúc với unit/DB/route/UI test pass, `pnpm typecheck` (`0` errors) và `pnpm exec biome check packages apps` (`0` errors).

## Review Focus
- **Tính an toàn của Hoàn tác Bio (`previousAbout === null` vs `''`):** Kiểm tra `fetchPageAbout` trả `''` khi field `about` vắng mặt trên `200 OK`, trả `null` khi lỗi quyền đọc, và `createBioBatchHandler` `undo` đánh dấu `'undo_failed'` thay vì gửi `about: ''` khi `previousAbout === null`. *(Kiểm tra ở Task 4)*
- **Bảo mật & Resilience của Gemini AI:** `geminiApiKey` được mã hóa khi lưu và preserve khi để trống; `saveSettingsPatch` bỏ `hasGeminiApiKey`; `testConnection` dùng `GET /models/{model}` không đốt token; `generate` dùng `responseSchema`, bóc fence markdown, bắt `SAFETY` block và lỗi JSON `502`, và `applyCaptionTextCase` không làm hỏng `{a|b}`, `[r]`, `{link}`, URL, `#hashtag`. *(Kiểm tra ở Task 1, 5, 6)*
- **Ràng buộc 255 ký tự & Lưu `sequential` từ AI:** Kho `'bio'` chặn `> 255` cả ở UI (`PoolItemsEditor` / `AiCaptionModal`) lẫn Backend (`PoolsService` & `BioService`), và `POST /api/pools/:id/items/import` nhận `{ items: [{ seq, text }], mode }` để không vỡ caption nhiều dòng. *(Kiểm tra ở Task 3, 5, 6)*

---

### Task 1: Shared Schemas, Caption AI Helpers & Minimal Type-Safety Alignment (`packages/shared` + stubs)

**Files:**
- Create: `packages/shared/src/pages/bio.schema.ts`
- Create: `packages/shared/src/pools/caption-ai.schema.ts`
- Create: `packages/shared/src/pools/caption-ai.helpers.ts`
- Create: `packages/shared/src/pools/caption-ai.helpers.test.ts`
- Modify: `packages/shared/src/pools/pool.schema.ts`
- Modify: `packages/shared/src/pools/link-format.test.ts`
- Modify: `packages/shared/src/pages/page.schema.ts`
- Modify: `packages/shared/src/settings/settings.schema.ts`
- Modify: `packages/shared/src/index.ts`
- *(Minimal type-safety stubs per existing consumers so `pnpm typecheck` stays green)*: `apps/server/src/modules/settings/settings.service.ts`, `settings.service.test.ts`, `apps/web/src/features/settings/ui/TelegramSettings.test.tsx`, `apps/web/src/features/pools/pools.api.ts`, `apps/web/src/routes/kho-noi-dung.tsx`, `apps/web/src/features/pools/ui/PoolList.tsx`, `PoolAssign.tsx`

**Interfaces:**
- `POOL_KINDS = ['caption', 'comment', 'link', 'comment_image', 'bio']`, `BIO_MAX_LENGTH = 255`, mở rộng `importPoolItemsBody` thành union hỗ trợ cả `{ rawText, format, mode }` và `{ items: [{ seq, text }], mode }`.
- `bio.schema.ts`: `BIO_APPLY_MODES`, `BIO_BATCH_SCOPES`, `BIO_BATCH_STATUSES`, `BIO_ITEM_STATUSES`, `applySinglePageBioBody`, `applyBulkBioBody`, `undoBioBatchBody`, `bioBatchItemDto`, `bioBatchDto`.
- `page.schema.ts`: thêm `about: z.string().nullable().optional()`.
- `settings.schema.ts`: thêm `DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash'`, `geminiApiKey` (`settingsSchema`), `hasGeminiApiKey` & `geminiModel` (`settingsResponseSchema`).
- `caption-ai.schema.ts` & `caption-ai.helpers.ts`: `CAPTION_TEXT_CASES`, `CAPTION_AI_SUPPORTED_POOL_KINDS`, `generateCaptionsBody`, `captionAiStatusDto`, `captionAiPoolContextDto`, `generatedCaptionCandidateDto`, `generateCaptionsResponseDto`, `applyCaptionTextCase`, `normalizeForDedup`, `hasSpintaxSyntax`.

**TDD Steps:**
1. Viết failing tests trong `caption-ai.helpers.test.ts` (`applyCaptionTextCase` giữ nguyên `{a|b}`, `{caption}`, `{link}`, `[r]`, `[d]`, `#Hashtag`, `https://Shopee.vn/Abc`; `hasSpintaxSyntax` bỏ qua `\{escape\}`; `normalizeForDedup`), `link-format.test.ts` (`POOL_KINDS` gồm `'bio'`), và schema validation cho `bio.schema.ts` / `caption-ai.schema.ts`.
2. Chạy `pnpm exec vitest run --project @tap/shared` xác nhận fail.
3. Implement schemas + helpers + minimal exhaustive stubs (`POOL_KIND_LABEL`, `KIND_HINT`, `supportsStrategy`, `toView` mặc định `hasGeminiApiKey`/`geminiModel`, cập nhật mock `settings.service.test.ts` & `TelegramSettings.test.tsx`).
4. Chạy `pnpm exec vitest run --project @tap/shared --project web --maxWorkers=2`, `pnpm typecheck`, `pnpm exec biome check packages apps`; commit.

---

### Task 2: Drizzle Schema & Migration `0007` (`pages.about`, `bio_batches`, `bio_batch_items`)

**Files:**
- Create: `apps/server/src/db/schema/bio-batches.ts`
- Create: `apps/server/src/db/schema/bio-batch-items.ts`
- Modify: `apps/server/src/db/schema/pages.ts`
- Modify: `apps/server/src/db/schema/index.ts`
- Modify: `apps/server/src/modules/pages/pages.repository.ts` (`columns` thêm `about`, optional `setAbout`, giữ nguyên `upsertMany` không đụng `about`)
- Create: `apps/server/src/db/migrations/0007_*.sql` (+ `meta/0007_snapshot.json`, `meta/_journal.json`)
- Create: `apps/server/src/modules/pages/bio.repository.db.test.ts`

**TDD & Migration Steps:**
1. Cập nhật schema `pages.ts`, tạo `bio-batches.ts` & `bio-batch-items.ts`, export trong `schema/index.ts`.
2. Chạy `pnpm --filter server db:generate`, `pnpm --filter server db:migrate`, và `pnpm --filter server exec drizzle-kit check`.
3. Viết Postgres DB test trong `bio.repository.db.test.ts` kiểm tra `pages.about` mặc định `null`, `upsertMany` không ghi đè `pages.about`, `bio_batches` `ON DELETE SET NULL` khi xóa `page_groups`/`content_pools`, và `ON DELETE CASCADE` ở `bio_batch_items`.
4. Chạy `vitest`, `typecheck`, `biome check`; commit.

---

### Task 3: `PoolsService` `'bio'` Guards & `pools.routes.ts` JSON Import Extension

**Files:**
- Modify: `apps/server/src/modules/pools/pools.service.ts`
- Modify: `apps/server/src/modules/pools/pools.service.test.ts`
- Modify: `apps/server/src/modules/pools/pools.routes.ts`
- Modify: `apps/server/src/modules/pools/pools.routes.test.ts`

**Interfaces:**
- `PoolsService`:
  - `validateStrategy`: từ chối `'sequential'` cho `'link'` và `'bio'`.
  - `update`: từ chối `linkedLinkPoolId` cho `'bio'`.
  - `normalizeAssignment`: từ chối `kind === 'bio'` (`400`).
  - `addItems` & `replaceItems`: nếu `pool.kind === 'bio'`, kiểm tra từng text `<= BIO_MAX_LENGTH` (`255`), vượt quá ném `HttpError(400, 'bio_too_long', ...)` kèm chỉ số mục.
  - `importSequential`: từ chối `pool.kind === 'bio'` (`400`), và hỗ trợ cả `SequentialItemInput[]` từ route `import`.
- `pools.routes.ts`: `POST /api/pools/:id/items/import` dùng `importPoolItemsBody` mới (`rawText` hoặc `{ items: [{ seq, text }], mode }`).

**TDD Steps:**
1. Viết failing tests trong `pools.service.test.ts` (`bio` <= 255 hợp lệ, 256 ký tự trả `400 bio_too_long`, cấm `sequential` / `linkedLinkPoolId` / `assign` / `importSequential`) và `pools.routes.test.ts` (`POST /:id/items/import` với `{ items, mode }` chứa `\n\n`).
2. Implement, chạy `pools.service.test.ts` + `pools.routes.test.ts`, `typecheck`, `biome check`; commit.

---

### Task 4: Facebook `page-bio`, `BioRepository`, `BioService`, `BIO_BATCH` Queue/Worker & `bio.routes.ts`

**Files:**
- Create: `apps/server/src/modules/facebook/publishers/page-bio.ts`
- Create: `apps/server/src/modules/facebook/publishers/page-bio.test.ts`
- Create: `apps/server/src/modules/pages/bio.repository.ts`
- Create: `apps/server/src/modules/pages/bio.service.ts`
- Create: `apps/server/src/modules/pages/bio.service.test.ts`
- Create: `apps/server/src/modules/pages/bio.routes.ts`
- Create: `apps/server/src/modules/pages/bio.routes.test.ts`
- Create: `apps/server/src/jobs/bio-batch.ts`
- Create: `apps/server/src/jobs/bio-batch.test.ts`
- Modify: `apps/server/src/modules/facebook/publishers/index.ts`
- Modify: `apps/server/src/modules/pages/bio.repository.db.test.ts`
- Modify: `apps/server/src/jobs/queues.ts`
- Modify: `apps/server/src/jobs/queues.test.ts`

**Interfaces:**
- `fetchPageAbout(graph, fbPageId, pageToken): Promise<string>` (`GET /${fbPageId}?fields=about`, HTTP 200 thiếu `about` -> `''`) & `updatePageAbout(graph, fbPageId, pageToken, about)` (`POST /${fbPageId}`).
- `BioRepository`: `createBatchWithItems`, `getBatch`, `listBatches`, `claimQueuedBatch`, `claimPendingItems`/`updateItem`, `finalizeBatchWithCounts` (recompute `doneCount`, `failedCount`, `undoneCount` từ DB), `transitionToUndoQueued`.
- `BioService`: `startBatch`, `undoBatch`, `listBatches`, `getBatch` — quay vòng `items[i % items.length].text`, render Spintax & validate `1..255` sau Spintax, lọc page `active`, enqueue `BIO_BATCH` sau commit.
- `createBioBatchHandler`: claim nguyên tử batch/items, xử lý `apply` (bắt `getPageToken` `409`, phân biệt `previousAbout = ''` vs `null` khi lỗi `permission`, đánh dấu `token_invalid`, bulk-fail khi `rate_limit`) và `undo` (từ chối gọi Graph API nếu `previousAbout === null` -> `'undo_failed'`, ngược lại khôi phục cả `''`).
- `bioRoutes`: `POST /page/:id`, `POST /apply`, `GET /batches`, `GET /batches/:id`, `POST /undo`.

**TDD Steps:**
1. Viết failing tests cho `page-bio.test.ts`, `bio.service.test.ts`, `bio-batch.test.ts`, `bio.routes.test.ts`, `queues.test.ts`, và DB tests trong `bio.repository.db.test.ts`.
2. Implement cleanly, verify tests + server suite (`--maxWorkers=2`), `typecheck`, `biome check`; commit.

---

### Task 5: Gemini Settings, `CaptionAiService`, `caption-ai.routes.ts` & DI Wiring

**Files:**
- Create: `apps/server/src/modules/pools/caption-ai.service.ts`
- Create: `apps/server/src/modules/pools/caption-ai.service.test.ts`
- Create: `apps/server/src/modules/pools/caption-ai.routes.ts`
- Create: `apps/server/src/modules/pools/caption-ai.routes.test.ts`
- Modify: `apps/server/src/config/env.ts`
- Modify: `apps/server/src/config/env.test.ts`
- Modify: `apps/server/src/modules/settings/settings.service.ts`
- Modify: `apps/server/src/modules/settings/settings.service.test.ts`
- Modify: `apps/server/src/container.ts`
- Modify: `apps/server/src/app.ts`
- Modify: `apps/server/src/index.ts`
- Modify: `apps/server/src/worker.ts`

**Interfaces:**
- `env.ts`: `GEMINI_API_KEY` optional (normalize empty -> undefined).
- `settings.service.ts`: mã hóa/giữ nguyên `geminiApiKey`, lưu `geminiModel`, `getGeminiConfig()` ưu tiên DB key rồi `envGeminiKey`.
- `caption-ai.service.ts`: `getStatus()`, `testConnection()` (`GET /v1beta/models/${model}` với header `x-goog-api-key`), `getPoolContext(poolId)`, `generate(input)` (`POST :generateContent`, `responseSchema`, bóc markdown fence, bắt `SAFETY` block, `HttpError 502 gemini_invalid_response`, `scrubToken` `[apiKey]`, `applyCaptionTextCase`, cờ `hasSpintax`/`duplicateRisk`/`overLimit`).
- `container.ts`, `app.ts`, `index.ts`, `worker.ts`: wire `bio` (`/api/page-bio`), `captionAi` (`/api/caption-ai`), và worker `BIO_BATCH` (vẫn giữ `bio?` và `captionAi?` optional trong `createApp`).

**TDD Steps:**
1. Viết failing tests trong `env.test.ts`, `settings.service.test.ts`, `caption-ai.service.test.ts` (mock `fetch`: header key không lộ URL, parse JSON + markdown fence, `SAFETY` block, malformed JSON `502`, duplicate risk với pool & batch, `bio` `overLimit`, `nextSeq`), `caption-ai.routes.test.ts`.
2. Implement + wire container/app/index/worker, verify `vitest run --project server --maxWorkers=2`, `typecheck`, `biome check`; commit.

---

### Task 6: Web Settings (`GeminiSettings`) & `Kho Nội Dung` (`Tiểu sử` Tab + `AiCaptionModal`)

**Files:**
- Create: `apps/web/src/features/settings/ui/GeminiSettings.tsx`
- Create: `apps/web/src/features/settings/ui/GeminiSettings.test.tsx`
- Create: `apps/web/src/features/pools/ui/AiCaptionModal.tsx`
- Create: `apps/web/src/features/pools/ui/AiCaptionModal.test.tsx`
- Modify: `apps/web/src/features/settings/settings.api.ts`
- Modify: `apps/web/src/routes/cai-dat.tsx`
- Modify: `apps/web/src/features/pools/pools.api.ts`
- Modify: `apps/web/src/features/pools/ui/PoolItemsEditor.tsx`
- Modify: `apps/web/src/features/pools/ui/PoolItemsEditor.test.tsx`
- Modify: `apps/web/src/features/pools/ui/PoolList.test.tsx`
- Modify: `apps/web/src/routes/kho-noi-dung.tsx`

**Interfaces:**
- `settings.api.ts`: destructure bỏ `hasGeminiApiKey` trong `saveSettingsPatch`; thêm hooks/API `useCaptionAiStatus()`, `testGeminiConnection()`.
- `GeminiSettings.tsx` + `cai-dat.tsx`: masked `geminiApiKey`, `geminiModel`, nút `Kiểm tra kết nối`.
- `PoolItemsEditor.tsx` + `kho-noi-dung.tsx`:
  - Bộ đếm `len/255` + khóa lưu khi `> 255` cho `kind === 'bio'`, kèm cảnh báo UI.
  - Cột phải ở `kind === 'bio'` hiện hướng dẫn sang `/fanpage` (ẩn `PoolAssign` và `BulkContentConfigModal`).
  - Nút `AI viết nội dung` cho `caption | comment | bio` mở `AiCaptionModal`: kiểm tra status, nhập prompt/mẫu/kiểu chữ/count/hashtag/spintax, chọn lọc kết quả + sửa trực tiếp, khóa tích `overLimit` cho `bio`, lưu `random`/`bio` qua `add` hoặc `sequential` qua `import({ items, mode: 'append' })`.

**TDD Steps:**
1. Viết failing UI tests trong `GeminiSettings.test.tsx`, `PoolItemsEditor.test.tsx` (bộ đếm `len/255` khóa nút lưu), `PoolList.test.tsx` (tab `Tiểu sử` không hiện toggle chiến lược), và `AiCaptionModal.test.tsx` (chưa cấu hình key, generate + bỏ chọn trùng + lưu `sequential` bằng `{ items, mode: 'append' }`, khóa item vượt `255` cho `bio`).
2. Implement, chạy `pnpm exec vitest run --project web --maxWorkers=2`, `pnpm typecheck`, `pnpm exec biome check packages apps`; commit.

---

### Task 7: Web `Fanpage & Nhóm` (`BioBatchModal`, `BioHistoryDrawer`) & Verification Tổng

**Files:**
- Create: `apps/web/src/features/pages/ui/BioBatchModal.tsx`
- Create: `apps/web/src/features/pages/ui/BioBatchModal.test.tsx`
- Create: `apps/web/src/features/pages/ui/BioHistoryDrawer.tsx`
- Modify: `apps/web/src/features/pages/pages.api.ts`
- Modify: `apps/web/src/features/pages/ui/PagesTable.tsx`
- Modify: `apps/web/src/features/pages/ui/GroupManager.tsx`
- Modify: `apps/web/src/routes/fanpage.tsx`

**Interfaces:**
- `pages.api.ts`: thêm `applySinglePageBio`, `applyBulkBio`, `undoBioBatch`, `useBioBatches`, `useBioBatch(id)` (polling `refetchInterval: 2000` khi `status === 'queued' | 'running'`, invalidate `['pages']` & `['bio-batches']`).
- `PagesTable.tsx`, `GroupManager.tsx`, `fanpage.tsx`: nút `Tiểu sử` từng dòng, nút `Đổi tiểu sử (N trang)` theo `selection`, menu `Đổi tiểu sử nhóm`, nút `Lịch sử Bio / Hoàn tác`.
- `BioBatchModal.tsx`: chế độ `single` (đếm `len/255`) hoặc `pool` (chọn `bio` pool), hiển thị thanh tiến độ + trạng thái từng trang theo thời gian thực.
- `BioHistoryDrawer.tsx`: liệt kê mẻ, chi tiết `previousAbout -> nextAbout`, nút `Hoàn tác cả mẻ` (`Popconfirm`) gọi `undoBioBatch`.

**TDD Steps:**
1. Viết failing UI tests trong `BioBatchModal.test.tsx` (Single <= 255 guard, Pool mode gửi `applyBulkBio`, polling tiến độ) và test `BioHistoryDrawer` / hoàn tác (`undoBioBatch`).
2. Implement, chạy **Verification tổng toàn monorepo**:
   - `pnpm --filter server exec drizzle-kit check`
   - `pnpm typecheck`
   - `pnpm exec biome check packages apps`
   - `pnpm exec vitest run --maxWorkers=2`
3. Commit sạch (không commit `.superpowers/`).
