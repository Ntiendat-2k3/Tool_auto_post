# Thiết kế: đăng bài tự động lên Fanpage Facebook (bản đầu)

Ngày: 2026-12-08
Dựa trên: `2026-12-07-monorepo-skeleton-design.md` (khung codebase) và `docs/phan-tich-loha-page.md` (tính năng tham khảo).

## 1. Mục đích
Tool cá nhân, chạy trên máy của người dùng, để **lên lịch và tự động đăng bài lên các Fanpage của chính người dùng**, theo kiểu LoHa Page: soạn một bài, đăng ra nhiều trang, mỗi trang một biến thể, xếp theo khung giờ, máy tự đăng khi đến giờ.

Bản này chỉ làm Facebook Page. Các tính năng khác của LoHa làm ở những bước sau.

## 2. Mục tiêu / không làm / thất bại
- **Mục tiêu**
  - Kết nối các Fanpage người dùng làm admin bằng **Graph API chính thức**.
  - Soạn bài gồm chữ, link, ảnh (một hoặc nhiều), video thường hoặc **Reels**, kèm comment đầu bài. Nội dung hỗ trợ spintax.
  - Đăng ngay, hẹn giờ cụ thể, hoặc xếp vào khung giờ của từng trang. Đăng nhiều trang thì giãn cách ngẫu nhiên giữa các trang.
  - Worker tự đăng khi đến giờ, tự thử lại khi gặp lỗi tạm thời, và đăng bù khi máy bật lại.
  - Có giao diện xem hàng đợi, kết quả, lỗi, và thao tác thử lại hoặc huỷ.
- **Không làm ở bản này**
  - Instagram, AI, watermark, thống kê (insights), tự trả lời bình luận, inbox, tải và dựng video từ kênh khác, đổi avatar/bìa/tiểu sử trang, Story.
  - Proxy, lấy token từ cookie, pool token và số luồng, tự tạo app Meta hàng loạt. Người dùng chỉ đăng lên trang của mình nên không cần các phần này.
  - Đăng nhập và nhiều người dùng. Server chỉ nghe ở `127.0.0.1`.
  - (Kho nội dung, Telegram và đẩy lịch lên Facebook trước đây nằm ở đây. Sau khi xem LoHa thật, chúng đã chuyển vào mục 9.)
- **Coi là thất bại nếu**
  - Bài đăng trùng (một bài lên một trang hai lần) do retry hoặc do worker khởi động lại.
  - Token lưu dạng rõ trong DB.
  - Bài lỗi mà người dùng không thấy lý do.
  - Vi phạm các quy tắc "thất bại" của bản thiết kế khung: dồn nhiều trách nhiệm vào một file, viết abstraction chưa có chỗ dùng.

## 3. Ràng buộc
- **Máy:** Windows 10 Pro, **Node 26.12.1**, Docker Desktop, git. Chưa có pnpm, **chưa cài PostgreSQL**.
  - Điều chỉnh bản thiết kế khung: Postgres 17 chạy bằng **Docker Compose** (`docker-compose.yml` chỉ chứa service `db`), không cài trực tiếp.
- **Người dùng:** một người, đăng vào **Fanpage của chính mình** (là admin).
- **Máy không bật 24/7.** Lịch được giữ ở máy, nên bài chỉ đăng được khi máy và app đang chạy.
- Không sao chép code hay asset từ `_reference/` (bản giải nén LoHa).
- Múi giờ hiển thị và khung giờ: `Asia/Ho_Chi_Minh`. DB lưu thời gian dạng `timestamptz`.

## 4. Các phương án đã cân nhắc
| Phương án | Đánh đổi | Kết quả |
| --- | --- | --- |
| Token từ cookie và tự động hoá trình duyệt (cách LoHa) | Quản lý được trang của nhiều tài khoản, nhưng phức tạp, cần proxy, dễ bị khoá | Loại, vì người dùng chỉ đăng lên trang của mình |
| **Graph API chính thức, app Meta ở chế độ Development** | Đơn giản, ổn định, không cần Meta duyệt app vì người dùng là admin app | **Chọn** |
| **Cách 1: tool tự giữ lịch, worker đăng khi đến giờ** | Làm được đủ tính năng kiểu LoHa (khung giờ, giãn cách, spintax, comment đầu bài, retry, sửa hoặc huỷ dễ). Máy phải bật lúc đăng | **Chọn** (người dùng chọn) |
| Cách 2: đẩy lịch lên Facebook (`scheduled_publish_time`) | Tắt máy vẫn đăng. Nhưng chỉ hẹn được từ 10 phút đến khoảng 30 ngày, không có comment đầu bài, khó sửa hoặc huỷ hàng loạt | Loại |
| Cách 3: kết hợp (giữ hàng đợi, đẩy trước lịch vài ngày tới lên Facebook) | Tắt máy vẫn đăng, nhưng phải đồng bộ hai chiều nên phức tạp nhất | Để sau. Thiết kế bản này không chặn đường thêm Cách 3 |
| **Cập nhật sau khi xem LoHa thật:** chọn chế độ **theo từng trang** (Tool tự đăng / Facebook tự đăng) | LoHa làm đúng như vậy. Trang nào muốn tắt máy vẫn đăng thì chọn "Facebook tự đăng" và chấp nhận các giới hạn của Cách 2 | **Chọn**, xem 9.1. Cách 1 vẫn là mặc định |

## 5. Những gì người dùng đã quyết
- Trước mắt chỉ làm Facebook, đăng vào Fanpage của chính mình.
- Cách 1: tool giữ lịch, worker đăng.
- Phạm vi bản đầu như mục 2, **có Reels**.
- **Tool tự chạy khi đăng nhập Windows** (6.11).
- **Sửa được nội dung từng bài chưa đăng** trong Hàng đợi (6.10).
- Stack và cách chia code theo bản thiết kế khung (Vite + React + Ant Design, Hono, Postgres + Drizzle, pg-boss, Atomic Design kết hợp module theo tính năng).

## 6. Thiết kế

### 6.1 Thứ tự làm
1. Dựng khung theo `2026-12-07-monorepo-skeleton-design.md`, có điều chỉnh ở mục 3 (Postgres bằng Docker Compose, Node 26).
2. Spike kiểm tra bài đăng có hiện công khai không (6.2).
3. Làm các module của bản này lần lượt theo mục 6.9.
4. Chạy hằng ngày và tự khởi động (6.11).

### 6.2 Kết nối Facebook
- Người dùng tự tạo một **app Meta** (loại Business). Trang **Cài đặt** trong tool có hướng dẫn từng bước và ô nhập **App ID** và **App Secret**. Hai giá trị này lưu trong DB, App Secret được mã hoá.
- **Chế độ app:** bài do app ở chế độ Development tạo ra có thể **chỉ hiện với người có vai trò trong app**. Vì vậy hướng dẫn yêu cầu chuyển app sang **Live** với quyền ở mức Standard Access. Chỉ người có vai trò trong app dùng nên không cần App Review. Bước Live cần một URL chính sách quyền riêng tư, có thể là một trang tĩnh đơn giản.
  - **Việc đầu tiên của bản này là một spike:** dùng Graph API Explorer đăng thử một bài lên Fanpage test, rồi mở bằng tài khoản khác (hoặc ở chế độ ẩn danh) để xác nhận bài hiện công khai. Hướng dẫn trong tool viết theo kết quả spike này.
- Người dùng lấy **User access token** từ Graph API Explorer với các quyền `pages_show_list`, `pages_read_engagement`, `pages_manage_posts`, `pages_manage_engagement` (để comment đầu bài với tư cách Page), rồi dán vào tool. Nếu video hoặc Reels cần thêm quyền thì người làm bổ sung vào hướng dẫn.
  - Server đổi sang token dài hạn qua `GET /oauth/access_token?grant_type=fb_exchange_token`.
  - Sau đó gọi `GET /me/accounts?fields=id,name,picture,access_token,tasks` để lấy danh sách trang và **Page token**. Page token lấy từ token người dùng dài hạn thì không hết hạn.
- Người dùng tích chọn trang muốn dùng. Chỉ lưu những trang được chọn.
- **Token người dùng không lưu lại** sau khi đã lấy xong Page token. Muốn thêm trang thì dán lại.
- Kiểm tra token bằng `GET /debug_token`, khi người dùng bấm "Kiểm tra" và khi worker gặp lỗi token. Token hỏng thì đánh dấu trang là `token_invalid` và hiện cảnh báo.
- **Mã hoá:** AES-256-GCM, khoá lấy từ biến môi trường `TOKEN_ENC_KEY` (32 byte, base64), được validate trong `config/env.ts`. Mỗi giá trị lưu dạng `iv:tag:ciphertext`.
- Phiên bản Graph API ghim trong một hằng số duy nhất (ví dụ `GRAPH_VERSION`). Người làm chọn bản ổn định mới nhất lúc làm.

### 6.3 Mô hình dữ liệu (Drizzle, mỗi bảng một file)
- `settings`: lưu dạng key–value, gồm `fb_app_id`, `fb_app_secret` (mã hoá), `spacing_min_minutes` (mặc định 3), `spacing_max_minutes` (mặc định 8), `missed_grace_hours` (mặc định 6, xem 9.3).
- `pages`: `id` (Page ID của Facebook), `name`, `picture_url`, `access_token` (mã hoá), `status` (`active` | `token_invalid` | `disabled`), `created_at`, `updated_at`.
- `page_slots`: các khung giờ của trang. Gồm `id`, `page_id`, `time_of_day` (`HH:mm`), `weekdays` (mảng 0–6, mặc định cả tuần).
- `posts`: bài gốc. Gồm `id`, `kind` (`text` | `link` | `photos` | `video` | `reel`), `content` (có thể chứa spintax), `link_url`, `first_comment` (có thể chứa spintax), `created_at`.
- `media`: file đã upload. Gồm `id`, `post_id`, `path` (đường dẫn trong `data/media/`), `mime`, `size`, `order`.
- `post_targets`: một dòng cho mỗi lần đăng một bài lên một trang. Đây là đơn vị mà worker xử lý.
  - Cột: `id`, `post_id`, `page_id`, `scheduled_at`, `original_scheduled_at`, `rendered_content`, `rendered_comment`, `status`, `attempts`, `fb_post_id`, `permalink`, `error_code`, `error_message`, `published_at`.
  - Ràng buộc unique `(post_id, page_id)`.
  - Spintax được **chọn biến thể một lần khi tạo target** và lưu vào `rendered_*`. Nhờ vậy khi retry, nội dung không đổi và người dùng xem trước được.
  - Các trạng thái của target:

```
queued ─(đến giờ)→ publishing ─→ published
   │                   │  └─(lỗi tạm thời, còn lượt)→ queued (thử lại sau)
   │                   └─(lỗi vĩnh viễn / hết lượt)→ failed
   ├─(người dùng huỷ)→ cancelled
   └─(trễ quá missed_grace_hours)→ missed
failed / missed ─(người dùng bấm "Thử lại" hoặc "Xếp lại giờ")→ queued
```

### 6.4 Spintax
- Cú pháp `{a|b|c}`, cho phép lồng nhau (`{Chào {bạn|cả nhà}|Hello}`). Muốn viết dấu `{`, `}`, `|` như chữ thường thì thêm `\` phía trước.
- Viết thành hàm thuần trong `packages/shared`, nhận `rng` qua tham số để test được kết quả cố định. UI dùng chung hàm này để **xem trước** biến thể.

### 6.5 Lập lịch (lúc tạo bài)
Người dùng chọn các trang rồi chọn một trong ba chế độ:
- **Đăng ngay:** trang thứ nhất đăng lúc `now`, các trang sau cộng dồn khoảng giãn cách ngẫu nhiên trong `[spacing_min, spacing_max]` phút.
- **Giờ cụ thể:** cách tính giống "Đăng ngay" nhưng bắt đầu từ giờ đã chọn.
- **Khung giờ của trang:** mỗi trang lấy **khung giờ trống sớm nhất** sau thời điểm hiện tại. Khung trống là khung chưa có target nào ở trạng thái `queued` hoặc `publishing` trùng đúng giờ đó. Trang chưa có khung giờ thì báo lỗi ngay ở form, không âm thầm chuyển sang chế độ khác.
- Lịch đã tính được trả về để xem trước, gồm từng trang, giờ đăng và biến thể nội dung. Người dùng xác nhận thì mới lưu.

### 6.6 Worker (pg-boss)
- Mỗi target ứng với một job `publish-target`, tạo với `startAfter = scheduled_at` và `singletonKey = target.id`. Đổi giờ hoặc huỷ thì huỷ job cũ, tạo job mới nếu cần.
- Handler xử lý theo các bước:
  1. Đọc target. Nếu trạng thái khác `queued` thì bỏ qua. Bước này giúp job chạy trùng cũng vô hại.
  2. Nếu `now - scheduled_at > missed_grace_hours` thì chuyển sang `missed` và không đăng.
  3. Chuyển sang `publishing` bằng một câu `UPDATE ... WHERE status='queued'`. Không cập nhật được dòng nào thì bỏ qua.
  4. Gọi Graph API theo `kind` (xem 6.7).
  5. Thành công thì lưu `fb_post_id`, `permalink`, chuyển sang `published`. Nếu có comment đầu bài thì đăng comment. Lỗi ở comment **không** làm bài bị đánh dấu `failed`, chỉ ghi lại thành cảnh báo trên target.
  6. Lỗi thì phân loại như sau:
     - **Không rõ đã đăng hay chưa:** timeout, lỗi mạng hoặc 5xx ở **lời gọi cuối cùng làm bài xuất hiện** (`POST /feed`, `POST /photos` một ảnh, `finish` của video hoặc Reels). Target thành `failed` với lý do "không rõ đã đăng hay chưa, hãy kiểm tra trên trang". **Không tự thử lại.**
     - **Tạm thời** (mạng, 5xx, mã 1, 2, 4, 17, 32, 341, 613 ở các bước **chưa làm bài xuất hiện**: upload ảnh ẩn, start hoặc transfer của video; hoặc lỗi Facebook trả về rõ ràng nghĩa là chưa tạo bài): quay về `queued`, thử lại sau 1, 5 rồi 15 phút, tối đa 3 lần. Vì thế mỗi publisher phải tách rõ bước nào an toàn để thử lại và bước nào làm bài xuất hiện.
     - **Token hỏng** (mã 190, 102): gọi `debug_token` để xác nhận. Nếu đúng là hỏng thì trang chuyển sang `token_invalid`, target thành `failed`.
     - **Thiếu quyền** (mã 10, 200): target thành `failed` với lý do "thiếu quyền <tên quyền nếu có>". **Không** đổi trạng thái trang.
     - **Còn lại:** `failed`, lưu mã lỗi và thông báo của Facebook.
- **Chống đăng trùng:** nếu worker chết khi target đang `publishing` (đã gọi API nhưng chưa kịp lưu kết quả), lúc khởi động worker chuyển các target `publishing` quá 15 phút sang `failed`, với lý do "không rõ đã đăng hay chưa, hãy kiểm tra trên trang". Tool **không tự đăng lại** những target này.
- **Đăng bù:** job của pg-boss nằm trong Postgres nên khi máy bật lại, các job quá giờ tự chạy. Để không xả cùng lúc nhiều bài lên một trang, mỗi trang chỉ đăng **một bài mỗi lần**, dùng `singletonKey` theo trang hoặc kiểm tra trong handler. Bài kế tiếp của cùng trang đợi thêm một khoảng giãn cách. Khi bị dời như vậy, `scheduled_at` được cập nhật sang giờ mới để Hàng đợi hiển thị đúng, còn giờ gốc lưu ở cột `original_scheduled_at`. `missed_grace_hours` luôn tính từ **giờ gốc**.

### 6.7 Gọi Graph API theo loại bài
Toàn bộ nằm trong module `facebook/`. Mỗi loại bài một file publisher, nhận một `graphClient` được truyền vào để test bằng bản giả.
- `text` và `link`: `POST /{page-id}/feed` với `message` và `link`.
- `photos`, một ảnh: `POST /{page-id}/photos` (multipart `source`, `message`).
- `photos`, nhiều ảnh: upload từng ảnh `POST /{page-id}/photos` với `published=false` để lấy ID, rồi `POST /{page-id}/feed` với `message` và `attached_media[i]={"media_fbid":...}`.
- `video`: upload video lên `/{page-id}/videos`. File lớn thì upload theo từng đoạn (start, transfer, finish), truyền `description`.
- `reel`: theo luồng `/{page-id}/video_reels`:
  1. Gọi `upload_phase=start` để lấy `video_id` và URL upload.
  2. Upload file lên `rupload.facebook.com` (header `Authorization: OAuth <page token>`, `offset`, `file_size`).
  3. Gọi `upload_phase=finish` với `video_state=PUBLISHED` và `description`.
  4. Theo dõi trạng thái xử lý đến khi xong hoặc lỗi.
- Comment đầu bài: `POST /{post-id}/comments`. Với video và reel, dùng ID mà Facebook trả về sau khi đăng.
- **Người làm phải đối chiếu với tài liệu Meta hiện hành** cho từng endpoint, đặc biệt là Reels và upload video theo đoạn. Mỗi publisher cần một lần thử thật trên một trang test trước khi coi là xong.

### 6.8 Media
- Upload qua `POST /api/media` (multipart). File lưu vào `data/media/<yyyy-mm>/<uuid>.<ext>`. Thư mục `data/` có trong `.gitignore`.
- Kiểm tra lúc upload:
  - Ảnh: jpg, png, webp, tối đa 10 MB, tối đa 10 ảnh mỗi bài.
  - Video: mp4 hoặc mov, tối đa 1 GB.
  - Reels: mp4, dọc 9:16, 3 đến 90 giây. Thời lượng và tỉ lệ đọc từ header MP4 phía server. Không đọc được thì vẫn cho tạo bài nhưng hiện cảnh báo.
- Không xoá file media khi bài đã đăng. Việc dọn file để sau.

### 6.9 Module
**Server** (`apps/server/src/modules/`), mỗi module theo khuôn `routes → service → repository`:
- `settings`: App ID và App Secret, các tham số giãn cách.
- `pages`: nhập token, liệt kê trang, chọn trang, kiểm tra token, khung giờ (`page_slots`).
- `media`: upload và trả file để xem trước.
- `posts`: tạo bài, xem trước lịch, liệt kê, huỷ, thử lại, xếp lại giờ.
- `scheduling`: hàm thuần tính lịch (6.5). Hàm này không truy cập DB, nhận khung giờ và danh sách giờ đã bận qua tham số.
- `facebook`: `graph-client.ts` (fetch, phân loại lỗi), `crypto.ts` (mã hoá token), cùng các publisher theo loại bài.
- `jobs/publish-target.ts`: handler của worker (6.6).

**Web** (`apps/web/src/features/`): `pages`, `settings`, `composer` (soạn bài và xem trước lịch), `queue` (hàng đợi, lọc theo trang và trạng thái, thao tác), `dashboard` (Tổng quan).

**Shared** (`packages/shared`): schema Zod cho các request và response, hàm spintax, enum trạng thái.

### 6.10 Giao diện
Menu: **Tổng quan · Soạn bài · Hàng đợi · Fanpage · Cài đặt**. Khi làm phần mở rộng ở mục 9, menu thêm các mục **Kho nội dung · Thư mục nhập · Cảnh báo**.
- **Giao diện (người dùng đã quyết):**
  - Tông tối dịu mắt, không dùng nền đen tuyệt đối và không dùng chữ trắng tinh.
  - Phong cách phá cách, không theo kiểu admin dashboard thông thường.
  - Font **Be Vietnam Pro** cho toàn bộ app.
  - Mockup tham chiếu nằm ở artifact thiết kế, xem mục 9.8.
  - **Có cả theme tối và theme sáng** (người dùng đã quyết). Nút chuyển theme nằm ở cuối menu, lựa chọn lưu vào `localStorage`, mặc định theo cài đặt của hệ điều hành.
    - Theme sáng dùng nền giấy ấm `#F3F0E9`, không dùng trắng tinh.
    - Bảng màu của cả hai theme nằm trong mockup.
  - **Card và khung chỉ bo góc nhẹ** (người dùng đã quyết): card 10px, ô nhập liệu 8px. Nút vẫn bo tròn hẳn (dạng viên thuốc).
  - Khi làm, dùng antd `ConfigProvider`: `theme.darkAlgorithm` cho theme tối, `theme.defaultAlgorithm` cho theme sáng, token màu lấy từ mockup, `borderRadius` 8 và `borderRadiusLG` 10.
  - Giao diện tự thiết kế, không sao chép bố cục hay asset của LoHa.
```
┌ Sider ──────┬─ Hàng đợi ───────────────────────────────┐
│ Tổng quan   │ [Lọc: trang ▾] [trạng thái ▾]   [+ Soạn]  │
│ Soạn bài    │ 08:00 hôm nay  Trang A  "Khuyến mãi..."  ⏳│
│ Hàng đợi    │ 08:04 hôm nay  Trang B  "Khuyến mãi..."  ⏳│
│ Fanpage     │ 07:00 hôm nay  Trang A  "Chào buổi..."  ✅↗│
│ Cài đặt     │ 06:30 hôm nay  Trang C  "Video..."   ❌ Thử│
└─────────────┴──────────────────────────────────────────┘
```
- **Tổng quan:** số bài sắp đăng trong 24 giờ tới, bài vừa đăng, bài lỗi, trang có token hỏng.
- **Soạn bài:** chọn loại bài, nhập nội dung có nút xem biến thể, chọn media, comment đầu bài, chọn trang, chọn chế độ lịch, bấm **Xem trước lịch** rồi **Xác nhận**.
- **Hàng đợi:** danh sách target. Mỗi dòng có link mở bài đã đăng, lý do lỗi, các nút Thử lại, Huỷ, Đổi giờ, **Sửa**.
  - **Sửa** (người dùng đã quyết) chỉ áp dụng cho target ở trạng thái `queued`, `failed` hoặc `missed`. Sửa được `rendered_content` và `rendered_comment` của **riêng target đó**, có nút "Chọn lại biến thể" từ nội dung gốc. Không sửa media hay loại bài: muốn đổi thì huỷ rồi soạn lại. Lưu bản sửa bằng `UPDATE ... WHERE status IN (...)` để không đè lên target vừa chuyển sang `publishing`.
- **Fanpage:** nút Nhập token, danh sách trang và trạng thái token, sửa khung giờ của từng trang.
- **Cài đặt:** App ID, App Secret và hướng dẫn tạo app Meta, các tham số giãn cách.

### 6.11 Chạy hằng ngày (người dùng đã quyết: tự chạy khi bật máy)
- **Lệnh chạy thật** `pnpm start`:
  - build web, sau đó Hono phục vụ luôn bản build ở cùng cổng với API (mặc định `http://127.0.0.1:3000`);
  - chạy API và worker. Có thể là hai tiến trình hoặc chung một tiến trình, người làm chọn, miễn tắt gọn khi nhận tín hiệu dừng.
  - Không dùng chế độ dev, không theo dõi file thay đổi.
- **Tự khởi động khi đăng nhập Windows:**
  - Một script (ví dụ `scripts/start.ps1`) lần lượt làm các việc sau:
    1. đợi Docker Desktop sẵn sàng;
    2. chạy `docker compose up -d db`;
    3. đợi Postgres nhận kết nối;
    4. chạy migration;
    5. chạy `pnpm start`. Log ghi ra `data/logs/`.
  - Script đăng ký bằng **Task Scheduler**, trigger "At log on" của người dùng hiện tại, chạy ẩn cửa sổ.
  - Có lệnh `pnpm autostart:install` và `pnpm autostart:remove` để bật hoặc tắt.
  - Docker Desktop phải được bật "Start when you sign in". Hướng dẫn ghi rõ điều này.
- `pnpm dev` vẫn giữ nguyên để phát triển.

### 6.12 Kiểm chứng
- Test đơn vị:
  - spintax;
  - tính lịch (khung giờ trống, giãn cách, trang chưa có khung giờ);
  - phân loại lỗi Graph;
  - mã hoá và giải mã;
  - handler worker với `graphClient` giả, đủ các nhánh `published`, retry, `failed`, `missed`, job chạy trùng, và trường hợp `publishing` bị kẹt.
- Thử thật trên một **Fanpage test** của người dùng: mỗi loại bài (chữ, link, một ảnh, nhiều ảnh, video, Reels) đăng một lần, có comment đầu bài.
- Tắt worker, để một bài quá giờ, bật lại thì bài được đăng bù. Một bài quá `missed_grace_hours` thì thành `missed`.
- Sửa nội dung một target `queued`, rồi kiểm tra bài đăng ra đúng nội dung đã sửa.
- Đăng xuất rồi đăng nhập lại Windows: Docker, Postgres, API và worker tự chạy, mở `http://127.0.0.1:3000` thấy app.

## 7. Phần để người làm tự quyết
- Phiên bản Graph API và chi tiết từng endpoint, đối chiếu với tài liệu Meta hiện hành.
- Kích thước mỗi đoạn khi upload video, cách theo dõi trạng thái xử lý Reels.
- Bố cục chi tiết từng màn hình, trong khuôn khổ Ant Design bố cục tự do.
- Tên bảng, cột, route cụ thể, miễn giữ đúng nghĩa ở mục 6.

## 8. Các lựa chọn do Claude quyết (người dùng có thể sửa)
- **Không lưu token người dùng.** Chỉ lưu Page token đã mã hoá. Thêm trang mới thì dán lại token.
- **Khoá mã hoá trong `.env`** (`TOKEN_ENC_KEY`). Lệnh setup sinh khoá nếu chưa có. Mất khoá thì phải nhập lại token.
- **Giãn cách mặc định 3–8 phút** giữa các trang khi đăng cùng một bài.
- **Đăng bù trễ tối đa 6 giờ** (ban đầu là 12, đổi theo 9.3). Trễ hơn thì đánh dấu `missed` để người dùng tự xếp lại giờ, tránh tình huống bài "chào buổi sáng" lên lúc nửa đêm.
- **Retry 3 lần (sau 1, 5, 15 phút)** cho lỗi tạm thời.
- **Target kẹt ở `publishing` thì đánh dấu `failed`, không tự đăng lại**, vì đăng trùng tệ hơn bỏ lỡ.
- **Lỗi comment đầu bài không làm hỏng bài** và không bao giờ đổi trạng thái trang.
- **Lỗi mơ hồ ở bước làm bài xuất hiện thì không tự thử lại** (6.6), cùng lý do: đăng trùng tệ hơn bỏ lỡ.
- **Chuyển app Meta sang Live** (Standard Access, không cần App Review), xác nhận trước bằng spike (6.2).
- Mã lỗi 10 và 200 là **thiếu quyền**, không phải token hỏng.
- Đăng bù bị dời giờ thì cập nhật `scheduled_at`, hạn trễ tính từ giờ gốc.
- **Chọn biến thể spintax một lần khi tạo target**, không chọn lại lúc đăng.
- **Không có đăng nhập.** Server bind `127.0.0.1`.
- Postgres chạy bằng **Docker Compose** thay vì cài trực tiếp.

## 9. Bổ sung sau khi xem LoHa thật (2026-12-08)
Người dùng muốn tính năng "càng giống LoHa càng tốt". Claude đã mở bản LoHa 6.3.2 đang cài trên máy (đã đăng nhập sẵn) qua cổng debug, chỉ đọc màn hình, không đổi dữ liệu. Phần dưới đây ghi lại **tính năng** cần có. Không sao chép code, chữ, bố cục hay asset của LoHa.

Phần lõi (mục 1–8) vẫn làm theo Kế hoạch B. Mục này làm ở **Kế hoạch C**, sau khi Kế hoạch B chạy được. Riêng cột `pages.publish_mode` và trạng thái `draft` nên có sẵn từ Kế hoạch B, để không phải migrate hai lần.

### 9.1 Chế độ đăng theo trang
- Bảng `pages` có thêm cột `publish_mode`, nhận một trong hai giá trị:
  - `tool` (mặc định): tool giữ lịch và worker đăng đúng giờ. Máy phải bật.
  - `facebook`: lịch được đẩy lên Facebook ngay khi target được tạo hoặc dời giờ, rồi **Facebook tự đăng**, tắt máy vẫn đăng. Cách gọi API:
    - Bài chữ, link, ảnh: `published=false` kèm `scheduled_publish_time`.
    - Video và Reels: dùng tham số hẹn lịch tương ứng. Spike phải xác nhận Reels có hẹn lịch được qua API không. Nếu không được, Reels của trang ở chế độ này vẫn đăng theo kiểu `tool` và hiện ghi chú.
- **Ràng buộc của chế độ `facebook`:**
  - Giờ đăng phải cách hiện tại **từ 10 phút đến 30 ngày**.
    - Target còn ≤ 10 phút thì đăng ngay.
    - Target xa hơn 30 ngày thì tạm giữ ở `queued`. Một job hằng ngày đẩy lên Facebook khi target đã nằm trong khoảng cho phép.
  - Target đã đẩy lên Facebook có thêm trạng thái `scheduled_on_fb` và lưu `fb_post_id` ngay từ lúc đẩy. Hàng đợi hiện link bài như LoHa.
  - Sửa nội dung hoặc đổi giờ: gọi API cập nhật bài đã hẹn. Huỷ thì xoá bài đã hẹn trên Facebook. Nếu Facebook từ chối, target thành `failed` kèm lý do.
  - Comment đầu bài: Facebook không hỗ trợ đăng sẵn. Tool tạo một job đăng comment lúc `scheduled_at + 2 phút`.
    - Máy tắt lúc đó thì comment được đăng bù trong `missed_grace_hours`.
    - Quá hạn thì bỏ, ghi cảnh báo trên target. Bài vẫn tính là đăng thành công.
  - Để biết bài đã thật sự lên, worker định kỳ hỏi trạng thái các target `scheduled_on_fb` đã qua giờ, rồi chuyển sang `published`.
- **Chế độ mặc định chung** nằm trong `settings` (`default_publish_mode`). Trang tự đặt riêng thì dùng cài đặt của trang.

### 9.2 Quy tắc hẹn lịch theo trang
Thay `page_slots` đơn giản bằng bảng `page_schedule_rules`, mỗi trang có tối đa một quy tắc đang bật:
- `rule_type`:
  - `interval`: N phút, giờ hoặc ngày giữa hai bài. Có sẵn các nút chọn nhanh 20 phút, 30 phút, 1 giờ, 2 giờ, 4 giờ, 6 giờ, 12 giờ, 1 ngày.
  - `fixed_slots`: các giờ cố định trong ngày, kèm ngày trong tuần. Đây chính là `page_slots` cũ.
- `first_post_immediately`: bài đầu tiên của hàng chờ đăng ngay.
- `quiet_hours`: không đăng ban đêm. Mặc định tắt, khi bật là **23:00–06:00** (Claude quyết). Giờ rơi vào khoảng này thì dời sang 06:00.
- Áp quy tắc cho nhiều trang cùng lúc: chọn nhiều trang rồi bấm "Áp dụng".
- Hàm tính lịch ở 6.5 vẫn là hàm thuần, nhận thêm quy tắc qua tham số.

### 9.3 Bài quá hạn khi máy tắt lâu
- LoHa dời bài quá hạn hơn 6 giờ sang khung kế tiếp.
- Tool này thêm setting `missed_policy`:
  - `shift_next_slot` (mặc định, giống LoHa): dời sang khung trống kế tiếp theo quy tắc của trang, giữ `original_scheduled_at`.
  - `mark_missed`: giữ hành vi ở 6.6.
- Ngưỡng vẫn là `missed_grace_hours`. Mặc định **6 giờ**, đổi từ 12 để giống LoHa (Claude quyết).

### 9.4 Kho nội dung (pool)
- Bảng `content_pools` (`id`, `kind`: `caption` | `comment` | `link`, `name`) và `pool_items` (`pool_id`, `text`, có thể chứa spintax).
- Gán pool cho từng trang hoặc nhóm trang. Mỗi trang có tối đa một pool cho mỗi loại.
- Lúc tạo target từ file nhập (9.5), hoặc khi bài soạn để trống caption hay comment, tool bốc ngẫu nhiên một mục trong pool của trang rồi render spintax.
- **Cách bốc (Claude quyết):** xoay vòng không lặp. Đã bốc hết thì mới bốc lại từ đầu, để các bài liên tiếp không trùng caption.

### 9.5 Thư mục nhập (kéo thả file là thành bài)
- Thư mục gốc `data/inbox/`, đổi được trong Cài đặt. Mỗi trang một thư mục con `<TênTrang>_<PageID>`, mỗi nhóm trang một thư mục con `group_<TênNhóm>`. Tool tự tạo các thư mục này.
- Worker quét thư mục (theo dõi thay đổi, có quét định kỳ dự phòng):
  - file `.mp4` hoặc `.mov` dọc 9:16 thành bài `reel`;
  - video khác thành bài `video`;
  - ảnh thành bài `photos`.
- File thả vào thư mục nhóm được **chia đều** cho các trang trong nhóm, trang ít bài chờ nhất nhận trước.
- Caption lấy theo thứ tự: pool caption của trang, rồi tên file (bỏ đuôi, đổi `_` thành dấu cách), rồi để trống. Quy tắc này chỉnh được trong Cài đặt.
- File được chuyển vào `data/media/` và thành target `queued`, xếp theo quy tắc hẹn lịch của trang. Trang chưa có quy tắc thì target thành `draft`.
- Không nhập trùng: lưu hash SHA-256 của file. File trùng thì bỏ qua và ghi log.

### 9.6 Nhóm trang
- Bảng `page_groups` (`id`, `name`) và cột `pages.group_id` (có thể để trống).
- Nhóm dùng để lọc ở mọi danh sách, để áp quy tắc hẹn lịch, gán pool và làm thư mục nhập chung.
- Trang trong nhóm dùng cài đặt của nhóm, trừ khi trang đặt riêng. Thứ tự áp dụng: trang, rồi nhóm, rồi mặc định chung.

### 9.7 Cảnh báo, Telegram, dọn file, xuất danh sách
- **Cảnh báo:** cứ 10 phút một job tự kiểm tra, rồi ghi vào bảng `alerts` (`code`, `severity`: `blocking` | `major` | `minor`, `message`, `fix_hint`, `first_seen`, `last_seen`, `count`, `dismissed`). Các mục kiểm tra:
  - token trang hỏng;
  - trang chưa có quy tắc nhưng có bài chờ;
  - Docker hoặc DB chậm;
  - ổ đĩa còn dưới 5 GB;
  - chưa nối Telegram;
  - có target `failed` trong 24 giờ qua;
  - thư mục nhập không tồn tại.

  Trang **Cảnh báo** chia nhóm theo mức độ. Mỗi mục có cách sửa, nút tới chỗ sửa và nút ẩn.
- **Telegram:** nhập Bot Token, bấm "Tự lấy Chat ID" (đọc `getUpdates`), rồi "Gửi thử". Bot Token mã hoá như Page token. Tool gửi tin khi:
  - có cảnh báo mức `blocking` hoặc `major` mới;
  - target `failed`;
  - token hỏng;
  - bản tóm tắt hằng ngày lúc 21:00 (Claude quyết, tắt được).
- **Dọn file đã đăng:** setting `auto_cleanup`, mặc định tắt. Khi bật, tool xoá file media của target đã `published` quá N ngày (mặc định 3). Có thêm nút xoá ngay trong Hàng đợi.
- **Xuất danh sách:** Hàng đợi có nút xuất CSV (UTF-8 có BOM để Excel đọc đúng tiếng Việt) theo bộ lọc đang chọn.

### 9.8 Thiết kế giao diện
- Mockup tham chiếu là một artifact thiết kế: tông tối dịu, phá cách, font Be Vietnam Pro.
- Các màn hình: Tổng quan, Hàng đợi, Soạn bài, Fanpage (có quy tắc hẹn lịch), Cảnh báo.
- Màu và token được đưa vào `apps/web/src/app/theme.ts`.
- Mockup là để định hướng. Người làm bám theo màu, chữ, khoảng cách và tinh thần của mockup, còn chi tiết thì dùng component antd.

### 9.9 Không làm (dù LoHa có)
Proxy, pool token và số luồng, đổi avatar/bìa/tiểu sử, Story, Instagram, Trợ lý AI, Inbox, kênh nguồn (YouTube/TikTok), báo cáo follower (cần quyền insights, để sau).
