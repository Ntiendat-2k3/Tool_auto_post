# Thiết kế Đợt 2: Comment Nhiều Tầng, Ảnh Kèm Comment & Rải Bù Comment (`backfill-comment`)

**Ngày:** 2026-12-16
**Phạm vi:** Mở rộng cấu hình bình luận tự động trong `Tool_auto_post` theo các tính năng Đợt 2 của LoHa Page 6.3.2, nối tiếp Đợt 1 (`Kho Nội Dung`, `Link Pool`, `Content Modes`, `Spintax mở rộng`).
**Ngoài phạm vi Đợt 2:** `Bio Pool` (giới thiệu trang) và `AI viết Content` (sẽ làm ở Đợt 3).

---

## 1. Mục tiêu & Nguyên tắc thiết kế

1. **Tương thích ngược hoàn toàn với Đợt 1 & v1:**
   - Giữ nguyên `post_targets.rendered_comment` (lưu text của comment đầu tiên nếu có) và `post_targets.comment_due_at`, `comment_warning` để các luồng và test v1/Đợt 1 hoạt động nguyên vẹn.
   - Bổ sung bảng con `post_target_comments` lưu danh sách bình luận theo thứ tự (`order_index`), từng ảnh đính kèm (`media_id`), trạng thái riêng (`pending | posted | failed | cancelled`), `fb_comment_id` và lỗi chi tiết.
2. **Quản lý Kho Ảnh Comment ngay trong hệ thống Kho Nội Dung:**
   - Thêm loại kho `comment_image` vào `POOL_KINDS` (`['caption', 'comment', 'link', 'comment_image']`) để tái sử dụng cơ chế `strategy` (`random` / `sequential`), quay vòng `used_round`, gán Page/Nhóm và kế thừa nhóm đã có ở Đợt 1.
   - Ảnh comment lưu trong bảng `media` với `post_id = null` để không bị job dọn dẹp media bài đăng (`cleanup.ts`, vốn chỉ dọn `media.post_id IS NOT NULL`) xóa nhầm.
3. **Một đường phân giải & một đường gửi Facebook Graph API dùng chung:**
   - Hàm/service phân giải comment theo cấu hình Page (`resolvePageComments`) dùng chung cho cả **Composer preview**, **Inbox ingest**, và **Backfill-comment (`use_page_config`)**.
   - Hàm giao hàng `deliverTargetComments` dùng chung cho **Tool publish (`publish-target`)**, **FB scheduled (`post-due-comment`)**, và **Backfill worker (`backfill-comment`)**.

---

## 2. Kiến trúc dữ liệu & Shared Contracts (`@tap/shared`)

### 2.1. Enums & Schemas trong `packages/shared/src/pools/pool.schema.ts`

- `POOL_KINDS = ['caption', 'comment', 'link', 'comment_image'] as const` và `ASSIGNABLE_POOL_KINDS = ['caption', 'comment', 'link'] as const`
  - **Không cho phép gán `kind = 'comment_image'` trực tiếp vào `pool_assignments`** (`normalizeAssignment` trả `400`). `PoolAssign` và `BulkContentConfigModal` chỉ duyệt `ASSIGNABLE_POOL_KINDS`, còn `imagePoolId` được gắn ngay trong cấu hình `kind = 'comment'`. Tab `Ảnh Comment` bên `kho-noi-dung.tsx` hiển thị ghi chú hướng dẫn sang tab `Comment` thay vì mở form gán riêng.
  - Trên Web UI, cập nhật mọi `Record<PoolKind, string>` (`POOL_KIND_LABEL`, `KIND_HINT`) và tách kiểm tra `kind === 'caption' || kind === 'comment'` thay cho `kind !== 'link'` để không lẫn `comment_image` với kho chữ. Thu hẹp `poolCoverage(kind: AssignablePoolKind, ...)` trong `PoolNote.tsx`.
- `COMMENT_MODES = ['filename', 'random', 'sequential', 'none'] as const`
  - Schema `poolAssignmentDto`, `assignBody`, `assignBulkBody` dùng `assignmentModeSchema = z.enum(['filename', 'random', 'sequential', 'filename_link', 'filename_link_inline', 'none'])` ở tầng Zod để không chặn `'none'`, còn `PoolsService.normalizeAssignment` kiểm tra hợp lệ theo từng `kind` (giữ tương thích v1 khi `kind === 'comment'`, `poolId !== null`, `mode === undefined` thì hiểu là `'random'`).
  - Ý nghĩa trên cấu hình gán (`kind = 'comment'`):
    - `mode: null` (chỉ có trên Page): `Dùng chung với nhóm trang` (`inherit`) — backend `DELETE` dòng `pool_assignments` của Page.
    - `'none'`: Tắt auto-comment (hữu ích khi Nhóm có cấu hình comment nhưng Page muốn tắt riêng).
    - `'filename'`: Lấy bình luận từ tên tệp gốc của bài đăng (bỏ phần mở rộng và cắt `#hashtag`).
    - `'random'`: Lấy từ `Comment Pool` có `strategy = 'random'`, hỗ trợ `commentCount` (`1..20` hoặc `null` = rải hết kho, trần an toàn `50` item/bài).
    - `'sequential'`: Khớp STT đầu tên tệp với `Comment Pool` có `strategy = 'sequential'` (mỗi bài 1 comment khớp STT).
- `COMMENT_IMAGE_MODES = ['stt', 'folder_named', 'folder_silent'] as const`
  - `imageMode: null`: Không kèm ảnh.
  - `'stt'`: Khớp STT giữa tên tệp bài đăng ↔ ảnh trong Kho Ảnh Comment (`strategy = 'sequential'`) ↔ câu comment (`strategy = 'sequential'`). Giao diện khóa chế độ chữ sang `sequential`.
  - `'folder_named'`: Quay vòng `imageCount` (`1..20`) ảnh từ Kho Ảnh Comment; nội dung comment = tên tệp ảnh đã làm sạch (bỏ đuôi mở rộng). Khóa cấu hình chữ (`poolId = null`, `commentCount = null`).
  - `'folder_silent'`: Chỉ gửi ảnh không chữ (`text = ''`), quay vòng `imageCount` (`1..20`) ảnh từ Kho Ảnh Comment. Khóa cấu hình chữ.
- Mở rộng DTOs & Request bodies:
  - `poolItemDto`: thêm `mediaId: z.string().uuid().nullable().optional()`, `mediaUrl: z.string().nullable().optional()`.
  - `poolAssignmentDto`, `assignBody`, `assignBulkBody`: thêm `commentCount?: number | null` (`1..20` hoặc `null`), `imageMode?: CommentImageMode | null`, `imagePoolId?: string | null`, `imageCount?: number | null` (`1..20`, mặc định `1`).
  - `poolSummarySchema`: thêm `commentMode`, `commentCount`, `imageMode`, `imagePoolName`, `imageCount`.
  - Input thêm mục ảnh vào Kho Ảnh Comment (`addImagePoolItemsBody`): `{ items: Array<{ mediaId: string; filename: string; seq?: number | null }> }`.

### 2.2. Schemas bài đăng, target & backfill trong `packages/shared/src/posts/post.schema.ts`

- `COMMENT_STATUSES = ['pending', 'posted', 'failed', 'cancelled'] as const`
- `commentDraftItemSchema`: `{ text: z.string().max(8000), mediaId: z.string().uuid().nullable().optional() }`
- `postDraftSchema`: giữ `firstComment?: string | null` và thêm `comments?: commentDraftItemSchema[]` (tối đa `20`).
- `plannedTargetSchema`: giữ `renderedComment: z.string().nullable()` và thêm `renderedComments?: Array<{ text: string; mediaId?: string | null; mediaUrl?: string | null }>`.
- `targetCommentDto`: `{ id, targetId, orderIndex, text, mediaId, mediaUrl, status, fbCommentId, postedAt, errorCode, errorMessage }`.
- `targetDto`: thêm `comments?: targetCommentDto[]`.
- `updateTargetSchema`: giữ `renderedComment` và thêm `comments?: commentDraftItemSchema[]`.
- `backfillCommentsBody`:
  - `targetIds: string[]` (`1..200`)
  - `mode: 'use_page_config' | 'manual'` (default `'use_page_config'`)
  - `onlyIfEmpty: boolean` (default `true` — bỏ qua bài đã có comment `posted`/`pending` hoặc `renderedComment` cũ chưa lỗi)
  - `comments?: commentDraftItemSchema[]` (bắt buộc khi `mode === 'manual'`, `1..20` phần tử, mỗi phần tử có chữ không rỗng hoặc có `mediaId`)

### 2.3. Pure Helpers trong `@tap/shared`

- Tách `captionFromFilename(rawName, rules?)` từ `inbox.service.ts` sang `@tap/shared` (`packages/shared/src/pools/link-format.ts`):
  - Browser-safe hoàn toàn (không dùng `node:path`): cắt thư mục theo `/` hoặc `\`, bỏ đuôi mở rộng cuối cùng (giữ dotfile hoặc file không đuôi an toàn), chuẩn hóa `_` thành khoảng trắng, chạy `restoreLinksInText`, rồi chuẩn hóa `-+` ngoài URL `https?://\S+`.
- `commentTextFromFilename(rawName, rules = [])`: gọi `captionFromFilename(rawName, rules)` rồi cắt bỏ `#hashtag` qua `stripHashtags`.
- `imageLabelFromFilename(rawName)`: gọi `captionFromFilename(rawName, [])` (bỏ thư mục, bỏ đuôi mở rộng, chuẩn hóa `_`/`-` thành khoảng trắng, giữ nguyên các phần mã/số nếu có).

---

## 3. Cơ sở dữ liệu & Migration (`apps/server/src/db/`)

### 3.1. Cập nhật bảng hiện có

1. **`posts` (`apps/server/src/db/schema/posts.ts`):**
   - Thêm `comments: jsonb('comments').$type<CommentDraftItem[]>()` (nullable — lưu mẫu nhiều bình luận thủ công từ Composer để `freshVariant()` re-roll được tất cả các tầng) và `sourceFilename: text('source_filename')` (nullable — lưu tên tệp gốc khi tạo từ Inbox để `freshVariant()` và `backfill-comment` dùng lại được cho mode `filename`/`sequential`/`stt`).
2. **`pool_items` (`apps/server/src/db/schema/pool-items.ts`):**
   - Thêm `mediaId: uuid('media_id').references(() => media.id, { onDelete: 'set null' })`, index `pool_items_media_idx`.
3. **`pool_assignments` (`apps/server/src/db/schema/pool-assignments.ts`):**
   - Thêm:
     - `commentCount: integer('comment_count')`
     - `imageMode: text('image_mode').$type<CommentImageMode>()`
     - `imagePoolId: uuid('image_pool_id').references(() => contentPools.id, { onDelete: 'set null' })`
     - `imageCount: integer('image_count')`

### 3.2. Bảng mới `post_target_comments` (`apps/server/src/db/schema/post-target-comments.ts`)

| Cột | Kiểu | Ràng buộc / Ghi chú |
|---|---|---|
| `id` | `uuid` | PK, `defaultRandom()` |
| `target_id` | `uuid` | `NOT NULL`, FK → `post_targets.id` (`ON DELETE CASCADE`) |
| `order_index` | `integer` | `NOT NULL`, default `0` |
| `text` | `text` | `NOT NULL`, default `''` |
| `media_id` | `uuid` | FK → `media.id` (`ON DELETE SET NULL`), nullable |
| `status` | `text` | `NOT NULL`, default `'pending'` (`pending` \| `posted` \| `failed` \| `cancelled`) |
| `fb_comment_id` | `text` | nullable |
| `posted_at` | `timestamptz` | nullable |
| `error_code` | `text` | nullable |
| `error_message` | `text` | nullable |
| `created_at` | `timestamptz` | `NOT NULL`, `defaultNow()` |
| `updated_at` | `timestamptz` | `NOT NULL`, `defaultNow()` |

Index: `(target_id, order_index)` và `(media_id)`.

### 3.3. Migration `0006_*.sql` & Backfill v1

- Sinh qua `drizzle-kit generate` và bổ sung SQL backfill an toàn (idempotent):
  1. `UPDATE pool_assignments SET mode = 'random' WHERE kind = 'comment' AND pool_id IS NOT NULL AND mode IS NULL;`
  2. Backfill `post_target_comments` cho các target cũ có `rendered_comment` mà chưa có dòng trong `post_target_comments`:
     - Nếu `status = 'published'` và `comment_due_at IS NULL`: `posted` (nếu `comment_warning IS NULL`) hoặc `failed` (nếu có `comment_warning`).
     - Các trạng thái còn lại (`queued`, `scheduled_on_fb`, ...): `pending` (nếu chưa cancelled) hoặc `cancelled`.

---

## 4. Logic Backend, Facebook Graph API & Worker

### 4.1. Facebook Graph API (`apps/server/src/modules/facebook/publishers/post-comment.ts`)

- Mở rộng chữ ký tương thích ngược:
  `postComment(graph, objectId, pageToken, input: string | { message?: string; mediaPath?: string }): Promise<{ id: string }>`
- Guard rỗng: nếu `!mediaPath && !message?.trim()` thì ném lỗi sớm (không gọi Graph API rỗng).
- Khi không có `mediaPath`: `graph.post(\`/${objectId}/comments\`, { message }, pageToken)`.
- Khi có `mediaPath`: đọc file qua `readBlob(mediaPath)` tạo `FormData`, đặt `source` = Blob, nếu `message` khác rỗng (`message.trim().length > 0`) thì đặt `body.set('message', message)`; gửi `graph.post(\`/${objectId}/comments\`, body, pageToken, { timeoutMs: UPLOAD_TIMEOUT_MS })` (1 bước duy nhất — `createGraphClient` đã hỗ trợ sẵn `FormData` và gắn `access_token`).
- Trả về `{ id: res.id ?? '' }` để lưu `fb_comment_id`.

### 4.2. Quản lý Kho & Gán cấu hình Comment (`PoolsRepository` & `PoolsService`)

- Hỗ trợ `kind = 'comment_image'` (`random` hoặc `sequential`; cấm gắn `linkedLinkPoolId` lên `link` và `comment_image`).
- Cấm thêm/thay/import text thuần (`addItems`, `replaceItems`, `importSequential`) vào kho `comment_image` (trả `400`).
- `addImageItems(poolId, items)`:
  - Kiểm tra kho đích phải có `kind === 'comment_image'`.
  - Kiểm tra mỗi `mediaId` tồn tại trong `media`, `kind === 'image'`, chưa bị xóa (`deletedAt IS NULL`).
  - Với `strategy === 'sequential'`: tự trích `seq = item.seq ?? extractSeqFromFilename(item.filename)`; bắt buộc `seq >= 1` (trả `400` nếu thiếu STT) và bắt trùng `seq` (`409 duplicate_seq`).
  - Với `strategy === 'random'`: đặt `seq = null`.
- `removeItem`, `clearItems`, `remove` (pool): trả về các `mediaId` bị gỡ (qua `DELETE ... RETURNING`) và gọi callback dọn ảnh mồ côi `deleteUnreferencedMedia?(mediaIds)` (tùy chọn trong `deps`, chỉ xóa file vật lý + row `media` khi `media.postId IS NULL AND NOT EXISTS(pool_items) AND NOT EXISTS(post_target_comments)`).
- `getEffectiveCommentConfig(pageId)`:
  - Đọc `effectiveAssignment(pageId, 'comment')` (Page ghi đè Nhóm; Page không có hàng thì lấy Nhóm).
  - Trả về `mode`, `pool`, `commentCount`, `imageMode`, `imagePool`, `imageCount`, `linkedLinkPool`.
- `normalizeAssignment`:
  - Cấm `kind === 'comment_image'` (`400`).
  - Cho `kind === 'comment'`:
    - `mode = null, poolId = null, imageMode = null` trên Page → `DELETE` dòng (kế thừa Nhóm).
    - Nếu `imageMode === 'stt'`: bắt buộc có `imagePoolId` (`kind === 'comment_image'`), và bắt buộc `mode === 'sequential'` + `poolId` (`kind === 'comment'`).
    - Nếu `imageMode === 'folder_named' | 'folder_silent'`: bắt buộc có `imagePoolId` (`kind === 'comment_image'`), `imageCount` (`1..20`, mặc định `1`), tự xóa `poolId = null`, `commentCount = null`.
    - Nếu `imageMode === null`:
      - V1 fallback: nếu `poolId !== null && mode === undefined` thì giữ như `mode = 'random'`.
      - `'none' | 'filename'`: `poolId = null`, `commentCount = null`.
      - `'random'`: bắt buộc `poolId` (`kind === 'comment'`), `commentCount` (`1..20` hoặc `null`).
      - `'sequential'`: bắt buộc `poolId` (`kind === 'comment'`), `commentCount = null`.
- `pickManyFromPool(poolId, count, opts?)` & `peekManyFromPool(poolId, count, rng, opts?)`:
  - Khi `count === null`, lấy tối đa `Math.min(items.length, 50)` phần tử theo vòng `used_round` (không trùng trong 1 lần bốc).
  - Khi `count = N`, lặp bốc quay vòng `N` lần (`used_round` tự xoay đều nên ưu tiên hết các câu chưa dùng trước khi lặp).

### 4.3. Bộ phân giải Comment dùng chung (`resolvePageComments`) & Luồng Posts/Inbox

- Đặt thành module/hàm dùng chung (`comment-resolver.ts` trong `modules/pools/`) nhận `(pageId, context: { baseCaption, sourceFilename?, now?, consume: boolean, rng? })` theo 7 nhánh:
  1. **`folder_silent`**: bốc/peek `imageCount ?? 1` ảnh từ `imagePool` → `[{ text: '', mediaId }]`. Kho ảnh rỗng → `[]` + cảnh báo nhẹ.
  2. **`folder_named`**: bốc/peek `imageCount ?? 1` ảnh từ `imagePool` → `[{ text: imageLabelFromFilename(img.text), mediaId }]`.
  3. **`imageMode === 'stt'`**:
     - Trích `seq = extractSeqFromFilename(sourceFilename)`. Thiếu `seq` → trả `skippedReason: 'missing_seq'`.
     - Lấy câu `seq` từ `commentPool` (bắt buộc khi `mode === 'sequential'`). Thiếu câu `seq` → trả `skippedReason: 'missing_comment_seq'`.
     - Lấy ảnh `seq` từ `imagePool`. Nếu thiếu ảnh `seq`, vẫn giữ comment chữ kèm `warning: 'Thiếu ảnh comment STT <seq>'`.
     - Render Spintax `{caption}`, `{link}` (từ `commentPool.linkedLinkPoolId` hoặc kho `link`, chỉ tiêu thụ khi có `{link}` chưa escape).
  4. **`mode === 'filename'`**: từ `sourceFilename` (nếu có) → `[{ text: commentTextFromFilename(sourceFilename), mediaId: null }]`.
  5. **`mode === 'sequential'` (`imageMode === null`)**: khớp `seq` trong `commentPool`; thiếu STT hoặc thiếu câu `seq` → `skippedReason` (trong `inbox` sẽ chuyển `_bo_qua` + ghi `inbox_recent`, không fallback random).
  6. **`mode === 'random'` (`imageMode === null`)**: bốc `commentCount` câu từ `commentPool`; với mỗi câu thô, kiểm tra `hasUnescapedLinkPlaceholder`, giải `{link}` riêng cho câu đó nếu cần, và gọi `renderSpintax(..., { now, caption: baseCaption, link })`.
  7. **`mode === 'none'` / chưa cấu hình**: trả `[]`.
- **`posts.service.ts` (`preview` & `create`):**
  - `checkMedia`: kiểm tra cả `draft.mediaIds` lẫn mọi `mediaId` trong `draft.comments` và `targets[].renderedComments` (`kind === 'image'`, `postId === null`, `deletedAt === null`; cho phép comment có ảnh kèm trên bài `text`/`link`, không gán `media.postId`).
  - `preview`: thu thập **tất cả** `poolItemIds` đã peek (comment text, link của comment/caption và comment_image) để `create()` gọi `pools.consume(poolItemIds)` đồng bộ.
  - `createWithTargets`: lưu `post_target_comments` trong cùng transaction với `posts` + `post_targets` và đồng bộ `postTargets.renderedComment = renderedComments[0]?.text ?? t.renderedComment ?? null`.
- **`inbox.service.ts`:** kiểm tra điều kiện `comment sequential` / `imageMode === 'stt'` (`extractSeqFromFilename` và tồn tại câu `seq` trong kho) **trước** `moveFile` / `media.insert` / tiêu thụ kho caption/link để tệp không khớp đi thẳng vào `_bo_qua` mà không sinh ảnh mồ côi hay mất lượt `used_round`. Truyền `renderedComments` và `sourceFilename` qua `posts.create`.
- **`targets.service.ts` & `fb-schedule-sync.ts`:**
  - `targets.repository.ts`: nạp batch `post_target_comments` (+ LEFT JOIN `media`) gắn vào `TargetDto.comments`.
  - `cancel`: đánh dấu các dòng `post_target_comments` đang `pending | failed` thành `'cancelled'`.
  - `update` & `fbSync.update`: hỗ trợ cập nhật `comments` (kiểm tra `mediaId` hợp lệ, thay các dòng `pending | failed` trong transaction, đồng bộ `renderedComment` và tính `commentDueAt` dựa trên việc có comment chờ hay `renderedComment`).
  - `freshVariant`: nếu bài có `posts.comments`/`posts.firstComment`, re-roll Spintax tất cả các tầng; nếu không, gọi `resolvePageComments` với `consume: false` và `posts.sourceFilename`.

### 4.4. Giao hàng nhiều comment & Rải bù (`deliverTargetComments`, `publish-target`, `post-due-comment`, `backfill-comment`)

- **Gỡ bug truthiness `renderedComment` ở ảnh-chỉ (`folder_silent`):**
  - `publish-target.ts` (cả Tool mode lẫn FB scheduled `commentDueAt`) và `fb-schedule-sync.ts` kiểm tra theo `(có post_target_comments pending/failed HOẶC renderedComment khác rỗng)`.
  - `post-due-comment.ts`: bỏ check `!t.renderedComment`; chỉ return sớm khi `!t.commentDueAt || !t.fbPostId` hoặc không có cả `pending/failed` comments lẫn `renderedComment`.
- **Hàm dùng chung `deliverTargetComments(deps, target, fbPostId, pageToken)`**:
  - Đọc `post_target_comments` của `target.id` với `status IN ('pending', 'failed')` theo `order_index ASC`.
  - Fallback v1: nếu `post_target_comments` có `0` dòng nhưng `target.renderedComment` khác rỗng, gửi 1 comment qua `postComment` như v1.
  - Gửi tuần tự từng comment (giữa 2 comment liên tiếp nghỉ `commentGapMs` — mặc định `1500ms` qua injectable `sleep`, `0ms` trong unit test).
  - Nếu comment có `mediaId`, kiểm tra `fs.stat(absPath)` **trước** khi gọi `postComment` (vì `readBlob` ném `PublishError` khi thiếu file): nếu tệp không còn trên đĩa và có `text` khác rỗng thì gửi chữ + ghi cảnh báo thiếu ảnh; nếu chỉ có ảnh (`text === ''`) thì đánh dấu `failed`.
  - Claim/cập nhật trạng thái có điều kiện (`WHERE id = ? AND status IN ('pending', 'failed')`) để tránh gửi trùng khi chạy song song hoặc bấm trùng nút backfill.
  - Lỗi Graph → phân loại bằng `classifyGraphError`; cập nhật `status = 'failed'`, `errorCode`, `errorMessage`. Nếu lỗi `rate_limit | token | permission`, dừng các comment còn lại của target đó.
  - Tổng hợp lỗi lên `post_targets.comment_warning` (`null` nếu tất cả đều `posted`, hoặc `"Đã đăng X/Y comment; Z lỗi: ..."`).
- **Lộ trình Worker & Hàng đợi `BACKFILL_COMMENT`:**
  - `publish-target.ts` (Tool mode): sau khi đăng bài (`fbPostId`), gọi `deliverTargetComments`.
  - `post-due-comment.ts` (FB scheduled mode): khi tới `commentDueAt`, gọi `deliverTargetComments` rồi xóa `commentDueAt = null`.
  - `POST /api/targets/backfill-comment` (khai báo trước `/:id/...` trong `targets.routes.ts`) + queue `BACKFILL_COMMENT`:
    - Trong transaction: lọc target `status = 'published' AND fbPostId IS NOT NULL`, `onlyIfEmpty = true` bỏ qua target đã có ít nhất 1 comment `posted`/`pending` (hoặc `renderedComment` cũ chưa lỗi).
    - Với `mode = 'use_page_config'`, gọi `resolvePageComments` (`consume: true`) theo `pageId` và `sourceFilename` (nếu thiếu `sourceFilename` cho `filename`/`sequential`/`stt`, ghi `skippedReasons` cho target đó thay vì lỗi cả mẻ). Với `mode = 'manual'`, kiểm tra mọi `mediaId`, render Spintax từng mẫu trong `body.comments` với `{ caption: target.renderedContent, link }`.
    - Chèn các dòng `post_target_comments` (`status = 'pending'`, `order_index` nối tiếp max hiện có) và đẩy job `BACKFILL_COMMENT` vào `pg-boss` với `startAfter` giãn cách `i * 3s`.
- **Tương thích ngược `deps` cho test v1:** mọi dependency mới thêm vào `createApp`, `createPoolsService`, `createPostsService`, `createTargetsService`, `createPublishTargetHandler`, `createPostDueCommentHandler` đều phải là optional trong interface `deps` để không làm vỡ harness của `app.test.ts`, `pools.routes.test.ts`, v.v.

### 4.5. Dọn dẹp Media (`apps/server/src/modules/media/cleanup.ts`)

- Ảnh gắn vào `pool_items` hoặc `post_target_comments` có `media.postId = null`, không bị job dọn ảnh bài đăng xóa nhầm.
- Dọn ảnh mồ côi an toàn (`orphanCandidates?(before: Date)` tùy chọn trên `CleanupRepo`): chỉ xét `media.postId IS NULL AND NOT EXISTS(pool_items) AND NOT EXISTS(post_target_comments) AND createdAt < before`, **bắt buộc dùng thời gian tối thiểu 24 giờ** (`Math.max(days * DAY_MS, 24 * 60 * 60_000)`) — không bao giờ dùng `days = 0` trong `runNow()` (`"Dọn ngay"`) để không xóa nhầm ảnh người dùng vừa upload trong lúc soạn bài hoặc tạo Kho Ảnh Comment.

---

## 5. API Routes Mới & Cập nhật (`apps/server/src/modules/`)

- `POST /api/pools/:id/image-items`: thêm danh sách `{ mediaId, filename, seq? }` vào Kho Ảnh Comment (chấp nhận cả batch upload từ web sau khi đã `POST /api/media?purpose=image`).
- `GET /api/pools/:id/items`: gắn thêm `mediaUrl` (`/api/media/:mediaId/file`) cho item có `mediaId`.
- `GET /api/targets` & `GET /api/pages/:id/pool-summary`: trả thêm `comments` (danh sách comment của từng target trong Queue) và thông số Comment Config (`commentMode`, `commentCount`, `imageMode`, `imagePoolName`, `imageCount`).
- `PATCH /api/targets/:id` & `GET /api/targets/:id/variant`: hỗ trợ sửa nhiều comment + ảnh kèm, và nút `Chọn lại biến thể` sinh lại cả mảng `renderedComments` theo Comment Config / `posts.firstComment`.
- `POST /api/targets/backfill-comment` (khai báo trước các route `/:id/...` trong `targets.routes.ts`): nhận `backfillCommentsBody`, trả `{ queued, skipped, skippedReasons, targetIds }`.

---

## 6. Giao diện Web (`apps/web`)

1. **`Kho Nội Dung` (`apps/web/src/routes/kho-noi-dung.tsx`, `PoolList.tsx`, `PoolItemsEditor.tsx`, `PoolAssign.tsx`, `BulkContentConfigModal.tsx`):**
   - Thêm loại thứ 4 **`Ảnh Comment`** (`kind = 'comment_image'`).
   - `PoolItemsEditor`: khi xem Kho Ảnh Comment, hiển thị trình upload nhiều ảnh (progress + batch upload), lưới/bảng thumbnail kèm tên tệp, badge `STT N` (khi kho ở chế độ `sequential`), xóa từng ảnh / xóa sạch.
   - `PoolAssign` & `BulkContentConfigModal` (chỉ lặp qua `ASSIGNABLE_POOL_KINDS`, tab `Ảnh Comment` hiện hướng dẫn sang tab `Comment`):
     - Chọn chế độ chữ (`inherit`, `none`, `filename`, `random`, `sequential`), ô `Số comment/bài` + checkbox `Rải hết toàn bộ kho`.
     - Khối chọn `Ảnh kèm comment` (`Không kèm ảnh`, `Khớp STT`, `Comment = tên file ảnh`, `Chỉ comment ảnh`) + chọn Kho Ảnh Comment + `Số ảnh/bài`, tự động khóa phần chữ theo đúng quy tắc LoHa khi chọn `stt`, `folder_named` hoặc `folder_silent`.
2. **Soạn bài (`ComposerForm.tsx`, `PoolNote.tsx`, `SchedulePreviewTable.tsx`):**
   - Cho phép nhập **danh sách bình luận thủ công** (thêm/xóa tầng comment, mỗi tầng chọn kèm 1 ảnh upload qua `/api/media?purpose=image`) thay cho chỉ 1 ô input.
   - `PoolNote` hiển thị chi tiết chế độ comment của từng trang (`5 comment/bài`, `Ảnh: folder_named (2 ảnh)`, ...).
   - `SchedulePreviewTable` hiển thị số lượng comment dự kiến & xem nhanh nội dung/ảnh comment trong bảng xem trước.
3. **Hàng đợi (`hang-doi.tsx`, `QueueTable.tsx`, `EditTargetModal.tsx`, `BackfillCommentModal.tsx`):**
   - `QueueTable`: hỗ trợ chọn nhiều hàng (gồm cả hàng `published` có `fbPostId`) và bấm **`Rải bù comment`** mở `BackfillCommentModal` (chế độ *Dùng cấu hình Comment của trang* hoặc *Nhập thủ công nhiều tầng + ảnh*, kèm checkbox *Chỉ rải bài chưa có comment*); hiển thị badge tiến độ comment (`2/2 đã comment`, cảnh báo lỗi chi tiết).
   - `EditTargetModal`: liệt kê từng comment theo thứ tự kèm thumbnail ảnh & trạng thái (`pending`/`posted`/`failed`), cho phép thêm/sửa/xóa các comment đang chờ.
