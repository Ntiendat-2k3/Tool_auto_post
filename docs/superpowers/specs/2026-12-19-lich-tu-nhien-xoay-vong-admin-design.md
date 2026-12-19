# Bỏ nhóm trang · Lịch "Tự nhiên" · Xoay vòng quản trị viên — Thiết kế

Ngày: 2026-12-19

## 1. Mục đích và lý do

Người dùng vận hành ~25 fanpage, mỗi trang một chủ đề riêng, mỗi trang 2–3 bài/ngày,
mỗi video chỉ đăng lên đúng một trang. Họ muốn:

- Nhịp đăng trông như người quản lý thật, để Facebook không coi trang là đăng
  tự động hàng loạt rồi bóp tương tác.
- Một fanpage có nhiều quản trị viên thật; tool xoay vòng tài khoản dùng để đăng
  thay vì một tài khoản đăng mãi.
- Bỏ tính năng nhóm trang vì không hợp cách vận hành (mỗi trang một chủ đề).

Sự thật kỹ thuật đã thống nhất với người dùng (đưa vào để người làm không hứa quá):

- Đăng qua Graph API thì bài luôn hiện dưới tên **trang**; Facebook vẫn biết bài đi
  qua app. Không giả "người bấm tay" được.
- Xoay vòng quản trị viên chỉ đổi page token dùng để gọi API. Lợi ích chắc chắn là
  **dự phòng** (một tài khoản bị khóa/hết token thì trang vẫn đăng), không có bằng
  chứng công khai là nó tăng tương tác.
- Nhãn "Nội dung gốc của …" là so khớp nội dung, không liên quan nhịp đăng.

## 2. Mục tiêu / Không làm / Không được xảy ra

**Mục tiêu**
1. Xoá hoàn toàn nhóm trang mà không trang nào mất lịch hay mất kho nội dung.
2. Loại quy tắc mới "Tự nhiên": mỗi ngày số bài và giờ đăng ngẫu nhiên trong khung
   hoạt động của trang.
3. Toàn hệ thống: hai bài bất kỳ (khác trang) không đăng sát nhau.
4. Quy tắc cũ ("cách N phút", "khung cố định") có độ lệch ngẫu nhiên thay vì đúng phút.
5. Nhiều tài khoản Facebook (quản trị viên thật), mỗi trang có nhiều page token, xoay
   vòng khi đăng, tự chuyển tài khoản khi token lỗi.

**Không làm**
- Tự điều khiển trình duyệt, tài khoản ảo, proxy, vượt captcha, giả thiết bị — mọi
  thứ nhằm qua mặt hệ thống chống spam của Facebook.
- Gỡ nhãn "Nội dung gốc"; chỉnh sửa video để né so khớp.
- Giới hạn số bài theo từng tài khoản (có thể làm sau).

**Không được xảy ra (dù chạy "đúng")**
- Sau khi bỏ nhóm, trang đang kế thừa quy tắc/kho từ nhóm bị rơi về quy tắc chung
  hoặc mất caption/bình luận.
- Một token chết làm bài bị `failed` trong khi trang còn token khác dùng được.
- Lịch tự nhiên làm bài bị dồn sang hôm sau vô hạn, hoặc bài đã hẹn bị xáo giờ mỗi
  lần mở trang.

## 3. Hiện trạng (đã đọc code)

- **Nhóm** (`page_groups`, `pages.group_id`) dính vào:
  - quy tắc: `rules.repository.ts effectiveWithSource()` → `resolveEffective({page, group, global})`;
  - kho nội dung: `pools.repository.ts effectiveAssignment()/effectivePoolId()` lấy gán
    của nhóm khi trang không có gán riêng; `pool_assignments.owner_type = 'group'`;
  - inbox: thư mục `group_<tên>` chia video cho các trang trong nhóm
    (`folder-names.ts`, `inbox.service.ts` ~L278–291, `video_imports.group_id`);
  - bio hàng loạt: `bio_batches.scope = 'group'`, `bio_batches.group_id`;
  - lọc hàng đợi theo nhóm (`targets.repository.ts list({groupId})`, `targets.routes.ts`);
  - web: `GroupManager.tsx`, `groups.api.ts`, `PagesTable`, `RulePanel`, `PoolAssign`,
    `PoolManager`, `ContentByPage`, `BioBatchModal`, `QueueTable`, `InboxOverview`,
    `VideoLibrary`, routes `fanpage.tsx`, `hang-doi.tsx`; shared `groups/group.schema.ts`.
- **Quy tắc**: `ScheduleRule = interval | fixed_slots` (shared `schedule-rule.schema.ts`),
  tính giờ ở `scheduling/next-rule-slot.ts`, gọi từ `plan-schedule.ts planByRule()`
  và `jobs/reschedule-missed.ts`. Interval và fixed_slots ra **đúng phút**. Chỉ đường
  inbox (`inbox.service.ts plan()`) cộng thêm lệch 0–12 phút. `quietHours` là tuỳ chọn.
- **Giãn cách khi đăng**: `jobs/publish-target.ts` bước 4 dời bài nếu cùng trang vừa
  đăng chưa đủ `spacingMinMinutes` (settings). Không có giãn cách giữa các trang.
- **Token**: `pages.access_token` (mã hoá) — một token mỗi trang, lấy từ một user token
  dán lúc nhập trang (`pages.service.ts importPages()` → `/me/accounts`). User token
  **không** được lưu. `getPageToken(pageId)` được gọi ở: `publish-target`, `backfill-comment`,
  `bio-batch`, `confirm-fb-published`, `post-due-comment`, `fb-schedule-sync`, `container.ts`
  (insights). Kiểm tra token bằng `/debug_token` (`pages.service.ts` ~L270) đặt trang
  `token_invalid`.

## 4. Cách tiếp cận đã cân nhắc

**Lịch tự nhiên**
- A. Chỉ thêm độ lệch vào quy tắc cũ + giãn cách giữa trang. Nhỏ, nhưng mỗi ngày vẫn
  cùng khuôn.
- **B. (đã chọn)** Loại quy tắc mới "Tự nhiên" (số bài/ngày dạng khoảng, khung hoạt động,
  khoảng cách tối thiểu) + giãn cách toàn hệ thống + độ lệch cho quy tắc cũ. Mỗi ngày
  mỗi trang một nhịp khác, giống đăng tay.

**Xoay vòng quản trị viên**
- **A. (đã chọn)** Quản lý theo tài khoản: bảng tài khoản + page token theo cặp
  (trang, tài khoản). Biết token nào của ai, một tài khoản chết thấy ngay trang nào ảnh hưởng.
- B. Nhiều page token mỗi trang, không có khái niệm tài khoản. Đơn giản nhưng phải dán
  lại từng trang khi một người hết token, không biết token của ai.

**Thứ tự**: Giai đoạn 1 bỏ nhóm → Giai đoạn 2 lịch tự nhiên → Giai đoạn 3 xoay vòng.
Mỗi giai đoạn deploy được riêng.

## 5. Giai đoạn 1 — Bỏ nhóm trang

### 5.1 Migration dữ liệu (một migration Drizzle, chạy trong transaction)
1. Với mỗi trang có `group_id` và nhóm có dòng `schedule_rules(owner_type='group')`:
   nếu trang **chưa có** dòng `owner_type='page'` thì chèn bản sao quy tắc (giữ `enabled`).
2. Với mỗi trang có `group_id`, với từng `kind` mà nhóm có `pool_assignments`: nếu trang
   chưa có dòng `owner_type='page'` cùng `kind` thì chèn bản sao (mọi cột: `pool_id`,
   `mode`, `link_pool_id`, `comment_count`, `image_*`…). Trạng thái xoay vòng/con trỏ
   của kho (nếu có bảng/cột lưu vị trí theo owner) cũng chép theo — người làm kiểm tra
   `pick-rotating.ts` và schema `pool-*` để chép đủ.
3. Xoá mọi dòng `owner_type='group'` ở `schedule_rules` và `pool_assignments`.
4. `bio_batches`: đổi `scope='group'` thành `scope='pages'` (giá trị tương ứng "chọn
   trang" hiện có trong `BioBatchDto['scope']`); bỏ cột `group_id`.
5. Bỏ cột `pages.group_id`, `video_imports.group_id`; drop bảng `page_groups`.
6. Thu hẹp kiểu `owner_type` về `'page'` (trong TS; DB giữ `text`).

### 5.2 Code
- Xoá module `groups` (server), route đăng ký trong `app.ts`/`container.ts`, shared
  `groups/*`, web `GroupManager`, `groups.api.ts` và mọi chỗ chọn/lọc theo nhóm.
- `resolveEffective` còn hai mức: trang → mặc định chung. `RuleSource` bỏ `'group'`.
- `pools.repository`: hiệu lực = gán của trang; bỏ nhánh nhóm.
- Inbox: bỏ `group_` trong `parseFolderName` và nhánh chia theo nhóm. Thư mục
  `group_*` còn sót trên đĩa: watcher **không động vào file**, ghi vào nhật ký nhập gần
  đây (`recent`) "bỏ qua: thư mục nhóm đã bỏ, chuyển video sang thư mục trang".
- Bio hàng loạt: chỉ còn chọn trang trực tiếp (và "tất cả" nếu đang có).
- Hàng đợi: bỏ bộ lọc nhóm.

### 5.3 Xong khi
Trước/sau migration, với mọi trang: quy tắc hiệu lực và kho hiệu lực (mỗi `kind`)
giống hệt nhau. Có test DB cho migration (trang kế thừa nhóm, trang có riêng, trang
không nhóm).

## 6. Giai đoạn 2 — Lịch "Tự nhiên"

### 6.1 Quy tắc mới
Thêm vào `scheduleRuleSchema` (shared):

```ts
naturalRuleSchema = z.object({
  type: z.literal('natural'),
  postsPerDay: z.object({ min: int 1..10, max: int 1..10 }), // max >= min
  windows: z.array(z.object({ start: 'HH:mm', end: 'HH:mm' })).min(1), // start < end, không chồng nhau
  minGapMinutes: int 30..720,
  firstPostImmediately, quietHours,   // giữ trường chung; quietHours vô nghĩa khi
                                      // windows đã nằm ngoài 23–06, vẫn áp dụng nếu bật
})
```

Mặc định gợi ý trên UI: 2–3 bài/ngày; khung 07:00–09:00, 11:00–13:00, 19:00–22:00;
cách nhau tối thiểu 120 phút.

### 6.2 Thuật toán (trong `next-rule-slot.ts`, nhánh `natural`)
Đầu vào bổ sung: `pageId` (để gieo ngẫu nhiên ổn định) và `globalBusy: Date[]`
(mọi bài đã hẹn của mọi trang, xem 6.3).

1. **Hạn mức ngày ổn định**: số bài của trang trong ngày D (theo giờ VN) =
   `min + floor(seededRandom(pageId, D) * (max - min + 1))`. Gieo theo (trang, ngày) để
   lập lại lịch nhiều lần vẫn ra cùng hạn mức — không xáo trộn.
2. **Lấp ngày sớm nhất còn chỗ, không chỉ nối sau bài cuối.** Nhánh `natural` bỏ qua
   `lastScheduled`; chỉ dùng `busy` (mọi bài của trang). Bắt đầu từ ngày của `now`.
   Với mỗi ngày D (tối đa 14 ngày):
   - `n` = số bài `busy` của trang trong D, `q` = hạn mức D; nếu `n >= q` → sang ngày sau;
   - **chia đều để đạt hạn mức**: ghép các `windows` của D thành một trục phút liên tục,
     chia thành `q` đoạn bằng nhau; bài mới thuộc đoạn thứ `k` = đoạn đầu tiên chưa có
     bài `busy` nào (theo thứ tự thời gian);
   - tập ứng viên = các phút trong đoạn `k`, ≥ `now`, cách mọi bài `busy` của trang
     ≥ `minGapMinutes`, cách mọi `globalBusy` ≥ `globalGapMinutes`;
   - chọn **ngẫu nhiên đều** một phút trong tập ứng viên (dùng `rng` truyền vào — giờ
     ngẫu nhiên, hạn mức ổn định);
   - đoạn `k` rỗng → thử các đoạn trống còn lại của D theo thứ tự, rồi mới sang ngày sau.
   Lưu ý: `minGapMinutes` có thể ngăn đạt hạn mức nếu khung quá hẹp; UI cảnh báo khi
   `q_max` đoạn đều nhau ngắn hơn `minGapMinutes` (ví dụ mặc định: tổng khung 7 giờ /
   3 = 140 phút < 180 → UI gợi ý giảm khoảng cách xuống ≤ 120 phút). Mặc định 6.1
   đổi `minGapMinutes` thành **120**.
3. Hết 14 ngày không có → `ScheduleError('no_slots')` như quy tắc khung cố định.

Giờ đã hẹn **không** bị tính lại khi mở trang; chỉ tính khi lập lịch bài mới hoặc dời
bài quá hạn (`reschedule-missed`), như hiện nay.

### 6.3 Giãn cách toàn hệ thống
- Setting mới `globalGapMinutes` (mặc định 4; 0 = tắt) trong `settings.schema.ts`.
- Lúc lập lịch: các đường gọi `planSchedule`/`nextRuleSlot` (`posts.service.preview`,
  `targets.service.schedule`, `inbox.service.plan`, `reschedule-missed`) nạp thêm
  `globalBusy` = `scheduled_at` của mọi target cùng tập trạng thái mà `busyByPage` đang
  đếm (`queued`, `publishing`, `scheduled_on_fb`), mọi trang, trong cửa sổ
  [now − 1 ngày, now + 15 ngày]. Áp cho **cả ba** loại quy tắc (với interval/fixed:
  nếu mốc tính ra trùng khoảng cấm thì đẩy lên tới phút hợp lệ gần nhất phía sau).
- Lúc đăng (`publish-target.ts` bước 4): ngoài kiểm tra cùng trang, nếu có bài của
  trang khác `published_at` trong `globalGapMinutes` gần nhất thì dời bài thêm
  `globalGapMinutes + rng()*globalGapMinutes` phút. Chỉ áp cho `publishMode='tool'`;
  bài hẹn sẵn trên Facebook (`publishMode='facebook'`) đã được giãn lúc lập lịch.

### 6.4 Độ lệch cho quy tắc cũ
- Setting mới `jitterMinutes` (mặc định 15; 0 = tắt). `nextRuleSlot` cộng lệch ngẫu nhiên
  đều trong [0, jitterMinutes] cho `interval` và `fixed_slots` (chỉ cộng về sau, để không
  rơi trước `now` hay trước khoảng cách tối thiểu). Không áp cho `natural`.
- Bỏ `JITTER_MINUTES` riêng ở `inbox.service.ts` — dồn về một chỗ.
- Quy tắc mới tạo trên UI: `quietHours` mặc định bật.

### 6.5 Giao diện
- `RulePanel`: thêm lựa chọn "Tự nhiên" bên cạnh "Cách N phút"/"Khung cố định": hai ô
  số bài/ngày (từ–đến), danh sách khung giờ (thêm/xoá), ô khoảng cách tối thiểu.
  Dòng xem trước: "Dự kiến 3 ngày tới" liệt kê giờ mẫu (gọi `preview` hiện có).
- Trang cài đặt: hai ô `globalGapMinutes`, `jitterMinutes`.

### 6.6 Xong khi
Test thuần cho nhánh `natural`: hạn mức ổn định theo (trang, ngày); không vượt hạn mức;
luôn trong khung; tôn trọng `minGap` và `globalGap`; khung kín → ngày sau; 14 ngày kín →
`no_slots`. Test giãn cách toàn hệ thống cho interval/fixed và ở bước đăng.

## 7. Giai đoạn 3 — Xoay vòng quản trị viên

### 7.1 Dữ liệu
```
fb_accounts
  id            text PK      -- Facebook user id
  name          text
  user_token    text         -- mã hoá, long-lived; null với tài khoản backfill
  status        'active' | 'token_invalid' | 'disabled'
  last_checked_at, created_at, updated_at

page_tokens
  page_id       text FK pages.id
  account_id    text FK fb_accounts.id
  access_token  text         -- mã hoá
  status        'active' | 'invalid'
  last_used_at  timestamptz null
  last_error    text null
  PK (page_id, account_id)

post_targets.published_by_account_id  text null FK fb_accounts.id
```

### 7.2 Thêm tài khoản
- Màn mới "Tài khoản Facebook" (trong route Fanpage): dán user token → server đổi sang
  long-lived (`/oauth/access_token` như `fetchAccounts`), gọi `/me?fields=id,name` và
  `/me/accounts?fields=id,name,picture{url},access_token,tasks`.
- Upsert `fb_accounts`; với mỗi trang **đã có trong tool** mà tài khoản quản trị và
  `tasks` có `CREATE_CONTENT`: upsert `page_tokens` (status `active`). Trang chưa có
  trong tool: hiện danh sách để chọn nhập (tái dùng luồng `importPages`, nhưng ghi
  token vào `page_tokens`).
- Nút "Làm mới" mỗi tài khoản: dùng `user_token` đã lưu để quét lại `/me/accounts`.
- Xoá tài khoản: xoá `page_tokens` của nó; trang nào hết token → `token_invalid`.

### 7.3 Chuyển dữ liệu cũ
Migration + job một lần: với mỗi `pages.access_token`, gọi `/debug_token` lấy `user_id`;
tạo `fb_accounts(id=user_id, name=user_id, user_token=null, status='active')` nếu chưa
có, rồi chèn `page_tokens`. Tên thật được điền khi người dùng dán lại token tài khoản đó.
Token không giải được (`debug_token` báo invalid) → `page_tokens.status='invalid'`.
Sau khi Giai đoạn 3 chạy ổn, cột `pages.access_token` bị bỏ ở migration kế tiếp
(người làm quyết định thời điểm; trong giai đoạn chuyển tiếp không đọc cột này nữa).

### 7.4 Chọn token (thay `getPageToken`)
- `pages.pickToken(pageId): { token, accountId }`: trong các `page_tokens` `active` của
  trang mà tài khoản cũng `active`, chọn dòng có `last_used_at` cũ nhất (null trước),
  hoà thì ngẫu nhiên. Cập nhật `last_used_at` **chỉ khi đăng bài chính thành công**.
- Đăng bài (`publish-target`): dùng `pickToken`; thành công ghi
  `published_by_account_id`.
- Các việc khác trên bài đã đăng/đã hẹn (bình luận, xác nhận, sửa/xoá lịch trên
  Facebook, bio, insights): dùng `pickToken` nhưng **không** cập nhật `last_used_at` —
  page token nào của trang cũng thao tác được bài của trang.
- Lỗi token (`GraphError.kind === 'token'`, hoặc lỗi quyền 10/200): đánh `page_tokens`
  đó `invalid` + `last_error`, **thử ngay token kế tiếp trong cùng lần chạy** (không
  tăng `attempts`). Hết token → trang `token_invalid`, target `failed` như hiện nay.
  Mỗi lần một token bị đánh invalid gửi Telegram (notifier hiện có): "Tài khoản X mất
  quyền đăng trang Y".
- Kiểm tra định kỳ (job alerts hiện có): `/debug_token` từng `page_tokens` mỗi ngày;
  hợp lệ lại thì bật về `active`.
- **Ý nghĩa `fb_accounts.status`**: chỉ phản ánh `user_token` (dùng cho nút "Làm mới"
  và nhập trang). User token long-lived hết hạn ~60 ngày nhưng page token lấy từ nó
  vẫn dùng được, nên `user_token` hết hạn → `token_invalid` **không** loại page token
  khỏi vòng xoay; UI nhắc "dán lại token để làm mới danh sách trang". Chỉ
  `status='disabled'` (người dùng tự tắt tài khoản) mới loại khỏi vòng xoay. Khả năng
  đăng chỉ dựa vào `page_tokens.status`.
- **Trang `publishMode='facebook'`** (hẹn giờ trên Facebook): "bài chính" = lần đẩy lịch
  (`push-fb-schedule`). Ghi `last_used_at` và `published_by_account_id` khi đẩy thành
  công. Khi một `page_tokens` bị đánh `invalid`, job đồng bộ lịch (`fb-schedule-sync`)
  dùng token khác của trang kiểm tra các bài `scheduled_on_fb` đã đẩy bằng tài khoản đó:
  bài còn trên Facebook thì giữ nguyên; bài đã mất thì đưa về `queued` để đẩy lại bằng
  token khác. `confirm-fb-published` chỉ dùng `pickToken` để đọc, không đổi vòng xoay.

### 7.5 Giao diện
- Bảng trang: cột "Quản trị viên" (số token active / tổng, hover thấy tên).
- Màn tài khoản: tên, trạng thái, số trang, lần kiểm tra cuối, nút làm mới/xoá.
- Hàng đợi/lịch sử: hiện "Đăng bởi: tên tài khoản".

### 7.6 Xong khi
Test: xoay vòng đều giữa 2–3 token; token lỗi → chuyển token khác cùng lần chạy và đăng
thành công; hết token → `failed` + trang `token_invalid`; thao tác phụ không đổi vòng xoay.

## 8. Ràng buộc chung
- Monorepo hiện có (Fastify/Drizzle/pg-boss server, React web, `@tap/shared` zod schema).
- Múi giờ mặc định `Asia/Ho_Chi_Minh`.
- Token luôn mã hoá bằng `cipher` hiện có; mọi thông báo lỗi đi qua `scrubToken`.
- Test: chỉ happy-path (theo yêu cầu người dùng), ngoại trừ test migration ở 5.3 và
  nhánh chuyển token ở 7.6 vì đó là mục "không được xảy ra".

## 9. Các quyết định của người viết (người dùng chưa xác nhận riêng)
- `globalGapMinutes` mặc định 4, `jitterMinutes` mặc định 15, khung mặc định của
  "Tự nhiên" như 6.1.
- Thư mục `group_*` còn sót: chỉ cảnh báo, không tự chuyển file.
- Bio `scope='group'` cũ đổi thành chọn trang.
- Vòng xoay theo "dùng lâu nhất chưa dùng", chỉ tính bài đăng chính.
- Tài khoản từ token cũ được tạo tự động, tên tạm là user id.
- Lịch "Tự nhiên" lấp ngày sớm nhất còn chỗ và chia khung thành các đoạn đều theo hạn
  mức, để thật sự đạt 2–3 bài/ngày; khoảng cách tối thiểu mặc định 120 phút.
- User token tài khoản hết hạn không chặn đăng; chỉ page token lỗi hoặc tài khoản bị
  tắt mới bị loại khỏi vòng xoay.
- Trang hẹn giờ trên Facebook: tính lượt xoay lúc đẩy lịch; token chết thì kiểm tra và
  đẩy lại bài bị mất bằng token khác.

## 10. Để người làm tự quyết
- Cách hiển thị danh sách khung giờ trên UI, tên file/hàm mới.
- Cách viết bộ gieo ngẫu nhiên ổn định (vd hash FNV của `pageId|yyyy-mm-dd`).
- Truy vấn `globalBusy` tối ưu (index trên `post_targets(status, scheduled_at)` nếu cần).
- Thời điểm bỏ cột `pages.access_token`.
