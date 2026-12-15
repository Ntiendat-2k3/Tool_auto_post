# Thiết kế Đợt 1: Kho Nội dung nâng cao, Kho Link & Spintax mở rộng

Ngày: 2026-12-15
Nền tảng sẵn có: `docs/superpowers/specs/2026-12-08-dang-bai-facebook-design.md` (mục 6.4, 9.4–9.6) và tài liệu phân tích LoHa Page 6.3.2.

---

## 1. Mục đích & Vì sao tách Đợt 1

Nâng cấp hệ thống **Kho nội dung (`pools`)**, **Spintax** và **luồng lấy caption/link khi nhập file (`inbox`) / soạn bài (`composer`)** lên tương đương phần lõi Cấu Hình Post & Link của LoHa 6.3.2, mà **chưa đụng tới Graph API publisher hay worker đăng bài**.

Tách riêng Đợt 1 vì:
- Toàn bộ thay đổi nằm gọn trong `packages/shared`, module `pools` / `inbox` / `settings` và giao diện Kho nội dung / Trang / Nhóm.
- Có thể kiểm thử độc lập bằng Vitest + test Postgres hiện có, chạy dùng ngay trên luồng đăng bài đã ổn định.
- Đợt 2 (Comment nâng cao nhiều câu / đính ảnh / rải bù) và Đợt 3 (Bio Pool & AI viết Content) sẽ dựng trực tiếp lên nền dữ liệu của Đợt 1.

---

## 2. Mục tiêu / Không làm / Coi là thất bại

### Mục tiêu
1. **Kho `random` vs `sequential` (Khớp STT):**
   - Kho `caption` và `comment` hỗ trợ 2 chiến lược (`strategy`: `'random' | 'sequential'`).
   - Hỗ trợ nhập nhiều block cách nhau **1 dòng trắng** (cho phép xuống dòng bên trong mỗi mục), thao tác **thêm (`append`)**, **thay thế toàn bộ (`replace`)**, **xoá sạch mục (`clear`)**, và **import `.txt` / `.csv`** (đọc cả STT `N.` trong `.txt` và cột `STT,NoiDung` trong `.csv`).
   - Cho phép **chuyển cột** (`random` ↔ `sequential`) mà giữ nguyên các mục đang có.
2. **Liên kết `Link Pool` & Định dạng link theo domain:**
   - Cho phép gắn tối đa 1 `Link Pool` vào một `Content Pool` (`caption`) hoặc `Comment Pool` (`comment`); một `Link Pool` có thể phục vụ nhiều kho.
   - Khi tạo bài (`inbox` và `composer`) dùng `Content Pool` đã gắn `Link Pool`, link được tự thay vào `{link}` (nếu có) hoặc nối vào cuối caption **trước khối `#hashtag`**.
   - Bảng quy tắc **Định dạng link theo domain** (`domain`, `prefix`, `includeSubdomains`) + hàm tách/dựng lại URL từ tên tệp bị lược ký tự `:`, `/`, `?` (như `httpsphim.sbsarticleco-gai-nam-ay` → `https://phim.sbs/article/co-gai-nam-ay`), kèm API tách gợi ý từ link mẫu và thử tại chỗ.
3. **Cấu hình lấy Content theo Page / Nhóm & Gán hàng loạt:**
   - Mỗi Page và Nhóm trang đặt được chế độ lấy caption (`contentMode`):
     - Chọn **"Dùng chung với nhóm trang"** (chỉ cho Page) → xoá cấu hình riêng của Page để kế thừa từ Nhóm.
     - `'filename'`: lấy từ tên tệp (bỏ phần mở rộng, chuẩn hoá `_`/`-`).
     - `'random'`: bốc xoay vòng không lặp từ kho `caption` loại `random`.
     - `'sequential'`: lấy đúng mục có `seq` trùng số đầu tên tệp (vd `7_video.mp4` → `seq = 7`). Nếu tên tệp không có số đầu hoặc kho thiếu `seq` đó → **bỏ qua file** (chuyển sang `_bo_qua` và ghi rõ lý do vào `inbox_recent`, không mở thêm luồng cảnh báo/Telegram mới ở Đợt 1).
     - `'filename_link'` / `'filename_link_inline'`: caption là tên tệp + 1 link bốc xoay vòng từ `Link Pool` được gán (xuống dòng riêng hoặc cùng 1 dòng cách 1 dấu cách, trừ khi tên tệp có `{link}`; đặt trước `#hashtag` cuối tên tệp nếu có).
     - Khi cả Page và Nhóm đều chưa cấu hình `caption` → rơi về `settings.inboxCaptionSource` (giữ tương thích v1).
     - Khi kho `random` rỗng (0 mục) → rơi về tên tệp; khi `Link Pool` rỗng → vẫn đăng caption bình thường không kèm link và ghi chú ở `inbox_recent`.
   - Hỗ trợ **gán cấu hình hàng loạt** cho nhiều Page hoặc nhiều Nhóm (kèm dán danh sách ID).
4. **Spintax & Token mở rộng:**
   - Giữ nguyên `{a|b|c}` lồng nhau và escape `\`.
   - Bổ sung `[r]` (icon ngẫu nhiên mọi bộ), `[r0]`..`[r8]` (9 bộ icon chủ đề), `[n]` (chữ số `0–9`), `[w]` (chữ cái `a–z`), `[d]` (ngày `DD/MM/YYYY` theo `Asia/Ho_Chi_Minh`), `[t]` (giờ `HH:mm:ss` theo `Asia/Ho_Chi_Minh`).
   - Bổ sung thay thế `{caption}` (phần chữ caption gốc của bài vừa tạo **trước khi nối link**, đã cắt `#hashtag`, dùng cho comment) và `{link}` (bốc 1 link từ `Link Pool` gắn với `Comment Pool`, nếu không có thì fallback sang kho `link` gán cho Page/Nhóm; chỉ tiêu thụ `usedRound` khi chuỗi thực sự có `{link}`).
   - Giữ nguyên các token lạ như `[HD]`, `[1080p]`.

### Không làm ở Đợt 1
- Rải nhiều comment mỗi bài (`count`), đính ảnh trong comment (`image_mode`), rải bù comment cho bài đã đăng (`backfill-comment`) → thuộc **Đợt 2**.
- `Bio Pool` (tiểu sử trang) và `AI viết Content` → thuộc **Đợt 3**.
- Token chỉ dùng cho auto-reply (`[f]`, `[u]`, `[g]`) → để khi làm auto-reply.
- Đọc/chép code hay asset từ `_reference/`.

### Coi là thất bại nếu
- Chuyển kho `random` ↔ `sequential` làm mất dữ liệu item hoặc mất `usedRound`.
- Chế độ `sequential` lấy nhầm câu hoặc tự fallback sang câu khác khi thiếu `seq` (phải bỏ qua file và báo rõ).
- `filename_link` ghép link **sau** hashtag cuối bài thay vì **trước** hashtag.
- Mọi tính toán thuần (spintax, tách block, parser `.txt`/`.csv`, tái tạo link theo domain, chèn link trước hashtag, lấy số STT từ tên tệp) truy cập DB hoặc không test được bằng unit test thuần.

---

## 3. Ràng buộc kỹ thuật

- Tuân thủ kiến trúc monorepo hiện tại (`packages/shared`, `apps/server` Hono + Drizzle Postgres, `apps/web` React + Ant Design).
- Múi giờ chuẩn `Asia/Ho_Chi_Minh` cho `[d]` và `[t]`.
- Chuyển đổi dữ liệu tương thích ngược với dữ liệu v1 đang có trong Postgres: mọi kho cũ mặc định `strategy = 'random'`, mọi `pool_items` cũ có `seq = null`, và bảng gán cũ `pool_assignments` tiếp tục hoạt động bình thường.
- Không phá vỡ hợp đồng API của `inbox` và `composer` hiện có khi trang chưa cấu hình chế độ mới.

---

## 4. Các phương án thiết kế đã cân nhắc

### A. Lưu cấu hình Content Mode của Page / Nhóm
- **Phương án 1 (Chọn):** Mở rộng `pool_assignments` thêm cột `mode text` (nullable) và cột `link_pool_id uuid` (nullable, FK tới `content_pools.id` `onDelete: 'set null'`), đồng thời cho `pool_id` nullable.
  - Khi `kind = 'caption'`:
    - `mode = 'random' | 'sequential'` → `pool_id` trỏ tới kho `caption`, `link_pool_id = null`.
    - `mode = 'filename'` → `pool_id = null`, `link_pool_id = null`.
    - `mode = 'filename_link' | 'filename_link_inline'` → `pool_id = null`, `link_pool_id` trỏ tới kho `link`.
  - Nhờ tách `link_pool_id` khỏi `pool_id`, các hàm đọc kho `caption` (`effectivePoolId(pageId, 'caption')`, `peekMany`, `summaryForPage`) **không bao giờ** bốc nhầm Link Pool làm caption.
  - Migration backfill các dòng `pool_assignments` v1 có `kind = 'caption'` và `pool_id IS NOT NULL` sang `mode = 'random'`. Khi Page chọn "Dùng chung với nhóm trang" → `DELETE` dòng của Page đó thay vì lưu dòng rỗng.
- **Phương án 2:** Tạo bảng mới `owner_content_configs` tách khỏi `pool_assignments`.
  - *Đánh đổi:* Trùng lặp khái niệm gán `caption` pool với `pool_assignments`, dễ lệch giữa 2 bảng khi xoá kho hoặc đổi nhóm. **Loại.**

### B. Lưu quy tắc Định dạng link theo domain
- **Phương án 1 (Chọn):** Lưu JSON danh sách `LinkFormatRule[]` vào bảng `settings` sẵn có (key `linkFormatRules`), validate bằng Zod trong `packages/shared`, cung cấp route `/api/pools/link-format` (`GET`, `PUT`) và `/api/pools/link-format/test` (`POST`).
- **Phương án 2:** Tạo bảng SQL riêng `link_format_rules`.
  - *Đánh đổi:* Bảng này chỉ chứa vài chục dòng cấu hình toàn cục đọc một lần giống `settings`, tách bảng riêng gây thừa migration và repository boilerplate. **Loại.**

---

## 5. Thiết kế chi tiết Đợt 1

### 5.1. Dữ liệu (`apps/server/src/db/schema/` & `packages/shared`)
1. **`content_pools`:**
   - Thêm `strategy`: `text('strategy').notNull().default('random')` (`'random' | 'sequential'`).
   - Thêm `linkedLinkPoolId`: `uuid('linked_link_pool_id').references(() => contentPools.id, { onDelete: 'set null' })` (chỉ dùng cho kho `caption` hoặc `comment`, trỏ tới một kho `link`).
2. **`pool_items`:**
   - Thêm `seq`: `integer('seq')` (nullable; chỉ có giá trị khi thuộc kho `sequential` hoặc import có đánh STT).
   - Unique partial index: `UNIQUE (pool_id, seq) WHERE seq IS NOT NULL`.
   - Khi chuyển kho `random` → `sequential`, giữ nguyên `seq = null` của các mục cũ (chúng không khớp được ở chế độ STT cho tới khi import/đánh số lại). Khi gọi `replace` ở cột `random`, đặt `seq = null` cho tất cả mục mới.
   - Khi import `.txt` / `.csv` cho kho `sequential`: mọi block/dòng hợp lệ phải có số nguyên dương (`>= 1`); dòng sai định dạng trả `400` nêu rõ số dòng lỗi. Với `mode = 'append'`, trùng `seq` trong cùng kho thì **cập nhật đè nội dung** và trả `{ added, updated, total }`.
3. **`pool_assignments`:**
   - Đổi `poolId` thành **nullable**.
   - Thêm `mode`: `text('mode')` (nullable; với `kind = 'caption'` nhận `'filename' | 'random' | 'sequential' | 'filename_link' | 'filename_link_inline'`; `kind = 'comment' | 'link'` giữ `null`).
   - Thêm `linkPoolId`: `uuid('link_pool_id').references(() => contentPools.id, { onDelete: 'set null' })` (chỉ dùng khi `mode = 'filename_link' | 'filename_link_inline'`).
4. **Quy tắc kế thừa hiệu lực của Page (`effectiveContentConfig`):**
   - Nếu Page có dòng `pool_assignments(page, pageId, 'caption')` → dùng `(mode, poolId, linkPoolId)` của Page.
   - Không có → lấy của Group mà Page thuộc về `pool_assignments(group, groupId, 'caption')`.
   - Không có cả 2 → rơi về `settings.inboxCaptionSource` (khi chạy `inbox`; trong `composer` mặc định là tự nhập tay, chỉ bốc tự động nếu `mode === 'random'` hoặc v1 legacy).

### 5.2. Hàm thuần trong `packages/shared`
1. **`packages/shared/src/spintax/`:**
   - Mở rộng `renderSpintax(text, rng, context?)` với `context?: { now?: Date; caption?: string; link?: string }`:
     - Bổ sung 9 bảng emoji `[r0]`..`[r8]` và `[r]` (chọn ngẫu nhiên từ hợp cả 9 bộ).
     - Bổ sung `[n]`, `[w]`, `[d]`, `[t]` (theo `TZDate(..., 'Asia/Ho_Chi_Minh')`).
     - Hỗ trợ `{caption}` (cắt `#hashtag` ở cuối/trong caption nếu có) và `{link}`.
     - Giữ escape `\[` và giữ nguyên mọi `[TAG]` không khớp.
2. **`packages/shared/src/pools/`:**
   - `parsePoolBlocks(rawText)`: tách block theo **1 dòng trắng** (`/\r?\n[ \t]*\r?\n/`), trim hai đầu từng block, giữ xuống dòng đơn bên trong, bỏ block rỗng.
   - `parseSequentialImport(rawText, format: 'txt' | 'csv')`:
     - `'txt'`: tách block theo dòng trắng, bắt tiền tố `^(\d+)\.\s*` ở đầu block thành `{ seq, text }`.
     - `'csv'`: parse từng dòng `STT,NộiDung` (hỗ trợ ô có dấu ngoặc kép CSV và bỏ dòng tiêu đề nếu cột 1 không phải số nguyên dương).
   - `extractSeqFromFilename(filename)`: lấy số nguyên dương đầu tên tệp (vd `12_video.mp4` → `12`, `07-clip.mov` → `7`, `video.mp4` → `null`).
   - `composeCaptionWithLink(caption, link, inline: boolean)` & `applyLinkFormatRules(text, rules)`:
     - Tách khối `#hashtag` cuối caption để chèn `link` **ngay trước hashtag** (hoặc thay `{link}` nếu có trong chuỗi).
     - `suggestLinkRuleFromUrl(url)` & `restoreLinksInText(text, rules)` để dựng lại `https://domain/prefix/...` từ tên tệp bị lược `:`, `/`, `?`.

### 5.3. API & Luồng xử lý Server (`apps/server`)
- **`pools.routes.ts` & `pools.service.ts`:**
  - `POST /api/pools`: nhận `{ kind, name, strategy? }`.
  - `PATCH /api/pools/:id`: hỗ trợ đổi `name`, `strategy` (`'random' | 'sequential'`), và `linkedLinkPoolId` (validate phải là kho `kind = 'link'`).
  - `POST /api/pools/:id/items/replace` (`{ texts }` hoặc `{ rawText }`) và `POST /api/pools/:id/items/import` (`{ rawText, format, mode: 'append' | 'replace' }`) và `DELETE /api/pools/:id/items` (xoá sạch mục).
  - `PUT /api/pools/assign` & `PUT /api/pools/assign-bulk` (`{ ownerType, ownerIds, kind, poolId, mode? }`).
  - `GET /api/pools/link-format`, `PUT /api/pools/link-format`, `POST /api/pools/link-format/test`.
  - `POST /api/spintax/preview` (`{ text, count?, caption?, link? }`).
- **`inbox.service.ts`, `posts.service.ts` & `targets.service.ts`:**
  - `inbox.service.ts`:
    - Áp dụng `effectiveContentConfig(pageId)` trước khi rơi về `inboxCaptionSource`.
    - Giải mã link trong tên tệp qua `restoreLinksInText` (nếu có rule).
    - Nếu `mode === 'sequential'`: trích `seq = extractSeqFromFilename(fileName)`, tìm đúng item có `seq`. Không có số hoặc không có item khớp → chuyển file vào `_bo_qua`, ghi rõ lý do vào `inbox_recent`.
    - Nếu `mode === 'random'` (kho rỗng → fallback về tên tệp) hoặc `'sequential'` và kho Content có `linkedLinkPoolId`: bốc thêm 1 link xoay vòng từ `Link Pool` đó (chỉ `consume` nếu `Link Pool` có item) và ghép qua `composeCaptionWithLink(caption, link, false)` (thay `{link}` nếu có, không thì đặt trước `#hashtag`).
    - Nếu `mode === 'filename_link'` hoặc `'filename_link_inline'`: bốc 1 link xoay vòng từ `linkPoolId` và ghép với tên tệp (nếu `Link Pool` rỗng → đăng tên tệp không link và ghi chú ở `inbox_recent`).
    - Comment: bốc comment; nếu `Comment Pool` có `linkedLinkPoolId` (không có thì fallback sang `pool_assignments(..., 'link')` của Page/Group) và nội dung comment có `{link}` thì bốc 1 link; truyền `{ caption: baseCaptionWithoutHashtags, link }` vào `renderSpintax` (`baseCaptionWithoutHashtags` lấy từ caption gốc trước khi nối link).
  - `posts.service.ts` (`create` / `preview`) & `pools.service.ts` (`peekMany`, `summaryForPage`):
    - Trong `Composer`, khi `draft.content` bỏ trống, `peekMany(pageIds, 'caption')` chỉ bốc khi `effectiveContentConfig` có `mode === 'random'` (nếu `mode` là `filename*` hoặc `sequential` vì Composer không có tên tệp nên trả `null`; nếu kho `caption` có `linkedLinkPoolId`, kèm luôn link vào `renderedContent` và trả kèm `linkItemId` để `consume`).
    - `summaryForPage` trả thêm `contentMode` hiệu lực và tên `Link Pool` nếu đang dùng `filename_link*`.
    - Khi render comment trong `posts.service.ts` và reroll trong `targets.service.ts` (`freshVariant`), truyền `{ now, caption, link }` vào `renderSpintax`.

### 5.4. Giao diện Web (`apps/web`)
Giữ thiết kế & theme sẵn có của `Tool_auto_post` (Ant Design + `usePalette`, không sao chép giao diện LoHa):
1. **Trang Kho nội dung (`features/pools/`):**
   - Tách rõ kho `caption` và `comment` theo chiến lược **Ngẫu nhiên (`random`)** và **Khớp STT (`sequential`)**, có nút chuyển cột có xác nhận.
   - Bộ soạn thảo mục (`PoolItemsEditor`): tách mục bằng **1 dòng trắng**, hiển thị bộ đếm block live, thêm nút **Thay thế tất cả**, **Xoá sạch**, và **Import `.txt` / `.csv`** (`append` / `replace`).
   - Trên kho `link`: chọn các kho `caption` / `comment` được gắn; hiển thị trạng thái gắn trên danh sách.
   - Bổ sung khối **Định dạng link theo domain** (nhập link mẫu tự tách, bảng `Domain | Đoạn cố định | Subdomain`, lưu và ô test thử tên tệp).
   - Bổ sung bảng tra cứu **Spintax & Token** + nút thử 5 biến thể tại chỗ.
2. **Gán cấu hình & Hàng loạt (`PoolAssign` / `BulkContentConfig`):**
   - Hỗ trợ chọn `contentMode` (`Kế thừa nhóm`, `Tên tệp`, `Kho Random`, `Kho Khớp STT`, `Tên tệp + Link`, tích chọn `Link chung 1 dòng`) và gán hàng loạt nhiều Page / Nhóm (có ô dán danh sách ID).

---

## 6. Phần để bước Lập Plan (`writing-plans`) quyết định chi tiết
- Tên file migration Drizzle và chi tiết index SQL.
- Danh sách bộ icon cụ thể cho `[r0]`..`[r8]` (ít nhất 10–15 icon phổ biến mỗi nhóm).
- Phân tách chi tiết từng task TDD (viết test fail → code → pass → commit) cho Shared, Server và Web.

