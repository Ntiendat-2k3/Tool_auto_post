# Bỏ nhóm trang (Giai đoạn 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Xoá hoàn toàn tính năng nhóm trang mà mọi trang giữ nguyên quy tắc hẹn lịch và kho nội dung hiệu lực.

**Architecture:** Một migration dữ liệu viết tay chép cài đặt của nhóm xuống từng trang, rồi gỡ code dùng nhóm theo từng khu (quy tắc+kho, inbox, bio+hàng đợi, web), cuối cùng một migration sinh tự động xoá cột/bảng. Hiệu lực chỉ còn hai mức: trang → mặc định chung.

**Tech Stack:** pnpm monorepo · server Hono + Drizzle (Postgres) + pg-boss · web React · `@tap/shared` zod · vitest · biome.

**Spec:** `docs/superpowers/specs/2026-12-19-lich-tu-nhien-xoay-vong-admin-design.md` (mục 5)

## Global Constraints

- Không trang nào đổi quy tắc hiệu lực hay kho hiệu lực (mỗi `kind`) sau migration.
- Migration dữ liệu (0015) chạy **trước** migration xoá cột/bảng (0016).
- Test: chỉ happy-path (yêu cầu của người dùng); kiểm tra migration bằng so sánh ảnh chụp SQL ở Task 7, không viết test DB cho migration.
- `VIDEO_GROUPS` / `VideoGroup` (lọc trạng thái video) và các component `ChoiceGroup`, `Radio.Group`, `Checkbox.Group` **không** liên quan — giữ nguyên.
- Mỗi task kết thúc bằng `pnpm typecheck` và test của khu đó xanh.

## Review Focus

1. Trang có quy tắc riêng **đang tắt** (`enabled=false`) trong nhóm có quy tắc bật: trước dùng quy tắc nhóm, sau migration phải vẫn dùng đúng quy tắc đó (Task 1 ghi đè dòng tắt).
2. Trang có dòng gán kho riêng với `pool_id = null` (kiểu "dùng tên file"): giữ nguyên, không bị gán của nhóm đè (Task 1 `ON CONFLICT DO NOTHING`).
3. Thư mục `group_*` còn sót trong inbox: file không bị đụng, `recent` ghi lý do rõ ràng (Task 3 test).
4. Lô bio cũ `scope='group'`: vẫn hiện được trong lịch sử sau khi bỏ giá trị `group` khỏi enum (Task 1 đổi sang `pages`).
5. Bài inbox đang `processing` có `video_imports.group_id`: sau khi bỏ cột, lần nhận tiếp không lỗi (Task 3 bỏ `groupId` khỏi claim).

---

### Task 1: Migration dữ liệu chép cài đặt nhóm xuống trang

**Files:**
- Create: `apps/server/src/db/migrations/0015_bo_nhom_trang_du_lieu.sql` (qua `drizzle-kit generate --custom`, tự thêm dòng vào `meta/_journal.json`)
- Create: `docs/superpowers/plans/snapshots/effective-before.sql`, `effective-after.sql`

**Interfaces:**
- Produces: sau 0015, không còn dòng `owner_type='group'` ở `schedule_rules`, `pool_assignments`; không còn `bio_batches.scope='group'`.

- [ ] **Step 1: Tạo file migration rỗng**

Run: `pnpm --filter server exec drizzle-kit generate --custom --name=bo_nhom_trang_du_lieu`
Expected: file `0015_bo_nhom_trang_du_lieu.sql` rỗng và `_journal.json` có entry idx 15.

- [ ] **Step 2: Viết SQL (theo thứ tự, ngăn cách bằng `--> statement-breakpoint` như các migration khác)**

1. Quy tắc: với mỗi trang có `group_id` mà nhóm có dòng `schedule_rules` **`enabled=true`**: chèn dòng `('page', page_id, group.rule, true)`; `ON CONFLICT (owner_type, owner_id) DO UPDATE SET rule = EXCLUDED.rule, enabled = true, updated_at = now() WHERE schedule_rules.enabled = false`. (Trang có dòng riêng đang bật thì giữ nguyên.)
2. Kho: với mỗi trang có `group_id`, mỗi dòng `pool_assignments` của nhóm: chèn bản sao với `owner_type='page'`, `owner_id=page.id`, chép mọi cột (`kind, pool_id, mode, link_pool_id, comment_count, image_mode, image_pool_id, image_count`); `ON CONFLICT DO NOTHING`. (Trạng thái xoay vòng nằm ở `pool_items.used_round` theo kho, không theo owner — không cần chép.)
3. `DELETE FROM schedule_rules WHERE owner_type='group'`; `DELETE FROM pool_assignments WHERE owner_type='group'`.
4. `UPDATE bio_batches SET scope='pages' WHERE scope='group'`.

- [ ] **Step 3: Viết hai truy vấn ảnh chụp**

`effective-before.sql` — một dòng mỗi trang chưa xoá (`removed_at is null`), cột: `page_id`, `rule` = quy tắc trang bật ?? quy tắc nhóm bật ?? `settings.value::jsonb` với key `default_rule`; và mỗi `kind` trong `ASSIGNABLE_POOL_KINDS` (`caption`, `comment`, `link`) cột `row_to_json` của dòng gán trang ?? dòng gán nhóm (bỏ cột owner). Sắp theo `page_id`.
`effective-after.sql` — như trên nhưng không có mức nhóm.

- [ ] **Step 4: Chụp trước, chạy migration, chụp sau, so sánh**

Máy không có `psql`; chạy qua container `db` (user `postgres`, db `tool_auto_post`), lưu file kết quả trong thư mục scratch, không trong repo:
Run:
```bash
docker compose exec -T db pg_dump -U postgres tool_auto_post > "$SCRATCH/backup-truoc-0015.sql"
docker compose exec -T db psql -U postgres -d tool_auto_post -At < docs/superpowers/plans/snapshots/effective-before.sql > "$SCRATCH/before.txt"
pnpm --filter server db:migrate
docker compose exec -T db psql -U postgres -d tool_auto_post -At < docs/superpowers/plans/snapshots/effective-after.sql > "$SCRATCH/after.txt"
diff "$SCRATCH/before.txt" "$SCRATCH/after.txt"
```
Expected: `diff` không in gì; `before.txt` có đúng số dòng = số trang chưa xoá.

- [ ] **Step 5: Commit**

```bash
git add apps/server/src/db/migrations docs/superpowers/plans/snapshots
git commit -m "feat(db): chép quy tắc và kho của nhóm xuống từng trang"
```

---

### Task 2: Quy tắc và kho nội dung chỉ còn mức trang

**Files:**
- Modify: `apps/server/src/modules/scheduling/resolve-effective.ts` (+ `.test.ts`)
- Modify: `apps/server/src/modules/rules/rules.repository.ts`, `rules.service.ts` (+ test), `rules.routes.ts`
- Modify: `apps/server/src/modules/pools/pools.repository.ts`, `pools.service.ts`, `pools.routes.ts` (+ tests nhắc `'group'`)
- Modify: `packages/shared/src/pools/pool.schema.ts` (dòng 80, 105, 112)

**Interfaces:**
- Produces:
  - `resolveEffective<T>(levels: { page?: T | null; global: T }): T`
  - `RuleOwnerType = 'page'`, `RuleSource = 'page' | 'global'`
  - `PoolOwnerType = 'page'`; shared `ownerType: z.literal('page')`
  - `effectiveAssignment(pageId, kind)` = `findAssignment('page', pageId, kind)` (không còn đọc `pages.groupId`)
  - rules route body: `targets: { type: 'page'; id: string }[]`

- [ ] **Step 1: Sửa test** — `resolve-effective.test.ts`: `resolveEffective({ page: null, global: 'g' })` → `'g'`; `resolveEffective({ page: 'p', global: 'g' })` → `'p'`. Xoá mọi ca có `group` ở `rules.service.test.ts` và test pools.
- [ ] **Step 2: Run** `pnpm vitest run apps/server/src/modules/scheduling apps/server/src/modules/rules apps/server/src/modules/pools` — Expected: FAIL/type errors ở chỗ còn `group`.
- [ ] **Step 3: Sửa code** theo Interfaces; `effectiveWithSource` bỏ truy vấn `pages.groupId` (vẫn kiểm tra trang tồn tại); `rules.service` vòng `for (const type of ['page'] as const)` thành xử lý trực tiếp `'page'`; cập nhật comment "trang → nhóm → mặc định" thành "trang → mặc định".
- [ ] **Step 4: Run** lệnh Step 2 + `pnpm typecheck` — Expected: PASS (typecheck có thể còn lỗi ở web dùng `'group'`; được phép tới Task 6 — ghi chú lỗi còn lại chỉ nằm trong `apps/web`).
- [ ] **Step 5: Commit** `git commit -m "refactor: quy tắc và kho chỉ còn mức trang"`

---

### Task 3: Inbox bỏ thư mục nhóm

**Files:**
- Modify: `apps/server/src/modules/inbox/folder-names.ts` (+ `folder-names.test.ts`)
- Modify: `apps/server/src/modules/inbox/inbox.service.ts` (+ `inbox.service.test.ts`), `video-imports.repository.ts`
- Modify: `apps/web/src/features/inbox/inbox.api.ts`, `apps/web/src/features/inbox/ui/InboxOverview.tsx`

**Interfaces:**
- Produces:
  - `parseFolderName(dir): { type: 'page'; id: string } | null`; xoá `groupFolderName`, `GROUP_PREFIX` export.
  - `InboxOverview['folders'][number].pageOrGroup: 'page' | 'root'` (giữ tên trường để không đổi API).
  - `createInboxService` deps bỏ `groups`; claim/`receiveVideo` bỏ `groupId`; `createPost` bỏ `fromGroup` và nhánh `notBefore` cooldown (cooldown chỉ áp cho nhóm).
  - Hằng `MSG_LEGACY_GROUP_FOLDER = 'bỏ qua: thư mục nhóm đã bỏ, chuyển video sang thư mục trang'`.

- [ ] **Step 1: Test** — `folder-names.test.ts`: `parseFolderName('Trang A_123')` → `{ type: 'page', id: '123' }`. `inbox.service.test.ts`: ingest file `<root>/group_Tin/video.mp4` → trả chuỗi chứa `MSG_LEGACY_GROUP_FOLDER`, file vẫn còn ở chỗ cũ. Xoá các ca test nhóm cũ.
- [ ] **Step 2: Run** `pnpm vitest run apps/server/src/modules/inbox` — Expected: FAIL.
- [ ] **Step 3: Sửa code** — ingest: nếu `parts[0]` bắt đầu bằng `group_` → `record(filePath, MSG_LEGACY_GROUP_FOLDER)` trước khi `parseFolderName`; `syncFolders` bỏ vòng tạo thư mục nhóm; `scan` chỉ nhận `page`; `video-imports.repository` bỏ `groupId` khỏi kiểu chèn/claim; web `InboxOverview` bỏ nhánh màu/nhãn `'group'`.
- [ ] **Step 4: Run** lệnh Step 2 — Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "refactor(inbox): bỏ thư mục nhóm"`

---

### Task 4: Bio hàng loạt và hàng đợi bỏ lựa chọn nhóm

**Files:**
- Modify: `packages/shared/src/pages/bio.schema.ts` (dòng 5, 58–76, 100)
- Modify: `apps/server/src/modules/pages/bio.service.ts`, `bio.repository.ts` (+ `bio.service.test.ts`, `bio.routes.test.ts`, `bio.repository.db.test.ts`)
- Modify: `apps/server/src/modules/posts/targets.repository.ts`, `targets.service.ts`, `targets.routes.ts` (+ tests nhắc `groupId`)

**Interfaces:**
- Produces:
  - `BIO_BATCH_SCOPES = ['page', 'pages'] as const`; input bio batch: `scope: z.literal('pages')`, `pageIds` bắt buộc, bỏ `groupId`; DTO bỏ `groupId`.
  - `bioRepo.activePages(ids: string[])` (bỏ tham số `groupId`); `createBatch(input: Pick<Batch, 'scope' | 'poolId' | 'mode'>)`.
  - `targets.list({ targetId?, pageId?, status?, limit? })` — bỏ `groupId`; route bỏ query `groupId`.

- [ ] **Step 1: Test** — `bio.service.test.ts`: tạo lô với `scope: 'pages', pageIds: ['p1','p2']` → lô có `totalCount: 2`. Xoá ca `scope: 'group'` ở mọi test bio; bỏ fixture `pageGroups` trong `bio.repository.db.test.ts`. Targets: xoá ca lọc `groupId`.
- [ ] **Step 2: Run** `pnpm vitest run apps/server/src/modules/pages apps/server/src/modules/posts packages/shared` — Expected: FAIL.
- [ ] **Step 3: Sửa code** theo Interfaces.
- [ ] **Step 4: Run** lệnh Step 2 — Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "refactor: bio và hàng đợi bỏ lựa chọn nhóm"`

---

### Task 5: Gỡ module nhóm và xoá cột/bảng

**Files:**
- Delete: `apps/server/src/modules/groups/` (cả thư mục), `apps/server/src/db/schema/page-groups.ts`, `packages/shared/src/groups/`
- Modify: `apps/server/src/db/schema/index.ts`, `pages.ts` (bỏ `groupId`), `bio-batches.ts` (bỏ `groupId`), `video-imports.ts` (bỏ `groupId`), `schedule-rules.ts` + `pool-assignments.ts` (`$type<'page'>()`)
- Modify: `apps/server/src/app.ts`, `container.ts`, `index.ts`, `worker.ts` (bỏ đăng ký route/service nhóm)
- Modify: `apps/server/src/modules/pages/pages.repository.ts`, `pages.service.ts`, `packages/shared/src/pages/page.schema.ts` (bỏ `groupId`), `packages/shared/src/index.ts`
- Create: `apps/server/src/db/migrations/0016_*.sql` (sinh tự động)

**Interfaces:**
- Consumes: Task 2–4 đã không còn đọc `groupId`/`groups`.
- Produces: `PageDto` không còn `groupId`; không còn export `GroupDto`.

- [ ] **Step 1: Xoá/sửa file** như danh sách trên.
- [ ] **Step 2: Sinh migration** — Run: `pnpm --filter server db:generate`. Expected: `0016_*.sql` chỉ gồm `DROP CONSTRAINT` các FK tới `page_groups`, `DROP COLUMN group_id` ở `pages`, `bio_batches`, `video_imports`, và `DROP TABLE page_groups`. Đổi tên file thành `0016_bo_nhom_trang.sql` (sửa `tag` trong `_journal.json` cho khớp). Nếu file sinh ra có gì khác → dừng, xem lại schema.
- [ ] **Step 3: Run** `pnpm --filter server db:migrate`, rồi `pnpm --filter server typecheck` và `pnpm vitest run apps/server packages/shared` — Expected: PASS.
- [ ] **Step 4: Commit** `git commit -m "feat(db): xoá bảng nhóm trang và cột group_id"`

---

### Task 6: Giao diện web bỏ nhóm

**Files:**
- Delete: `apps/web/src/features/pages/groups.api.ts`, `apps/web/src/features/pages/ui/GroupManager.tsx` (+ test nếu có)
- Modify: `apps/web/src/routes/fanpage.tsx`, `apps/web/src/routes/hang-doi.tsx`
- Modify: `apps/web/src/features/pages/rules.api.ts`, `use-pages.ts`, `ui/PagesTable.tsx`, `ui/RulePanel.tsx`, `ui/BioBatchModal.tsx`
- Modify: `apps/web/src/features/pools/pools.api.ts`, `ui/PoolAssign.tsx`, `ui/PoolManager.tsx`, `ui/ContentByPage.tsx`
- Modify: `apps/web/src/features/queue/queue.api.ts`, `ui/QueueTable.tsx`
- Test: các `*.test.tsx` cạnh những file trên có nhắc nhóm (`PoolAssign.test.tsx`, `QueueTable.test.tsx`, …)

**Interfaces:**
- Consumes: API Task 2 (rules targets chỉ `type: 'page'`), Task 4 (bio `scope: 'pages'`, queue không `groupId`), Task 5 (`PageDto` không `groupId`).
- Produces: không còn UI tạo/sửa/gán nhóm, cột nhóm, bộ lọc nhóm, lựa chọn "áp cho nhóm"; nhãn nguồn quy tắc chỉ "Riêng trang" / "Mặc định chung".

- [ ] **Step 1: Sửa test** — xoá ca nhóm; `PoolAssign.test.tsx` giữ một ca gán kho cho một trang hiển thị đúng tên kho; `QueueTable.test.tsx` giữ ca lọc theo trang.
- [ ] **Step 2: Sửa code** — gỡ mọi tham chiếu nhóm trong danh sách file (kiểm tra bằng `grep -rniE "groupId|GroupDto|groups\.api|'group'" apps/web/src` → chỉ còn kết quả không liên quan như `VIDEO_GROUPS`).
- [ ] **Step 3: Run** `pnpm typecheck && pnpm vitest run apps/web && pnpm lint` — Expected: PASS.
- [ ] **Step 4: Commit** `git commit -m "refactor(web): bỏ giao diện nhóm trang"`

---

### Task 7: Kiểm tra toàn bộ trên app thật

- [ ] **Step 1: Run** `pnpm typecheck && pnpm test && pnpm lint` — Expected: tất cả PASS.
- [ ] **Step 2: Rà sót** `grep -rniE "page_groups|pageGroups|groupId|group_id" apps packages --include=*.ts --include=*.tsx` (bỏ `migrations/`) — Expected: không còn kết quả.
- [ ] **Step 3: Chạy app** (`pnpm dev`) và kiểm tra tay: trang Fanpage không còn mục nhóm; một trang trước đây kế thừa quy tắc nhóm giờ hiện nguồn "Riêng trang" với đúng quy tắc; kho nội dung của trang đó vẫn đúng; hàng đợi lọc theo trang chạy; inbox quét không lỗi.
- [ ] **Step 4: Commit** nếu có sửa vặt; không thì bỏ qua.
