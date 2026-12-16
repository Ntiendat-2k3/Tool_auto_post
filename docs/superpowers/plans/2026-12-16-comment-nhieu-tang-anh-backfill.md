# Plan Đợt 2: Comment Nhiều Tầng, Ảnh Kèm Comment & Rải Bù Comment (`backfill-comment`)

**Spec tham chiếu:** [2026-12-16-comment-nhieu-tang-anh-backfill-design.md](file:///d:/Tool_auto_post/docs/superpowers/specs/2026-12-16-comment-nhieu-tang-anh-backfill-design.md)
**Ngăn xếp:** TypeScript (`packages/shared`, `apps/server` Hono/Drizzle/pg-boss, `apps/web` React/Ant Design/TanStack Query/Router), PostgreSQL, Vitest + Biome.

## Global Constraints
- Các hàm thuần trong `packages/shared` không dùng `node:*` (`node:path`, `node:fs`), DB hay biến môi trường.
- Giữ tương thích ngược v1 & Đợt 1: `post_targets.rendered_comment` vẫn được đồng bộ bằng text của comment #0; mọi dependency mới trên `createApp`, `createPoolsService`, `createPostsService`, `createTargetsService`, `createPublishTargetHandler`, `createPostDueCommentHandler`, `CleanupRepo` đều là optional để harness test cũ không vỡ.
- Không cho phép gán `kind = 'comment_image'` trực tiếp vào `pool_assignments` (`400`), và không cho phép thêm/import/nhân bản text thuần vào kho `comment_image` (`400`).
- Ảnh comment (`pool_items.media_id` và `post_target_comments.media_id`) giữ `media.post_id = null`; dọn ảnh mồ côi bắt buộc giữ tối thiểu 24 giờ (`Math.max(days * DAY_MS, 24 * 60 * 60_000)`), không bao giờ xóa với `days = 0` trong `runNow()`.
- Không dùng truthiness của `renderedComment` để bỏ qua comment khi có ảnh (`folder_silent`): mọi kiểm tra lập lịch/gửi comment xét `(có pending/failed post_target_comments HOẶC renderedComment khác rỗng)`.
- Chế độ `comment sequential` hoặc `imageMode === 'stt'` ở `inbox.service.ts` phải kiểm tra STT đầu tên tệp và sự tồn tại câu trong `Comment Pool` **trước** `moveFile`/`media.insert`/tiêu thụ kho khác; thiếu thì chuyển `_bo_qua` + ghi `inbox_recent`, không fallback random.
- Không chép code hay asset từ `_reference/`.
- Mọi task kết thúc với unit/DB/route/UI test pass, `pnpm typecheck` (`0` errors) và `pnpm exec biome check packages apps` (`0` errors).

## Review Focus
- **Không cho phép gán hoặc trộn `comment_image` vào kho chữ/link:** `POOL_KIND_LABEL`, `KIND_HINT`, `PoolAssign`, `BulkContentConfigModal` tách riêng `ASSIGNABLE_POOL_KINDS`, `assignmentModeSchema` chấp nhận `'none'`, và `normalizeAssignment` kiểm tra chéo đầy đủ. *(Kiểm tra ở Task 1, 3, 8)*
- **Ảnh không chữ (`folder_silent`) không bị rớt trong `publish-target` / `post-due-comment` / `fb-schedule-sync`:** bỏ gate `!t.renderedComment` và kiểm tra file ảnh tồn tại trước khi gọi `readBlob` (lỗi missing image fallback an toàn). *(Kiểm tra ở Task 5, 7)*
- **Bảo toàn vòng `used_round` và an toàn dọn đĩa:** `posts.service.preview` thu thập đủ tất cả `comment`, `link`, và `comment_image` `poolItemIds`; `deleteUnreferencedMedia` chỉ xóa ảnh khi không còn cả `pool_items` lẫn `post_target_comments` tham chiếu; `orphanCandidates` giữ trần tối thiểu 24h. *(Kiểm tra ở Task 3, 4, 6)*
- **Claim/gửi `post_target_comments` nguyên tử & Backfill không gửi trùng:** dùng transaction cho `onlyIfEmpty` + insert `pending` rows và cập nhật `WHERE id = ? AND status IN ('pending', 'failed')` trong `deliverTargetComments`. *(Kiểm tra ở Task 5, 7)*

---

### Task 1: Shared Schemas & Pure Filename/Comment Helpers (`packages/shared`)

**Files:**
- Modify: `packages/shared/src/pools/pool.schema.ts`
- Modify: `packages/shared/src/pools/link-format.ts`
- Modify: `packages/shared/src/pools/link-format.test.ts`
- Modify: `packages/shared/src/posts/post.enums.ts`
- Modify: `packages/shared/src/posts/post.schema.ts`
- Modify: `packages/shared/src/posts/post.schema.test.ts`
- Modify: `packages/shared/src/index.ts`

**Interfaces:**
- `POOL_KINDS = ['caption', 'comment', 'link', 'comment_image']`, `ASSIGNABLE_POOL_KINDS = ['caption', 'comment', 'link']` (`AssignablePoolKind`).
- `COMMENT_MODES = ['filename', 'random', 'sequential', 'none']` (`CommentMode`), `COMMENT_IMAGE_MODES = ['stt', 'folder_named', 'folder_silent']` (`CommentImageMode`), `assignmentModeSchema` (`CONTENT_MODES` ∪ `COMMENT_MODES`).
- Mở rộng `poolItemDto` (`mediaId?`, `mediaUrl?`), `poolAssignmentDto` / `assignBody` / `assignBulkBody` (`commentCount?`, `imageMode?`, `imagePoolId?`, `imageCount?`), `poolSummarySchema` (`commentMode?`, `commentCount?`, `imageMode?`, `imagePoolName?`, `imageCount?`), thêm `addImagePoolItemsBody`.
- Trong `post.enums.ts` & `post.schema.ts`: `COMMENT_STATUSES = ['pending', 'posted', 'failed', 'cancelled']`, `commentDraftItemSchema`, `targetCommentDto`, mở rộng `postDraftSchema` (`comments?`), `plannedTargetSchema` (`renderedComments?`), `targetDto` (`comments?`), `updateTargetSchema` (`comments?`), thêm `backfillCommentsBody`.
- Trong `link-format.ts`: tách `captionFromFilename(rawName, rules = [])` thuần browser-safe (không `node:path`), thêm `commentTextFromFilename(rawName, rules = [])` và `imageLabelFromFilename(rawName)`, re-export qua `packages/shared/src/index.ts`.

**TDD Steps:**
1. Viết failing unit tests trong `link-format.test.ts` (Unix/Windows path, file không đuôi, dotfile, bỏ `#hashtag` ở `commentTextFromFilename`, giữ URL khi khôi phục link, `imageLabelFromFilename`) và `post.schema.test.ts` / `pool.schema` tests (`'comment_image'`, `ASSIGNABLE_POOL_KINDS`, `assignmentModeSchema` với `'none'`, `backfillCommentsBody` validation khi `mode === 'manual'` rỗng).
2. Chạy `pnpm exec vitest run --project @tap/shared` xác nhận fail.
3. Implement minimal schemas + helpers và export từ `packages/shared/src/index.ts`.
4. Chạy `pnpm exec vitest run --project @tap/shared`, `pnpm typecheck`, `pnpm exec biome check packages apps` đến khi xanh; commit.

---

### Task 2: Drizzle Schema & Migration `0006` (`posts`, `pool_items`, `pool_assignments`, `post_target_comments`)

**Files:**
- Create: `apps/server/src/db/schema/post-target-comments.ts`
- Modify: `apps/server/src/db/schema/posts.ts`
- Modify: `apps/server/src/db/schema/pool-items.ts`
- Modify: `apps/server/src/db/schema/pool-assignments.ts`
- Modify: `apps/server/src/db/schema/index.ts`
- Create: `apps/server/src/db/migrations/0006_*.sql` (+ `meta/0006_snapshot.json`, `meta/_journal.json`)
- Modify: `apps/server/src/modules/pools/pools.repository.db.test.ts`

**Interfaces:**
- `posts`: `comments` (`jsonb`), `sourceFilename` (`text`).
- `pool_items`: `mediaId` (`uuid` FK → `media.id` `ON DELETE SET NULL`), index `pool_items_media_idx`.
- `pool_assignments`: `commentCount` (`integer`), `imageMode` (`text`), `imagePoolId` (`uuid` FK → `content_pools.id` `ON DELETE SET NULL`), `imageCount` (`integer`).
- `post_target_comments`: `id`, `targetId` (FK `post_targets` `ON DELETE CASCADE`), `orderIndex`, `text`, `mediaId` (FK `media` `ON DELETE SET NULL`), `status`, `fbCommentId`, `postedAt`, `errorCode`, `errorMessage`, `createdAt`, `updatedAt`, indexes `(targetId, orderIndex)` và `(mediaId)`.

**TDD & Migration Steps:**
1. Cập nhật schema Drizzle, chạy `pnpm --filter server db:generate` tạo `0006_*.sql`.
2. Bổ sung vào cuối `0006_*.sql` 2 khối backfill idempotent:
   - `UPDATE pool_assignments SET mode = 'random' WHERE kind = 'comment' AND pool_id IS NOT NULL AND mode IS NULL;`
   - `INSERT INTO post_target_comments (target_id, order_index, text, status, posted_at) SELECT ... FROM post_targets WHERE rendered_comment IS NOT NULL AND rendered_comment <> '' AND NOT EXISTS (SELECT 1 FROM post_target_comments c WHERE c.target_id = post_targets.id);` (map `published + comment_due_at IS NULL + comment_warning IS NULL -> 'posted'`, `published + comment_warning IS NOT NULL -> 'failed'`, `cancelled -> 'cancelled'`, còn lại `'pending'`).
3. Chạy `pnpm --filter server db:migrate` và `pnpm --filter server exec drizzle-kit check`.
4. Thêm Postgres DB tests trong `pools.repository.db.test.ts` kiểm tra cột mới, xóa `media` đặt `pool_items.media_id = NULL`, xóa `comment_image` pool đặt `pool_assignments.image_pool_id = NULL`, cascade xóa `post_target_comments` khi xóa `post_targets`.
5. Chạy `pnpm --filter server exec vitest run src/modules/pools/pools.repository.db.test.ts`, `pnpm typecheck`, `pnpm exec biome check packages apps`; commit.

---

### Task 3: `PoolsRepository`, `PoolsService` & `comment-resolver.ts`

**Files:**
- Create: `apps/server/src/modules/pools/comment-resolver.ts`
- Create: `apps/server/src/modules/pools/comment-resolver.test.ts`
- Modify: `apps/server/src/modules/pools/pools.repository.ts`
- Modify: `apps/server/src/modules/pools/pools.service.ts`
- Modify: `apps/server/src/modules/pools/pools.service.test.ts`
- Modify: `apps/server/src/modules/pools/pools.repository.db.test.ts`

**Interfaces:**
- `PoolsRepository`:
  - `listItems` / `getItemBySeq`: join hoặc chọn đủ `mediaId` + `path` (nếu cần), hỗ trợ `insertImageItems`, `importSequential` chỉ nhận text, `removeItem`/`clearItems`/`remove` trả về danh sách `mediaId` bị gỡ (qua `RETURNING mediaId`).
  - `applyAssignment`: lưu thêm `commentCount`, `imageMode`, `imagePoolId`, `imageCount` (vẫn `DELETE` khi Page chọn `inherit`).
- `PoolsService`:
  - Chặn `linkedLinkPoolId`, `addItems`, `replaceItems`, `importSequential` trên `kind === 'comment_image'` (`400`).
  - Thêm `addImageItems(poolId, items, checkMedia?)`, `getEffectiveCommentConfig(pageId)`, `pickManyFromPool(poolId, count, opts?)`, `peekManyFromPool(poolId, count, rng, opts?)`, mở rộng `summaryForPage` trả `commentMode`, `commentCount`, `imageMode`, `imagePoolName`, `imageCount`.
  - Gọi optional `deleteUnreferencedMedia?(mediaIds)` sau `removeItem`/`clearItems`/`remove`.
  - `normalizeAssignment`: cấm `kind === 'comment_image'` (`400`), chuẩn hóa & kiểm tra chéo đầy đủ cho `kind === 'comment'` (`none`, `filename`, `random`, `sequential`, `imageMode: 'stt' | 'folder_named' | 'folder_silent'`, v1 compatibility).
- `resolvePageComments(deps, pageId, context)`: 7 nhánh theo đúng mục 4.3 của Spec, hỗ trợ cả `consume: true` (inbox/backfill) lẫn `consume: false` (preview/variant, gom đủ `poolItemIds`).

**TDD Steps:**
1. Viết failing unit & DB tests cho: `comment_image` guards, `addImageItems` (auto `extractSeqFromFilename`, `409 duplicate_seq`), `normalizeAssignment` (`inherit` delete, `stt` requires sequential + imagePool, `folder_named`/`folder_silent` clears `poolId`, rejecting `comment_image` assignment), `pickManyFromPool` (`count = null` & `N`), và đủ 7 nhánh của `comment-resolver.test.ts` (bao gồm `stt` thiếu STT -> `skippedReason`, thiếu ảnh -> warning).
2. Quan sát fail, implement repo + service + resolver cleanly.
3. Chạy `vitest` (`pools.service.test.ts`, `pools.repository.db.test.ts`, `comment-resolver.test.ts`), `pnpm typecheck`, `pnpm exec biome check packages apps`; commit.

---

### Task 4: `Media Cleanup` An Toàn, Callback Dọn Ảnh & `PoolsRoutes`

**Files:**
- Modify: `apps/server/src/modules/media/cleanup.ts`
- Modify: `apps/server/src/modules/media/cleanup.test.ts`
- Modify: `apps/server/src/modules/pools/pools.routes.ts`
- Modify: `apps/server/src/modules/pools/pools.routes.test.ts`
- Modify: `apps/server/src/container.ts`
- Modify: `apps/server/src/index.ts`
- Modify: `apps/server/src/app.ts`

**Interfaces:**
- `CleanupRepo` bổ sung optional `orphanCandidates?(before: Date)` và `purgeMediaRecord?(id: string)`; `cleanup.ts` áp dụng `orphanBefore = new Date(now.getTime() - Math.max(days * DAY_MS, 24 * 60 * 60_000))` cho cả `run(days)` và `runNow()`.
- `container.ts`: thêm helper `deleteUnreferencedMedia(mediaIds)` (chỉ xóa tệp vật lý trong `MEDIA_DIR` và xóa row `media` nếu `postId IS NULL AND NOT EXISTS(pool_items) AND NOT EXISTS(post_target_comments)`), gắn vào `pools` service và wire `orphanCandidates` trong `cleanup` repo.
- `pools.routes.ts`: thêm `POST /api/pools/:id/image-items` (`addImagePoolItemsBody`), gắn `mediaUrl: item.mediaId ? \`/api/media/${item.mediaId}/file\` : null` trong `GET /api/pools/:id/items`, chấp nhận các trường Comment Config mới ở `PUT /assign` & `PUT /assign-bulk`.

**TDD Steps:**
1. Viết failing tests trong `cleanup.test.ts` (`runNow()` không bao giờ xóa ảnh mồ côi dưới 24h; ảnh mồ côi >= 24h mới bị xóa) và `pools.routes.test.ts` (`POST /:id/image-items`, `GET /:id/items` trả `mediaUrl`, `PUT /assign` nhận `imageMode` / `commentCount`).
2. Quan sát fail, implement, verify route + cleanup tests + `app.test.ts`, `typecheck`, `biome check`; commit.

---

### Task 5: Facebook `postComment` Kèm Ảnh & `deliverTargetComments` Dùng Chung

**Files:**
- Create: `apps/server/src/modules/posts/target-comments.repository.ts`
- Create: `apps/server/src/jobs/deliver-comments.ts`
- Create: `apps/server/src/jobs/deliver-comments.test.ts`
- Modify: `apps/server/src/modules/facebook/publishers/post-comment.ts`
- Modify: `apps/server/src/modules/facebook/publishers/post-comment.test.ts`
- Modify: `apps/server/src/jobs/publish-target.ts`
- Modify: `apps/server/src/jobs/publish-target.test.ts`
- Modify: `apps/server/src/jobs/post-due-comment.ts`
- Modify: `apps/server/src/jobs/post-due-comment.test.ts`

**Interfaces:**
- `postComment(graph, objectId, pageToken, input: string | { message?: string; mediaPath?: string }): Promise<{ id: string }>` (FormData `source`, `timeoutMs: UPLOAD_TIMEOUT_MS`, bỏ `message` khi rỗng, throw sớm nếu cả hai rỗng).
- `TargetCommentsRepository`: `listForTarget(targetId)`, `listForTargets(targetIds)`, `insertMany(rows)`, `replacePending(targetId, rows)`, `cancelPending(targetId)`, `claimAndMark(commentId, expectedStatuses, patch)`, `maxOrderIndex(targetId)`.
- `deliverTargetComments(deps, { targetId, pageId, fbPostId, pageToken, legacyRenderedComment })`: đọc `pending/failed` (fallback v1 nếu 0 dòng và `legacyRenderedComment`), `stat` file trước khi upload, `sleep(commentGapMs)` giữa các comment, claim nguyên tử, dừng sớm khi `rate_limit | token | permission`, cập nhật `commentWarning`.
- `publish-target.ts` & `post-due-comment.ts`: xóa bỏ điều kiện khóa `!t.renderedComment` khi tồn tại comment chờ trong `post_target_comments` (nhưng giữ optional `targetComments` deps để mock test v1 chạy nguyên vẹn).

**TDD Steps:**
1. Viết failing unit tests cho `post-comment.test.ts` (text, image + text, image-only silent, empty guard), `deliver-comments.test.ts` (multi-comment + delay, missing image fallback với text vs silent, partial fail stopping on `rate_limit`, v1 fallback), và `publish-target.test.ts` / `post-due-comment.test.ts` (target chỉ có ảnh comment vẫn chạy `deliverTargetComments` và đặt `commentDueAt`!).
2. Implement, chạy `vitest` các file liên quan + toàn bộ server, `typecheck`, `biome check`; commit.

---

### Task 6: Tích hợp `PostsRepository`, `PostsService` & `InboxService`

**Files:**
- Modify: `apps/server/src/modules/posts/posts.repository.ts`
- Modify: `apps/server/src/modules/posts/posts.service.ts`
- Modify: `apps/server/src/modules/posts/posts.service.test.ts`
- Modify: `apps/server/src/modules/posts/publish.repository.db.test.ts`
- Modify: `apps/server/src/modules/inbox/inbox.service.ts`
- Modify: `apps/server/src/modules/inbox/inbox.service.test.ts`
- Modify: `apps/server/src/container.ts` (nếu cần truyền `resolvePageComments` / `commentResolver`)

**Interfaces:**
- `PostsRepository.createWithTargets`: lưu `posts.comments`, `posts.sourceFilename`, chèn `post_target_comments` từ `renderedComments` (hoặc `renderedComment` fallback), giữ `post_targets.rendered_comment = renderedComments[0]?.text ?? renderedComment ?? null`.
- `PostsService`:
  - `checkMedia`: kiểm tra cả `draft.comments[].mediaId` và `targets[].renderedComments[].mediaId` (`kind === 'image'`, `postId === null`, `deletedAt === null`), không gán `media.postId` cho ảnh comment.
  - `preview`: hỗ trợ `draft.comments` nhiều tầng (+ `firstComment` v1) và fallback `resolvePageComments` (`consume: false`) — gom **tất cả** `poolItemIds` (comment text, link của từng comment, comment_image) để `create()` tiêu thụ đủ.
- `InboxService`: import `captionFromFilename` từ `@tap/shared`; kiểm tra điều kiện `comment sequential` / `imageMode === 'stt'` **trước** `moveFile`/`media.insert`/tiêu thụ kho caption/link (`skip` -> `_bo_qua` + `inbox_recent`); gọi `resolvePageComments` (`consume: true`) và truyền `renderedComments` + `sourceFilename` vào `posts.create`.

**TDD Steps:**
1. Viết failing tests trong `posts.service.test.ts` (manual multi-comment + image, auto resolve multi-comment `random` + `{link}`, tiêu thụ đủ `poolItemIds`), `publish.repository.db.test.ts` (ghi & đọc `post_target_comments` trong DB), và `inbox.service.test.ts` (`sequential`/`stt` thiếu STT hoặc thiếu câu -> `_bo_qua` trước khi move file/tiêu thụ caption, `folder_named` & `folder_silent`).
2. Implement, verify tests + server suite + `typecheck` + `biome check`; commit.

---

### Task 7: `TargetsRepository`, `TargetsService`, `fb-schedule-sync`, `BACKFILL_COMMENT` & `TargetsRoutes`

**Files:**
- Create: `apps/server/src/jobs/backfill-comment.ts`
- Create: `apps/server/src/jobs/backfill-comment.test.ts`
- Create: `apps/server/src/modules/posts/targets.routes.test.ts`
- Modify: `apps/server/src/jobs/queues.ts`
- Modify: `apps/server/src/jobs/queues.test.ts`
- Modify: `apps/server/src/worker.ts`
- Modify: `apps/server/src/modules/posts/targets.repository.ts`
- Modify: `apps/server/src/modules/posts/targets.service.ts`
- Modify: `apps/server/src/modules/posts/targets.service.test.ts`
- Modify: `apps/server/src/modules/posts/fb-schedule-sync.ts`
- Modify: `apps/server/src/modules/posts/fb-schedule-sync.test.ts`
- Modify: `apps/server/src/modules/posts/targets.routes.ts`
- Modify: `apps/server/src/container.ts`
- Modify: `apps/server/src/app.ts`
- Modify: `apps/server/src/index.ts`

**Interfaces:**
- `queues.ts`: `BACKFILL_COMMENT = 'backfill-comment'`, `BackfillCommentJob = { targetId: string }`, `enqueueBackfillComment(boss, targetId, at)`.
- `targets.repository.ts`: batch-load `comments` (+ `mediaUrl`) gắn lên `TargetDto` trong `list`, `get`, `upcoming`, `recentPublished`.
- `targets.service.ts` & `fb-schedule-sync.ts`:
  - `cancel`: đánh dấu `pending/failed` comments thành `'cancelled'`.
  - `update`: hỗ trợ `comments` mới (`replacePending` + đồng bộ `renderedComment`), recompute `commentDueAt` khi `status === 'scheduled_on_fb'` kể cả cho ảnh-chỉ.
  - `freshVariant`: re-roll `posts.comments` hoặc gọi `resolvePageComments(..., { sourceFilename, consume: false })`, trả `renderedComments`.
  - `backfillComments(input)`: trong transaction kiểm tra `published & fbPostId IS NOT NULL`, `onlyIfEmpty`, giải comment theo `use_page_config` hoặc `manual` (`renderSpintax`), chèn `post_target_comments` (`pending`) và enqueue `enqueueBackfillComment` giãn cách `i * 3s`.
- `targets.routes.ts`: khai báo `POST /backfill-comment` **trước** `/:id/...`, trả `{ queued, skipped, skippedReasons, targetIds }`.
- `worker.ts`: đăng ký worker `BACKFILL_COMMENT` và truyền `resolveMediaPath` + `targetComments` cho `publish-target`, `post-due-comment`, `backfill-comment`.

**TDD Steps:**
1. Viết failing tests cho `queues.test.ts`, `backfill-comment.test.ts`, `targets.service.test.ts`, `fb-schedule-sync.test.ts`, và `targets.routes.test.ts`.
2. Implement, verify full server test suite (`--maxWorkers=2`), `typecheck`, `biome check`; commit.

---

### Task 8: Web API Client & Giao diện `Kho Nội Dung` (`Ảnh Comment`, `Comment Config`, `BulkModal`)

**Files:**
- Create: `apps/web/src/features/pools/ui/CommentImageItemsEditor.tsx`
- Modify: `apps/web/src/features/pools/pools.api.ts`
- Modify: `apps/web/src/features/pools/ui/PoolList.tsx`
- Modify: `apps/web/src/features/pools/ui/PoolList.test.tsx`
- Modify: `apps/web/src/features/pools/ui/PoolItemsEditor.tsx`
- Modify: `apps/web/src/features/pools/ui/PoolItemsEditor.test.tsx`
- Modify: `apps/web/src/features/pools/ui/PoolAssign.tsx`
- Modify: `apps/web/src/features/pools/ui/PoolAssign.test.tsx`
- Modify: `apps/web/src/features/pools/ui/BulkContentConfigModal.tsx`
- Modify: `apps/web/src/routes/kho-noi-dung.tsx`

**Interfaces:**
- `pools.api.ts`: thêm label/option cho `'comment_image'`, API `useAddImagePoolItems()` (`POST /api/pools/:id/image-items`) + upload qua `/api/media?purpose=image`, cập nhật `PoolAssignPayload` với `commentCount`, `imageMode`, `imagePoolId`, `imageCount`.
- `kho-noi-dung.tsx` & `PoolList.tsx`: thêm tab/loại `Ảnh Comment`, hướng dẫn bên phải khi đang xem `Ảnh Comment` trỏ về tab `Comment` thay vì render `PoolAssign`.
- `CommentImageItemsEditor.tsx` & `PoolItemsEditor.tsx`: giao diện upload nhiều ảnh, xem lưới thumbnail + tên tệp + `STT N` (khi `sequential`), xóa từng ảnh/xóa sạch.
- `PoolAssign.tsx` & `BulkContentConfigModal.tsx`: lặp qua `ASSIGNABLE_POOL_KINDS`; ở tab `Comment`, hỗ trợ đầy đủ 5 chế độ chữ + `commentCount` + checkbox *Rải hết kho*, cộng thêm khối `Ảnh kèm comment` (`null`, `stt`, `folder_named`, `folder_silent`) + chọn Kho Ảnh Comment + `imageCount`, tự khóa chữ khi chọn `stt`/`folder_named`/`folder_silent`.

**TDD Steps:**
1. Viết failing UI tests trong `PoolList.test.tsx`, `PoolItemsEditor.test.tsx`, `PoolAssign.test.tsx` (test `comment_image` render, multi-image upload mock, khóa chế độ chữ khi chọn `stt` / `folder_named` / `folder_silent`, `commentCount` + checkbox rải hết kho).
2. Implement cleanly, chạy `pnpm exec vitest run --project web`, `pnpm typecheck`, `pnpm exec biome check packages apps`; commit.

---

### Task 9: Web Composer Nhiều Tầng + Hàng đợi `Backfill Comment` + Verification Tổng

**Files:**
- Create: `apps/web/src/features/queue/ui/BackfillCommentModal.tsx`
- Create: `apps/web/src/features/queue/ui/BackfillCommentModal.test.tsx`
- Modify: `apps/web/src/features/composer/composer.api.ts`
- Modify: `apps/web/src/features/composer/ui/ComposerForm.tsx`
- Modify: `apps/web/src/features/composer/ui/ComposerForm.test.tsx`
- Modify: `apps/web/src/features/composer/ui/PoolNote.tsx`
- Modify: `apps/web/src/features/composer/ui/SchedulePreviewTable.tsx`
- Modify: `apps/web/src/features/queue/queue.api.ts`
- Modify: `apps/web/src/features/queue/ui/QueueTable.tsx`
- Modify: `apps/web/src/features/queue/ui/EditTargetModal.tsx`
- Modify: `apps/web/src/routes/hang-doi.tsx`

**Interfaces:**
- `ComposerForm.tsx`: nhập nhiều tầng comment thủ công (+ thêm/xóa tầng, mỗi tầng tùy chọn upload/gỡ 1 ảnh qua `/api/media?purpose=image`), gửi `comments` trong draft; `PoolNote.tsx` thu hẹp `AssignablePoolKind` & hiện `commentMode`, `commentCount`, `imageMode`, `imagePoolName`, `imageCount`; `SchedulePreviewTable.tsx` hiện badge số lượng comment & ảnh kèm.
- `queue.api.ts`, `QueueTable.tsx`, `EditTargetModal.tsx`, `BackfillCommentModal.tsx`, `hang-doi.tsx`:
  - Chọn nhiều dòng (kể cả `published` có `fbPostId`) → nút **`Rải bù comment`** → `BackfillCommentModal` (`use_page_config` vs `manual` nhiều tầng + ảnh + `onlyIfEmpty`).
  - `QueueTable` hiển thị tiến độ comment (`2/2`, cảnh báo lỗi) và `EditTargetModal` xem/sửa danh sách nhiều comment + thumbnail ảnh kèm.

**TDD Steps:**
1. Viết failing UI tests trong `ComposerForm.test.tsx` (thêm nhiều tầng comment + ảnh, `PoolNote` hiển thị comment config) và `BackfillCommentModal.test.tsx` (gửi payload `use_page_config` và `manual` kèm ảnh).
2. Implement, chạy full verification toàn monorepo:
   - `pnpm exec vitest run --maxWorkers=2`
   - `pnpm typecheck`
   - `pnpm exec biome check packages apps`
   - `pnpm --filter server exec drizzle-kit check`
3. Commit sạch (không commit `.superpowers/`).
