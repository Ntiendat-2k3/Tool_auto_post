# Kế hoạch C: Tính năng giống LoHa — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Trên tool đăng bài đã chạy được ở Kế hoạch B, làm thêm các tính năng mà người dùng thấy ở LoHa:
- chế độ "Facebook tự đăng" theo từng trang;
- quy tắc hẹn lịch (khoảng nghỉ hoặc khung giờ cố định, không đăng ban đêm, dời bài quá hạn);
- nhóm trang và kho nội dung;
- thư mục nhập: thả file là thành bài;
- cảnh báo tự kiểm tra và thông báo qua Telegram;
- dọn file đã đăng và xuất CSV.

**Architecture:** Giữ nguyên mô hình `posts` → `post_targets` → job pg-boss của Kế hoạch B. Mỗi tính năng mới là một module riêng theo khuôn `routes → service → repository`. Các phần tính toán đều là hàm thuần:
- tính lịch theo quy tắc;
- chọn cài đặt hiệu lực theo thứ tự trang, rồi nhóm, rồi mặc định chung;
- bốc mục trong kho theo vòng;
- nhận dạng file nhập.

Chế độ `facebook` thêm ba loại job: đẩy lịch lên Facebook, đăng comment sau giờ đăng, và theo dõi bài đã lên chưa. Các job định kỳ (quét thư mục, kiểm tra cảnh báo, dọn file, tóm tắt hằng ngày) dùng `boss.schedule` (cron).

**Tech Stack:** như Kế hoạch B. Thêm `chokidar` để theo dõi thư mục nhập. Không thêm thư viện cho Telegram, chỉ dùng `fetch` gọi Bot API.

**Spec:** `docs/superpowers/specs/2026-12-08-dang-bai-facebook-design.md`, **mục 9** (9.1–9.9) và phần giao diện ở 6.10.

**Mockup:** https://claude.ai/artifact/GJDuoAkLtpLnx2asZ2ThQ2. Màn 04 Fanpage có phần "Ai giữ lịch" và quy tắc hẹn lịch.

**Điều kiện bắt đầu:**
- Kế hoạch B đã xong và Task 17 (kiểm chứng thật) đã qua.
- Đã có `docs/notes/*spike*` với kết quả Task 0 Step 2b của Kế hoạch B, tức là hẹn lịch trên Facebook cho từng loại bài. Task 7 ở đây phụ thuộc vào kết quả đó.

## Global Constraints
- Mọi Global Constraints của Kế hoạch B vẫn áp dụng: múi giờ `Asia/Ho_Chi_Minh`, mã hoá token, giới hạn media, `127.0.0.1`, theme và font.
- Thứ tự áp dụng cài đặt (quy tắc hẹn lịch, kho nội dung, chế độ đăng): **trang → nhóm → mặc định chung**. Thiếu ở cấp nào thì lấy cấp kế tiếp.
- Chế độ `facebook`:
  - giờ đăng cách hiện tại **≤ 10 phút** thì đăng ngay theo kiểu `tool`;
  - xa hơn **30 ngày** thì giữ `queued`, job hằng ngày lúc **03:00** đẩy lên khi đã nằm trong khoảng cho phép;
  - comment đầu bài đăng lúc `scheduled_at + 2 phút`;
  - loại bài mà spike xác nhận không hẹn được thì đăng theo kiểu `tool`, và target có ghi chú `fb_schedule_unsupported`.
- Quy tắc hẹn lịch:
  - các nút chọn nhanh khoảng nghỉ: **20 phút, 30 phút, 1 giờ, 2 giờ, 4 giờ, 6 giờ, 12 giờ, 1 ngày**;
  - khoảng nghỉ tối thiểu 5 phút, tối đa 7 ngày;
  - "Không đăng ban đêm" mặc định tắt. Khi bật là **23:00–06:00**, giờ rơi vào khoảng này thì dời sang **06:00**.
- `missed_policy`: `shift_next_slot` (mặc định) | `mark_missed`. Ngưỡng là `missed_grace_hours` (mặc định 6).
- Kho nội dung: bốc **xoay vòng không lặp**, bốc hết một lượt mới quay lại từ đầu. Mỗi trang có tối đa một kho cho mỗi loại (`caption`, `comment`, `link`).
- Thư mục nhập:
  - gốc mặc định là `data/inbox/`;
  - thư mục con của trang là `<TênTrang>_<PageID>`, của nhóm là `group_<TênNhóm>`. Tên được làm sạch, bỏ các ký tự `<>:"/\|?*`;
  - chống trùng bằng SHA-256 của nội dung file;
  - file đang được chép thì chờ kích thước không đổi trong **5 giây** rồi mới nhập.
- Cảnh báo: kiểm tra mỗi **10 phút**. Mức độ: `blocking` | `major` | `minor`. Ổ đĩa còn dưới **5 GB** là `major`.
- Telegram:
  - Bot Token mã hoá như Page token;
  - gửi tin khi có cảnh báo `blocking` hoặc `major` mới, khi target `failed`, khi trang `token_invalid`;
  - tóm tắt hằng ngày lúc **21:00**, tắt được.
- Dọn file: `auto_cleanup` mặc định **tắt**, `cleanup_after_days` mặc định **3**. Chỉ xoá file của target `published` mà mọi target dùng chung file đó đều đã `published` hoặc `cancelled`.
- CSV: mã UTF-8 **có BOM**, dấu phân cách `,`, giờ hiển thị theo giờ Việt Nam dạng `dd/MM/yyyy HH:mm`.
- Không làm (spec 9.9): proxy, pool token, đổi avatar/bìa/tiểu sử, Story, Instagram, AI, Inbox, kênh nguồn, báo cáo follower.

## Review Focus
- **Đổi chế độ trang từ `facebook` về `tool` khi đã có bài hẹn trên Facebook:** các bài đó phải được xoá trên Facebook rồi đưa về `queued`. Nếu xoá lỗi thì giữ `scheduled_on_fb` và báo rõ, không được để thành bài đăng trùng. Có test ở Task 7.
- **File thả vào thư mục khi chưa chép xong** (video lớn): không nhập file dở dang. File trùng nội dung nhưng khác tên thì bỏ qua. Có test ở Task 9.
- **Máy tắt qua đêm với `shift_next_slot`:** bài quá hạn dời sang khung trống kế tiếp theo đúng thứ tự cũ, không dồn nhiều bài vào cùng một khung, và không rơi vào giờ ban đêm khi quy tắc bật "Không đăng ban đêm". Có test ở Task 3 và Task 4.
- **Kho nội dung bị xoá hết mục trong lúc còn bài chờ bốc:** caption rơi về tên file hoặc để trống, không crash. Có test ở Task 6.
- **Telegram lỗi mạng hoặc token bot sai:** không làm hỏng việc đăng bài. Chỉ ghi một cảnh báo `minor`, không gửi lặp lại. Có test ở Task 11.

---

### Task 1: Shared gồm enum, schema cho quy tắc, nhóm, kho, cảnh báo, cài đặt mới

**Files:**
- Create:
  - `packages/shared/src/rules/schedule-rule.schema.ts`
  - `packages/shared/src/groups/group.schema.ts`
  - `packages/shared/src/pools/pool.schema.ts`
  - `packages/shared/src/alerts/alert.schema.ts`
- Modify: `packages/shared/src/settings/settings.schema.ts`, `packages/shared/src/index.ts`
- Test: `packages/shared/src/rules/schedule-rule.schema.test.ts`, `packages/shared/src/settings/settings.schema.test.ts`

**Interfaces:**
- Produces:
  - `scheduleRuleSchema`, hợp của hai dạng:
    - `{ type:'interval', intervalMinutes: int 5..10080, firstPostImmediately: boolean, quietHours: boolean }`
    - `{ type:'fixed_slots', slots: { timeOfDay: HH:mm, weekdays: int[0..6][] }[] (≥1), firstPostImmediately: boolean, quietHours: boolean }`
  - `INTERVAL_PRESETS = [20, 30, 60, 120, 240, 360, 720, 1440]` (phút)
  - `QUIET_HOURS = { start: '23:00', end: '06:00' }`
  - `groupDto { id, name, pageIds: string[] }`
  - `POOL_KINDS = ['caption','comment','link'] as const`, `poolDto { id, kind, name, itemCount }`, `poolItemDto { id, text }`
  - `ALERT_SEVERITIES = ['blocking','major','minor'] as const`, `alertDto { id, code, severity, message, fixHint, fixPath, firstSeen, lastSeen, count, dismissed }`
  - `settingsSchema` thêm các trường:
    - `defaultPublishMode: PublishMode`, mặc định `'tool'`
    - `missedPolicy: 'shift_next_slot'|'mark_missed'`
    - `inboxDir: string`
    - `inboxCaptionSource: 'pool_then_filename'|'filename'|'empty'`
    - `autoCleanup: boolean`, `cleanupAfterDays: int 1..90`
    - `telegramChatId?: string`, `telegramDailySummary: boolean`
    - `telegramBotToken?: string`, chỉ có chiều ghi; GET trả `hasTelegramBot`
  - `pageDto` thêm `groupId: string|null` và `rule: ScheduleRule|null` (quy tắc riêng của trang).

- [ ] **Step 1: Write the failing tests.**
  - `interval` với `intervalMinutes: 3` ⇒ fail.
  - `fixed_slots` có `slots: []` ⇒ fail.
  - `fixed_slots` có `timeOfDay: '24:00'` ⇒ fail.
  - `settingsSchema` thiếu các trường mới ⇒ được điền mặc định (`missedPolicy:'shift_next_slot'`, `autoCleanup:false`, `cleanupAfterDays:3`, `telegramDailySummary:true`).
- [ ] **Step 2:** Chạy `pnpm vitest run packages/shared`. Expected: FAIL.
- [ ] **Step 3:** Viết các schema.
- [ ] **Step 4:** Chạy test. Expected: PASS.
- [ ] **Step 5:** Commit `feat(shared): schema quy tắc hẹn lịch, nhóm, kho nội dung, cảnh báo`.

### Task 2: DB cho nhóm, quy tắc, kho, cảnh báo, hash media; chuyển khung giờ cũ sang quy tắc

**Files:**
- Create:
  - `apps/server/src/db/schema/page-groups.ts`
  - `apps/server/src/db/schema/schedule-rules.ts`
  - `apps/server/src/db/schema/content-pools.ts`
  - `apps/server/src/db/schema/pool-items.ts`
  - `apps/server/src/db/schema/pool-assignments.ts`
  - `apps/server/src/db/schema/alerts.ts`
  - migration do drizzle-kit sinh, kèm một migration SQL viết tay để chuyển dữ liệu
- Modify: `apps/server/src/db/schema/pages.ts`, `media.ts`, `post-targets.ts`, `index.ts`

**Interfaces:**
- Produces:
  - `page_groups(id uuid pk, name text unique, created_at)`; `pages.group_id uuid null fk→page_groups on delete set null`
  - `schedule_rules(id uuid pk, owner_type text 'page'|'group', owner_id text, rule jsonb, enabled boolean default true, updated_at)`, `unique(owner_type, owner_id)`. Rule mặc định chung lưu ở `settings` với key `default_rule`.
  - `content_pools(id uuid pk, kind text, name text, created_at)`; `pool_items(id uuid pk, pool_id fk cascade, text text, used_round int default 0, created_at)`
  - `pool_assignments(owner_type text, owner_id text, kind text, pool_id fk cascade)`, `pk(owner_type, owner_id, kind)`
  - `alerts(id uuid pk, code text, scope text default '', severity text, message text, fix_hint text, fix_path text, first_seen, last_seen, count int default 1, dismissed boolean default false, resolved_at null)`, `unique(code, scope) where resolved_at is null`
  - `media` thêm `sha256 text null` (index) và `source text default 'upload'` (`'upload'|'inbox'`)
  - `post_targets` thêm:
    - `fb_scheduled_at timestamptz null` (lúc đã đẩy lên Facebook)
    - `note text null` (ví dụ `fb_schedule_unsupported`)
    - `comment_due_at timestamptz null`
  - Migration chuyển dữ liệu: mỗi trang có `page_slots` thì tạo một `schedule_rules` dạng `fixed_slots` (`firstPostImmediately:false`, `quietHours:false`). **Giữ bảng `page_slots`** cho tới khi Task 12 xong, sau đó mới xoá bằng một migration riêng.

- [ ] **Step 1:** Viết các file bảng, rồi chạy `pnpm --filter server db:generate`. Viết thêm migration chuyển dữ liệu.
- [ ] **Step 2:** Trên DB đang có trang và khung giờ từ Kế hoạch B, chạy `pnpm --filter server db:migrate`. Expected: không lỗi. Trang có khung giờ thì có một dòng `schedule_rules` mang đúng các khung đó (kiểm tra bằng `psql`).
- [ ] **Step 3:** Commit `feat(db): nhóm trang, quy tắc hẹn lịch, kho nội dung, cảnh báo`.

### Task 3: Tính lịch theo quy tắc và chọn cài đặt hiệu lực (hàm thuần)

**Files:**
- Create:
  - `apps/server/src/modules/scheduling/next-rule-slot.ts`
  - `apps/server/src/modules/scheduling/resolve-effective.ts`
- Modify: `apps/server/src/modules/scheduling/plan-schedule.ts` (thêm mode `'rule'`, giữ `'slots'` làm alias của `'rule'` để code cũ vẫn chạy)
- Test: `next-rule-slot.test.ts`, `resolve-effective.test.ts`, bổ sung `plan-schedule.test.ts`

**Interfaces:**
- Produces:
  - `nextRuleSlot(input: { rule: ScheduleRule; now: Date; lastScheduled: Date | null; busy: Date[]; isFirst: boolean; timeZone?: string }): Date`. Cách tính:
    - `interval`: `isFirst && firstPostImmediately` ⇒ `now`. Ngược lại là `max(now, lastScheduled + interval)`.
    - `fixed_slots`: khung sớm nhất **sau** `max(now, lastScheduled)` mà không nằm trong `busy` (so khớp theo phút), tìm trong 14 ngày. `isFirst && firstPostImmediately` ⇒ `now`.
    - `quietHours`: kết quả rơi vào `[23:00, 06:00)` giờ Việt Nam thì dời sang 06:00 kế tiếp. Với `interval`, mốc dời này trở thành mốc gốc của bài kế tiếp.
    - Ném `ScheduleError('no_slots')` khi không tìm được khung.
  - `resolveEffective<T>(levels: { page?: T|null; group?: T|null; global: T }): T`
  - `planSchedule` với `mode:'rule'` nhận thêm `rulesByPage: Record<string, ScheduleRule>` và `lastByPage: Record<string, Date|null>`. Mỗi trang gọi `nextRuleSlot`. Trang không có quy tắc hiệu lực ⇒ `ScheduleError('no_rule', pageId)`.

- [ ] **Step 1: Write the failing tests** (test phải chạy đúng kể cả khi `TZ=UTC`).
  - interval 6 giờ, `lastScheduled` = 08:00 VN, `now` = 09:00 VN ⇒ 14:00 VN.
  - interval 6 giờ, không có bài trước, `firstPostImmediately:true` ⇒ đúng `now`.
  - interval 2 giờ, mốc tính ra 23:30 VN, `quietHours:true` ⇒ 06:00 VN ngày hôm sau.
  - `quietHours:false` thì 23:30 giữ nguyên.
  - `fixed_slots` [09:30, 20:00], `now` = 21:00 VN ⇒ 09:30 VN ngày mai. 09:30 ngày mai đã bận ⇒ 20:00 ngày mai.
  - `resolveEffective({ page:null, group:X, global:G }) === X`, `resolveEffective({ page:P, group:X, global:G }) === P`.
  - `planSchedule('rule')` 3 bài cùng một trang interval 1 giờ ⇒ ba mốc cách nhau 1 giờ, không trùng nhau.
- [ ] **Step 2:** Chạy test. Expected: FAIL.
- [ ] **Step 3:** Viết code bằng `TZDate`.
- [ ] **Step 4:** Chạy test. Expected: PASS.
- [ ] **Step 5:** Commit `feat(scheduling): quy tắc khoảng nghỉ/khung giờ, không đăng ban đêm, cài đặt hiệu lực`.

### Task 4: Bài quá hạn dời sang khung kế tiếp (`missed_policy`)

**Files:**
- Create: `apps/server/src/jobs/reschedule-missed.ts`
- Modify: `apps/server/src/jobs/publish-target.ts` (bước 2), `apps/server/src/modules/settings/settings.service.ts`
- Test: `apps/server/src/jobs/reschedule-missed.test.ts`, bổ sung `publish-target.test.ts`

**Interfaces:**
- Consumes: `nextRuleSlot`, `resolveEffective`, `enqueueTarget`.
- Produces:
  - `rescheduleMissed(deps: { targets; rules; now; enqueue }, target): Promise<Date>`:
    - tính khung trống kế tiếp theo quy tắc hiệu lực của trang, với `busy` là các target `queued` khác của trang;
    - đặt `scheduled_at` sang khung đó, **giữ nguyên** `original_scheduled_at`, rồi enqueue lại.
  - Bước 2 của handler: quá `missed_grace_hours` mà `missedPolicy === 'shift_next_slot'` thì gọi `rescheduleMissed` rồi return. Nếu là `mark_missed` thì chuyển `missed` như cũ. Trang không có quy tắc hiệu lực thì luôn chuyển `missed`.
  - Lần dời thứ hai trở đi tính hạn trễ từ `scheduled_at` mới, không tính từ `original_scheduled_at`. Lý do: tránh vòng lặp dời mãi. Lưu số lần dời trong `note` dạng `shifted:<n>`. Dời quá 3 lần thì chuyển `missed`.

- [ ] **Step 1: Write the failing tests.**
  - Trễ 7 giờ, `shift_next_slot`, quy tắc interval 6 giờ ⇒ `scheduled_at` mới là khung trống kế tiếp, `original_scheduled_at` giữ nguyên, enqueue được gọi, không gọi `publish`.
  - Ba target cùng trang cùng quá hạn ⇒ ba khung khác nhau, giữ đúng thứ tự `original_scheduled_at`.
  - Khung kế tiếp rơi vào ban đêm và quy tắc có `quietHours` ⇒ 06:00.
  - `mark_missed` ⇒ `missed`.
  - Đã dời 3 lần ⇒ `missed`.
- [ ] **Step 2:** Chạy test. Expected: FAIL.
- [ ] **Step 3:** Viết code.
- [ ] **Step 4:** Chạy test. Expected: PASS.
- [ ] **Step 5:** Commit `feat(worker): dời bài quá hạn sang khung kế tiếp`.

### Task 5: Module nhóm trang và quy tắc hẹn lịch

**Files:**
- Create:
  - `apps/server/src/modules/groups/groups.repository.ts`, `groups.service.ts`, `groups.routes.ts`
  - `apps/server/src/modules/rules/rules.repository.ts`, `rules.service.ts`, `rules.routes.ts`
- Modify: `apps/server/src/modules/pages/pages.service.ts` (thêm `groupId`, `rule` và `publishMode` vào `list()`, thêm `setPublishMode`), `apps/server/src/modules/posts/posts.service.ts` (`preview` dùng mode `'rule'` với quy tắc hiệu lực), `app.ts`, `index.ts`
- Test: `groups.service.test.ts`, `rules.service.test.ts`

**Interfaces:**
- Produces:
  - Nhóm:
    - `GET|POST /api/groups {name}`, `PATCH|DELETE /api/groups/:id`
    - `PUT /api/groups/:id/pages {pageIds}`: gán trang vào nhóm. Một trang chỉ thuộc một nhóm, gán vào nhóm mới thì rời nhóm cũ.
  - Quy tắc:
    - `GET /api/rules/effective/:pageId` ⇒ `{ rule, source: 'page'|'group'|'global'|null }`
    - `PUT /api/rules {targets: {type:'page'|'group', id}[], rule}`: áp một quy tắc cho nhiều trang hoặc nhóm trong một transaction
    - `DELETE /api/rules/:ownerType/:ownerId`
    - `PUT /api/rules/global {rule}`
  - Chế độ đăng: `PATCH /api/pages/:id {publishMode}` gọi `setPublishMode`. Hàm này **chưa** xử lý các bài đã đẩy lên Facebook. Việc đó thuộc Task 7, Task 7 sẽ móc vào đây.
  - **Tương thích với Kế hoạch B:** `GET|PUT /api/pages/:id/slots` vẫn giữ, nhưng đổi sang đọc và ghi quy tắc `fixed_slots` riêng của trang trong `schedule_rules`. Từ task này không còn code nào đọc `page_slots`. Nhờ vậy Task 12 xoá bảng đó an toàn. Test: `PUT /slots` rồi `GET /api/rules/effective/:id` ⇒ `source:'page'`, `type:'fixed_slots'`.
  - Đổi quy tắc **không** tự xếp lại các target đã có lịch. Chỉ bài mới mới theo quy tắc mới. Giao diện ghi rõ điều này.

- [ ] **Step 1: Write the failing tests.**
  - Tạo nhóm trùng tên ⇒ 409.
  - Gán trang p1 vào nhóm B khi đang ở nhóm A ⇒ p1 chỉ còn ở B.
  - Xoá nhóm ⇒ các trang có `groupId = null`, quy tắc và kho gán cho nhóm cũng bị xoá.
  - Trang không có quy tắc riêng, nhóm có ⇒ `effective.source === 'group'`.
  - `PUT /api/rules` cho 3 trang ⇒ 3 dòng `schedule_rules`. Rule sai schema ⇒ 400 và không dòng nào được ghi.
- [ ] **Step 2:** Chạy test. Expected: FAIL.
- [ ] **Step 3:** Viết code.
- [ ] **Step 4:** Chạy test. Expected: PASS.
- [ ] **Step 5:** Commit `feat(groups,rules): nhóm trang và quy tắc hẹn lịch theo trang/nhóm/chung`.

### Task 6: Kho nội dung và bốc xoay vòng

**Files:**
- Create:
  - `apps/server/src/modules/pools/pick-rotating.ts`
  - `apps/server/src/modules/pools/pools.repository.ts`, `pools.service.ts`, `pools.routes.ts`
- Modify: `apps/server/src/modules/posts/posts.service.ts`, `app.ts`, `index.ts`
- Test: `pick-rotating.test.ts`, `pools.service.test.ts`, bổ sung `posts.service.test.ts`

**Interfaces:**
- Produces:
  - `pickRotating(items: { id; usedRound: number }[], rng): { id; newRound: number } | null`:
    - chọn ngẫu nhiên trong các mục có `usedRound` nhỏ nhất, `newRound = min + 1`;
    - danh sách rỗng ⇒ `null`.
  - `poolsService.pick(pageId, kind): Promise<string|null>`:
    - lấy kho hiệu lực (trang, rồi nhóm), gọi `pickRotating`;
    - cập nhật `used_round` bằng `UPDATE ... WHERE used_round = <cũ>`. Nếu update không trúng dòng nào thì chọn lại, tối đa 3 lần;
    - trả về chuỗi đã render spintax.
  - Routes:
    - `GET|POST /api/pools`, `PATCH|DELETE /api/pools/:id`
    - `GET|POST /api/pools/:id/items` (POST nhận `{ texts: string[] }`, dán nhiều dòng một lần)
    - `DELETE /api/pools/:id/items/:itemId`
    - `PUT /api/pools/assign {ownerType, ownerId, kind, poolId|null}`
  - `posts.preview`:
    - `content` rỗng và trang có kho `caption` ⇒ caption bốc từ kho;
    - `firstComment` rỗng và có kho `comment` ⇒ tương tự;
    - `kind:'link'` mà `linkUrl` rỗng và có kho `link` ⇒ bốc link.

    Bước preview chỉ **xem** mục sẽ bốc, chưa tăng `used_round`. Chỉ khi `create` mới tăng.

- [ ] **Step 1: Write the failing tests.**
  - `pickRotating` với 3 mục cùng round 0, gọi 3 lần và cập nhật round sau mỗi lần ⇒ đủ 3 mục khác nhau. Lần thứ 4 mới lặp lại.
  - Kho rỗng ⇒ `pick` trả `null`, và `preview` để caption trống (hoặc theo `inboxCaptionSource` khi gọi từ thư mục nhập), không ném lỗi.
  - Trang không gán kho, nhóm có kho ⇒ bốc từ kho của nhóm.
  - Mục có spintax `{a|b}` ⇒ kết quả đã render.
- [ ] **Step 2:** Chạy test. Expected: FAIL.
- [ ] **Step 3:** Viết code.
- [ ] **Step 4:** Chạy test. Expected: PASS.
- [ ] **Step 5:** Commit `feat(pools): kho caption/comment/link, bốc xoay vòng`.

### Task 7: Chế độ "Facebook tự đăng"

**Files:**
- Create:
  - `apps/server/src/modules/facebook/publishers/schedule-on-fb.ts`
  - `apps/server/src/jobs/push-fb-schedule.ts`
  - `apps/server/src/jobs/post-due-comment.ts`
  - `apps/server/src/jobs/confirm-fb-published.ts`
  - `apps/server/src/modules/posts/fb-schedule-sync.ts`
- Modify:
  - `apps/server/src/jobs/queues.ts` (các queue mới)
  - `apps/server/src/jobs/publish-target.ts` (rẽ nhánh theo `publishMode`)
  - `apps/server/src/modules/posts/targets.service.ts` (sửa, huỷ, đổi giờ với target `scheduled_on_fb`)
  - `apps/server/src/modules/pages/pages.service.ts` (`setPublishMode`)
  - `apps/server/src/worker.ts`
- Test: một file test cho mỗi file tạo mới

**Interfaces:**
- Consumes: kết quả spike (Kế hoạch B, Task 0 Step 2b), `GraphClient`, `PublishError`.
- Produces:
  - `scheduleOnFb(graph, input: PublishInput & { at: Date }): Promise<{ fbPostId: string; permalink: string|null }>`, cùng `updateScheduled(graph, fbPostId, token, { message?, at? })` và `deleteScheduled(graph, fbPostId, token)`.
    - Feed: `published:false`, `scheduled_publish_time:<unix>`. Ảnh: tương tự.
    - Video và Reels: theo đúng kết quả spike. Loại nào spike ghi "không hẹn được" thì ném `UnsupportedScheduleError`.
  - Các queue mới: `PUSH_FB_SCHEDULE = 'push-fb-schedule'`, `POST_DUE_COMMENT = 'post-due-comment'`, `CONFIRM_FB_PUBLISHED = 'confirm-fb-published'`.
  - Handler `publish-target`, sau bước 4 (giãn cách): nếu trang có `publishMode` hiệu lực là `facebook` và `scheduled_at - now > 10 phút` thì chuyển sang luồng đẩy lịch:
    - `scheduled_at - now > 30 ngày` ⇒ để nguyên `queued`, return. Job hằng ngày sẽ đẩy sau.
    - Ngược lại: chuyển `queued` sang `publishing`, gọi `scheduleOnFb`. Thành công thì `scheduled_on_fb`, lưu `fb_post_id`, `fb_scheduled_at = now`, `comment_due_at = scheduled_at + 2'` (nếu có comment). Gửi job `post-due-comment` lúc `comment_due_at` và `confirm-fb-published` lúc `scheduled_at + 5'`.
    - Gặp `UnsupportedScheduleError` thì ghi `note = 'fb_schedule_unsupported'`, chuyển về `queued`, và từ đó target đi theo kiểu `tool` (job gốc đúng giờ vẫn còn).
    - Phân loại lỗi giống Kế hoạch B. Lỗi ở bước đẩy lịch là lỗi `final`, áp nguyên tắc "lỗi mơ hồ thì không tự thử lại".
  - Với target của trang `facebook`, job `publish-target` được enqueue **ngay lúc tạo**, không chờ tới `scheduled_at`, để kịp đẩy lịch lên Facebook.
  - `push-fb-schedule` chạy theo cron `0 3 * * *`: tìm các target `queued` của trang `facebook` có `scheduled_at` trong khoảng (now + 10', now + 30 ngày] rồi gửi `publish-target` cho từng target.
  - `post-due-comment`: target `scheduled_on_fb` hoặc `published`, chưa có comment ⇒ `postComment`. Quá `missed_grace_hours` thì bỏ, ghi `comment_warning`.
  - `confirm-fb-published`: gọi `GET /{fb_post_id}?fields=is_published,permalink_url`. Đã lên thì `published`, lưu `published_at = scheduled_at` và `permalink`. Chưa lên thì thử lại sau 10 phút, tối đa 6 lần. Hết lượt thì giữ `scheduled_on_fb` và tạo cảnh báo `minor` mã `fb_publish_unconfirmed`.
  - `fb-schedule-sync`, các thao tác trên target `scheduled_on_fb`:
    - **Sửa nội dung:** `updateScheduled`, lỗi ⇒ 502 và giữ nguyên dữ liệu cũ.
    - **Đổi giờ:** giờ mới vẫn trong khoảng cho phép thì `updateScheduled`. Nếu không thì `deleteScheduled`, đưa về `queued` và enqueue lại.
    - **Huỷ:** `deleteScheduled` rồi `cancelled`. Xoá lỗi ⇒ 502, giữ `scheduled_on_fb`.
  - `setPublishMode(pageId, 'tool')`: với mọi target `scheduled_on_fb` của trang mà `scheduled_at > now + 2'`:
    - `deleteScheduled` thành công ⇒ `queued`, xoá `fb_post_id`, enqueue lại theo `scheduled_at`;
    - xoá lỗi ⇒ giữ `scheduled_on_fb` và trả danh sách target lỗi để giao diện báo.

    Chuyển sang `facebook`: gửi `publish-target` ngay cho các target `queued` của trang.

- [ ] **Step 1: Write the failing tests** (graph giả).
  - Trang `facebook`, target cách 2 giờ ⇒ một lời gọi feed có `published:'false'` và `scheduled_publish_time` đúng giây. Target thành `scheduled_on_fb`. Có job `post-due-comment` lúc +2' và `confirm-fb-published` lúc +5'.
  - Target cách 5 phút ⇒ đăng ngay theo kiểu `tool`.
  - Target cách 40 ngày ⇒ giữ `queued`, không gọi graph.
  - Reel khi spike báo không hẹn được ⇒ `note = 'fb_schedule_unsupported'`, `queued`, không gọi graph trong lần chạy này.
  - Lỗi mạng khi đẩy lịch ⇒ `failed` với message mơ hồ chuẩn, không enqueue.
  - `confirm-fb-published` thấy `is_published:true` ⇒ `published`.
  - Đổi trang về `tool` có 2 bài hẹn: một bài xoá được ⇒ `queued`; một bài xoá lỗi ⇒ vẫn `scheduled_on_fb`, có trong danh sách lỗi trả về.
  - Huỷ một target `scheduled_on_fb` ⇒ gọi `deleteScheduled` rồi `cancelled`.
- [ ] **Step 2:** Chạy test. Expected: FAIL.
- [ ] **Step 3:** Viết code. **Đối chiếu tài liệu Meta hiện hành** cho `scheduled_publish_time` và cách sửa hoặc xoá bài đã hẹn.
- [ ] **Step 4:** Chạy test. Expected: PASS.
- [ ] **Step 5:** Commit `feat(facebook): chế độ Facebook tự đăng, đẩy lịch, comment sau giờ đăng, xác nhận đã lên`.

### Task 8: Gán sẵn caption và link cho bài soạn tay theo trang

Task 6 đã có `preview` bốc từ kho. Task này chỉ bổ sung phần API cho giao diện Soạn bài.

**Files:**
- Modify: `apps/server/src/modules/posts/posts.routes.ts`
- Test: bổ sung `posts.service.test.ts`

**Interfaces:**
- Produces: `GET /api/pages/:id/pool-summary` ⇒ `{ caption: { poolName, itemCount } | null, comment: ..., link: ... }`, dùng để hiện ghi chú "Để trống sẽ bốc từ kho X" dưới ô nhập.

- [ ] **Step 1: Write the failing test.** Trang chỉ có kho `comment` qua nhóm ⇒ `caption: null`, `comment.poolName` đúng tên.
- [ ] **Step 2:** Chạy test. Expected: FAIL.
- [ ] **Step 3:** Viết code.
- [ ] **Step 4:** Chạy test. Expected: PASS.
- [ ] **Step 5:** Commit `feat(posts): tóm tắt kho nội dung theo trang`.

### Task 9: Thư mục nhập

**Files:**
- Create:
  - `apps/server/src/modules/inbox/folder-names.ts`
  - `apps/server/src/modules/inbox/classify-file.ts`
  - `apps/server/src/modules/inbox/distribute.ts`
  - `apps/server/src/modules/inbox/inbox.service.ts`
  - `apps/server/src/modules/inbox/inbox.routes.ts`
  - `apps/server/src/jobs/inbox-watcher.ts`
- Modify: `apps/server/src/worker.ts`, `app.ts`, `index.ts`
- Test: `folder-names.test.ts`, `classify-file.test.ts`, `distribute.test.ts`, `inbox.service.test.ts`

**Interfaces:**
- Consumes: `readMp4Info`, `checkMedia`, `poolsService.pick`, `planSchedule('rule')`, `postsService.create`.
- Produces:
  - `pageFolderName(name, id)`, `groupFolderName(name)`, `parseFolderName(dir): { type:'page', id } | { type:'group', name } | null`.
  - `classifyFile(path, mime, info: Mp4Info|null): 'reel'|'video'|'photos'|null`. Quy tắc:
    - mp4 dọc 9:16, dài 3–90 giây ⇒ `reel`;
    - mp4 hoặc mov khác ⇒ `video`;
    - jpg, png, webp ⇒ `photos`;
    - còn lại ⇒ `null`, file được bỏ qua và ghi log.
  - `distribute(files: string[], pages: { id; pending: number }[]): Record<pageId, string[]>`: lần lượt gán từng file cho trang có `pending` nhỏ nhất (tăng `pending` sau mỗi lần gán). Hoà thì chọn theo `id` tăng dần.
  - `inboxService`:
    - `syncFolders()`: tạo thư mục cho mọi trang `active` và mọi nhóm. Không xoá thư mục thừa.
    - `ingest(filePath)`:
      1. tính SHA-256 và so trùng;
      2. chuyển file vào `MEDIA_DIR` (dùng `rename`, khác ổ đĩa thì chép rồi xoá);
      3. tạo `media` với `source='inbox'`;
      4. caption theo `inboxCaptionSource`;
      5. tạo một bài một trang qua `postsService.create`, lịch theo `'rule'`.

      Trang chưa có quy tắc thì target là `draft` và không enqueue. File thả vào thư mục nhóm được chia bằng `distribute`.
    - `GET /api/inbox` ⇒ `{ dir, folders: { name, pageOrGroup, pendingFiles }[], recent: { file, result, at }[] }`; `POST /api/inbox/sync`; `POST /api/inbox/open` mở thư mục bằng `explorer.exe`.
  - `inbox-watcher`:
    - `chokidar` theo dõi `inboxDir` với `awaitWriteFinish: { stabilityThreshold: 5000 }`;
    - quét toàn bộ mỗi 5 phút để dự phòng;
    - xử lý tuần tự từng file một.

- [ ] **Step 1: Write the failing tests.**
  - `pageFolderName('Gỗ & Nhà', '123') === 'Gỗ & Nhà_123'`; tên có `/:*?` thì bị bỏ các ký tự đó; `parseFolderName` đọc ngược lại đúng.
  - `classifyFile`: 1080×1920 30 giây ⇒ `reel`; 1920×1080 ⇒ `video`; `.gif` ⇒ `null`.
  - `distribute` 5 file cho 2 trang có `pending` 0 và 2 ⇒ trang đầu nhận 4 file, trang sau nhận 1.
  - `ingest` cùng một file hai lần (tên khác) ⇒ lần hai bỏ qua, chỉ có 1 media.
  - Trang không có quy tắc ⇒ target `draft` và không gọi `enqueue`.
  - Caption: kho rỗng và `pool_then_filename` ⇒ `'canh chua ngay mua'` từ file `canh_chua_ngay_mua.mp4`.
- [ ] **Step 2:** Chạy test. Expected: FAIL.
- [ ] **Step 3:** Viết code.
- [ ] **Step 4:** Chạy test, rồi chạy thật: thả một video dọc vào thư mục của trang test. Expected: test PASS, trong vòng 10 giây Hàng đợi có bài mới.
- [ ] **Step 5:** Commit `feat(inbox): thư mục nhập theo trang/nhóm, chia đều, chống trùng`.

### Task 10: Cảnh báo tự kiểm tra

**Files:**
- Create:
  - `apps/server/src/modules/alerts/checks/*.ts` (mỗi mục kiểm tra một file)
  - `apps/server/src/modules/alerts/run-checks.ts`
  - `apps/server/src/modules/alerts/alerts.repository.ts`, `alerts.service.ts`, `alerts.routes.ts`
  - `apps/server/src/jobs/alerts-check.ts`
- Modify: `apps/server/src/worker.ts`, `app.ts`, `index.ts`
- Test: `run-checks.test.ts`, `alerts.service.test.ts`

**Interfaces:**
- Produces:
  - `type Check = (ctx) => Promise<AlertFinding[]>`, với `AlertFinding { code; scope; severity; message; fixHint; fixPath }`.
  - Các mục kiểm tra, mỗi mục một file:

    | code | severity | khi nào |
    | --- | --- | --- |
    | `token_invalid` | `blocking` | trang có token hỏng, scope là page id |
    | `no_rule_with_pending` | `major` | trang có target `draft` mà không có quy tắc |
    | `recent_failures` | `major` | có target `failed` trong 24 giờ qua |
    | `disk_low` | `major` | ổ chứa `data/` còn dưới 5 GB (`fs.statfs`) |
    | `inbox_missing` | `minor` | `inboxDir` không tồn tại |
    | `telegram_not_connected` | `minor` | chưa nối Telegram |
    | `fb_publish_unconfirmed` | `minor` | do Task 7 ghi vào |
  - `runChecks(checks, repo, now)`:
    - finding mới thì insert;
    - finding đã có thì cập nhật `last_seen` và `count += 1`;
    - mục đang mở mà lần này không còn thì đặt `resolved_at`.

    Trả về danh sách finding **mới**, dùng để gửi Telegram.
  - Routes: `GET /api/alerts?state=open|history`, `POST /api/alerts/:id/dismiss`, `POST /api/alerts/run`.
  - `alerts-check` chạy theo cron `*/10 * * * *`.

- [ ] **Step 1: Write the failing tests.**
  - Lần chạy đầu có `token_invalid` cho p1 ⇒ 1 dòng mới, nằm trong danh sách trả về.
  - Lần chạy hai vẫn còn ⇒ `count 2`, danh sách mới rỗng.
  - Lần chạy ba hết lỗi ⇒ `resolved_at` khác null.
  - Mục đã ẩn (`dismissed`) mà vẫn còn ⇒ không hiện trong `open`, nhưng vẫn cập nhật `count`.
- [ ] **Step 2:** Chạy test. Expected: FAIL.
- [ ] **Step 3:** Viết code.
- [ ] **Step 4:** Chạy test. Expected: PASS.
- [ ] **Step 5:** Commit `feat(alerts): tự kiểm tra mỗi 10 phút, lưu lịch sử`.

### Task 11: Thông báo Telegram

**Files:**
- Create:
  - `apps/server/src/modules/telegram/telegram-client.ts`
  - `apps/server/src/modules/telegram/notifier.ts`
  - `apps/server/src/modules/telegram/telegram.routes.ts`
  - `apps/server/src/jobs/daily-summary.ts`
- Modify: `apps/server/src/modules/settings/settings.service.ts`, `apps/server/src/jobs/publish-target.ts` (báo khi `failed`), `apps/server/src/jobs/alerts-check.ts` (báo finding mới), `worker.ts`
- Test: `telegram-client.test.ts`, `notifier.test.ts`

**Interfaces:**
- Produces:
  - `createTelegramClient({ fetch, token })`, gồm:
    - `getUpdates(): Promise<{ chatId: string; title: string }[]>`
    - `send(chatId, text): Promise<void>`: dùng `parse_mode: 'HTML'`, escape `<>&`, timeout 10 giây.
  - `createNotifier({ settings, client, alerts, log })`, gồm `notifyFailed(target)`, `notifyAlerts(findings)` và `notifyDaily(stats)`.
    - Mọi lỗi đều bị bắt và **không** ném ra ngoài.
    - Lỗi gửi tạo (hoặc cập nhật) cảnh báo `minor` mã `telegram_send_failed`. Trong 1 giờ chỉ ghi một lần.
  - Routes:
    - `POST /api/telegram/detect-chat {botToken}` ⇒ danh sách chat lấy từ `getUpdates`
    - `POST /api/telegram/test`: gửi tin "Tool đã nối Telegram thành công"
  - `daily-summary` chạy theo cron `0 21 * * *`, chỉ khi `telegramDailySummary`. Nội dung gồm số bài đã đăng, lỗi, bỏ lỡ trong ngày, số bài chờ trong 24 giờ tới, và số cảnh báo đang mở.

- [ ] **Step 1: Write the failing tests** (`fetch` giả).
  - `send` escape đúng: nội dung `a<b` được gửi đi là `a&lt;b`.
  - `notifyFailed` khi `fetch` ném lỗi ⇒ không ném ra ngoài, có một cảnh báo `telegram_send_failed`. Gọi lần hai trong cùng giờ ⇒ không ghi thêm.
  - Chưa cấu hình bot ⇒ `notify*` không gọi `fetch`.
  - `getUpdates` trả 2 chat ⇒ đúng `chatId` và `title`.
- [ ] **Step 2:** Chạy test. Expected: FAIL.
- [ ] **Step 3:** Viết code.
- [ ] **Step 4:** Chạy test, rồi gửi thử bằng bot thật của người dùng. Expected: test PASS, tin nhắn tới được Telegram.
- [ ] **Step 5:** Commit `feat(telegram): báo lỗi, báo cảnh báo, tóm tắt hằng ngày`.

### Task 12: Dọn file đã đăng và xuất CSV

**Files:**
- Create:
  - `apps/server/src/modules/media/cleanup.ts`
  - `apps/server/src/jobs/media-cleanup.ts`
  - `apps/server/src/modules/posts/export-csv.ts`
  - migration xoá bảng `page_slots` (đã chuyển sang `schedule_rules` ở Task 2)
- Modify: `apps/server/src/modules/posts/targets.routes.ts`, `worker.ts`
- Test: `cleanup.test.ts`, `export-csv.test.ts`

**Interfaces:**
- Produces:
  - `findCleanable(repo, now, days): Promise<{ mediaId; path }[]>`: media mà **mọi** target của bài tương ứng đều đã `published` hoặc `cancelled`, và lần đăng cuối cũ hơn `days` ngày.
  - `cleanupMedia(deps, items)`:
    - xoá file, đặt `media.path = null` và `media.deleted_at`;
    - file không còn trên ổ thì vẫn cập nhật DB;
    - trả `{ deleted, freedBytes }`.
  - `media-cleanup` chạy theo cron `30 4 * * *` khi bật `autoCleanup`. Có thêm `POST /api/media/cleanup-now` để dọn ngay, bỏ qua số ngày.
  - `toCsv(rows: TargetDto[]): string`:
    - BOM `﻿`;
    - các cột: `Giờ hẹn, Trang, Loại, Trạng thái, Nội dung, Link bài, Lỗi, Đăng lúc`;
    - escape `"` bằng cách nhân đôi;
    - xuống dòng trong nội dung được giữ nguyên trong ô có ngoặc kép.
  - `GET /api/targets/export.csv?pageId&status&groupId` (cùng bộ lọc với danh sách), header `Content-Disposition: attachment; filename="hang-doi-<yyyyMMdd>.csv"`.

- [ ] **Step 1: Write the failing tests.**
  - Bài có 2 target, một `published` và một `queued` ⇒ media không được dọn.
  - Cả hai `published`, cũ 4 ngày, `days=3` ⇒ được dọn.
  - `toCsv` bắt đầu bằng `﻿`. Nội dung `Nói "chào"\nnhé` ⇒ ô `"Nói ""chào""\nnhé"`. Giờ `2026-12-08T01:00:00Z` ⇒ `08/12/2026 08:00`.
- [ ] **Step 2:** Chạy test. Expected: FAIL.
- [ ] **Step 3:** Viết code. Thêm cột `deleted_at` vào `media`, cho `path` nullable, và xoá `page_slots` trong cùng migration.
- [ ] **Step 4:** Chạy test. Expected: PASS.
- [ ] **Step 5:** Commit `feat: dọn file đã đăng, xuất CSV hàng đợi`.

### Task 13: Web cho Fanpage: chế độ đăng, quy tắc hẹn lịch, nhóm

**Files:**
- Create:
  - `apps/web/src/features/pages/ui/RulePanel.tsx`
  - `apps/web/src/features/pages/ui/PublishModePicker.tsx`
  - `apps/web/src/features/pages/ui/GroupManager.tsx`
  - `apps/web/src/features/pages/rules.api.ts`, `groups.api.ts`
- Modify: `apps/web/src/routes/fanpage.tsx`, `apps/web/src/features/pages/ui/PagesTable.tsx` (thành danh sách thẻ theo mockup 04). Bỏ `SlotsEditor` cũ và dùng lại phần khung giờ của nó bên trong `RulePanel`.
- Test: `RulePanel.test.tsx`, `PublishModePicker.test.tsx`

**Interfaces:**
- Produces, theo mockup 04:
  - Thẻ trang: avatar, tên, tóm tắt quy tắc, số bài chờ, nhóm, nhãn `TOOL ĐĂNG`/`FB TỰ ĐĂNG`, nhãn token.
  - Chọn được nhiều trang (giữ Shift hoặc kéo chuột qua các thẻ) để áp quy tắc một lần.
  - `PublishModePicker`: hai thẻ "Tool tự đăng" và "Facebook tự đăng", kèm câu giải thích như mockup. Khi đổi sang `tool` mà API trả về danh sách bài xoá lỗi thì hiện hộp thoại liệt kê các bài đó.
  - `RulePanel`:
    - chọn kiểu quy tắc (Khoảng nghỉ / Khung giờ cố định);
    - các nút chọn nhanh `INTERVAL_PRESETS`, có ô nhập số phút tuỳ ý;
    - bộ chỉnh khung giờ;
    - hai công tắc "Bài đầu tiên đăng ngay" và "Không đăng ban đêm (23:00–06:00)";
    - ghi chú "Đổi quy tắc chỉ áp dụng cho bài mới";
    - hiện nguồn của quy tắc (riêng của trang / theo nhóm / mặc định chung) và nút "Dùng quy tắc của nhóm".
  - `GroupManager`: tạo, đổi tên, xoá nhóm, kéo trang vào nhóm. Bộ lọc "Tất cả nhóm / Chưa thuộc nhóm / <nhóm>".

- [ ] **Step 1: Write the failing tests.**
  - `RulePanel`: chọn "Khoảng nghỉ", bấm `6 giờ`, bật "Không đăng ban đêm", bấm Lưu ⇒ `onSave` nhận `{type:'interval', intervalMinutes:360, firstPostImmediately:false, quietHours:true}`.
  - Khung giờ cố định mà danh sách rỗng ⇒ nút Lưu bị disable.
  - `PublishModePicker` nhận về `{ failed:[t1] }` khi đổi sang tool ⇒ hiện hộp thoại có `t1`.
- [ ] **Step 2:** Chạy test. Expected: FAIL.
- [ ] **Step 3:** Viết code.
- [ ] **Step 4:** Chạy test. Expected: PASS.
- [ ] **Step 5:** Commit `feat(web): fanpage với chế độ đăng, quy tắc hẹn lịch, nhóm`.

### Task 14: Web cho Kho nội dung và Thư mục nhập

**Files:**
- Create:
  - `apps/web/src/features/pools/pools.api.ts`, `ui/PoolList.tsx`, `ui/PoolItemsEditor.tsx`, `ui/PoolAssign.tsx`
  - `apps/web/src/features/inbox/inbox.api.ts`, `ui/InboxOverview.tsx`
  - `apps/web/src/routes/kho-noi-dung.tsx`, `apps/web/src/routes/thu-muc-nhap.tsx`
- Modify:
  - `apps/web/src/shared/ui/organisms/AppShell.tsx`: menu thành `01 Tổng quan · 02 Soạn bài · 03 Hàng đợi · 04 Fanpage · 05 Kho nội dung · 06 Thư mục nhập · 07 Cảnh báo · 08 Cài đặt`, có số cảnh báo đang mở cạnh mục 07
  - `apps/web/src/features/composer/ui/ComposerForm.tsx`: ghi chú "Để trống sẽ bốc từ kho X"
- Test: `PoolItemsEditor.test.tsx`, cập nhật test `AppShell`

**Interfaces:**
- Produces:
  - Kho nội dung có ba tab: Caption, Comment, Link. Mỗi kho hiện danh sách mục và cho dán nhiều dòng (mỗi dòng một mục; dòng trống bị bỏ). Có nút xem biến thể spintax và phần gán kho cho trang hoặc nhóm.
  - Thư mục nhập:
    - hiện đường dẫn gốc, các nút "Mở thư mục", "Tạo lại thư mục", "Đổi thư mục" (lưu `inboxDir`);
    - danh sách thư mục con với số file đang chờ;
    - nhật ký nhập gần đây (đã nhập / trùng / bỏ qua kèm lý do).
- [ ] **Step 1: Write the failing test.** Dán `"a\n\n b \n{c|d}"` ⇒ `onAdd` nhận `['a','b','{c|d}']`.
- [ ] **Step 2:** Chạy test. Expected: FAIL.
- [ ] **Step 3:** Viết code.
- [ ] **Step 4:** Chạy test. Expected: PASS.
- [ ] **Step 5:** Commit `feat(web): kho nội dung, thư mục nhập, menu đầy đủ`.

### Task 15: Web cho Cảnh báo, Cài đặt mở rộng, Hàng đợi và Tổng quan bổ sung

**Files:**
- Create:
  - `apps/web/src/features/alerts/alerts.api.ts`, `ui/AlertList.tsx`
  - `apps/web/src/routes/canh-bao.tsx`
  - `apps/web/src/features/settings/ui/TelegramSettings.tsx`, `ui/CleanupSettings.tsx`, `ui/SchedulingDefaults.tsx`
- Modify:
  - `apps/web/src/routes/cai-dat.tsx`
  - `apps/web/src/features/queue/ui/QueueTable.tsx`
  - `apps/web/src/features/dashboard/ui/DashboardCards.tsx`
- Test: `AlertList.test.tsx`, `TelegramSettings.test.tsx`

**Interfaces:**
- Produces:
  - **Cảnh báo:**
    - ba ô đếm theo mức độ (Chặn đứng / Nặng / Nhắc nhở);
    - hai tab "Đang có" và "Lịch sử";
    - mỗi mục có cách sửa, nút "Tới chỗ sửa" (`fixPath`) và nút "Ẩn";
    - nút "Kiểm tra lại ngay".
  - **Cài đặt:**
    - Telegram theo ba bước: dán Bot Token, bấm "Tự lấy Chat ID" rồi chọn chat, bấm "Gửi thử". Kèm công tắc tóm tắt 21:00.
    - Dọn file: công tắc và số ngày.
    - Lịch mặc định: chế độ đăng mặc định, quy tắc mặc định chung (dùng lại `RulePanel`), `missedPolicy`, `missed_grace_hours`, giãn cách.
    - Thư mục nhập: nguồn caption.
  - **Hàng đợi:**
    - thêm nút lọc `Hẹn trên FB` và `Nháp`, lọc theo nhóm;
    - nút "Xuất CSV" (tải file theo bộ lọc đang chọn), nút "Dọn file đã đăng" (hỏi xác nhận rồi gọi `cleanup-now`);
    - dòng có `note` `fb_schedule_unsupported` hiện chú thích "Loại bài này Facebook không cho hẹn, tool sẽ tự đăng";
    - dòng `draft` có nút "Xếp lịch".
  - **Tổng quan** (mockup 01): số bài trong 24 giờ tới tách thành "N Tool đăng · M đã hẹn trên Facebook"; thẻ cảnh báo lấy mục nặng nhất đang mở.

- [ ] **Step 1: Write the failing tests.**
  - `AlertList` có 1 `blocking` và 2 `minor` ⇒ ô đếm hiện đúng 1/0/2. Bấm Ẩn ⇒ gọi `dismiss(id)`.
  - `TelegramSettings`: chưa có Chat ID ⇒ nút "Gửi thử" bị disable. `detect-chat` trả 1 chat ⇒ tự chọn chat đó.
- [ ] **Step 2:** Chạy test. Expected: FAIL.
- [ ] **Step 3:** Viết code.
- [ ] **Step 4:** Chạy test. Expected: PASS.
- [ ] **Step 5:** Commit `feat(web): cảnh báo, telegram, dọn file, lịch mặc định, hàng đợi mở rộng`.

### Task 16: Kiểm chứng thật (cần người dùng)

- [ ] **Step 1:** Chạy `pnpm typecheck && pnpm lint && pnpm test`. Expected: tất cả qua.
- [ ] **Step 2 (FB tự đăng):** Đặt trang test sang `facebook`, soạn một bài chữ và một bài ảnh hẹn sau 20 phút, có comment đầu bài.
  - Tắt máy (hoặc dừng toàn bộ tool) trong lúc chờ. Expected: bài vẫn lên đúng giờ.
  - Bật lại. Expected: comment được đăng bù, target thành `published`.
- [ ] **Step 3 (đổi chế độ):** Hẹn 2 bài trên Facebook, đổi trang về `tool`. Expected: hai bài biến mất khỏi danh sách hẹn trên Facebook, Hàng đợi hiện `queued`, tới giờ tool tự đăng, không có bài nào bị trùng.
- [ ] **Step 4 (quy tắc và dời bài):** Đặt quy tắc mỗi 20 phút, bật "Không đăng ban đêm". Xếp 3 bài, dừng worker 1 giờ rồi bật lại với `missed_grace_hours` tạm đặt bằng 0. Expected: các bài được dời sang các khung kế tiếp, không dồn vào một khung.
- [ ] **Step 5 (thư mục nhập):** Thả 3 video dọc vào thư mục nhóm có 2 trang, rồi thả lại một file trùng. Expected: tạo 3 bài chia cho 2 trang, file trùng bị bỏ qua.
- [ ] **Step 6 (cảnh báo và Telegram):** Làm hỏng token trang test (gỡ quyền app). Expected: trong 10 phút có cảnh báo `token_invalid` trên app và tin nhắn Telegram.
- [ ] **Step 7:** Ghi kết quả vào `docs/notes/` rồi commit `docs: kết quả kiểm chứng kế hoạch C`.
