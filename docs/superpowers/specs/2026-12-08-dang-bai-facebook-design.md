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
  - Instagram, AI, kho nội dung tự xoay vòng, watermark, Telegram, thống kê (insights), tự trả lời bình luận, tải và dựng video từ kênh khác.
  - Proxy, lấy token từ cookie, tự tạo app Meta hàng loạt. Người dùng chỉ đăng lên trang của mình nên không cần các phần này.
  - Đăng nhập và nhiều người dùng. Server chỉ nghe ở `127.0.0.1`.
  - Đẩy lịch lên Facebook (`scheduled_publish_time`). Có thể thêm sau, xem mục 4.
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
- `settings`: lưu dạng key–value, gồm `fb_app_id`, `fb_app_secret` (mã hoá), `spacing_min_minutes` (mặc định 3), `spacing_max_minutes` (mặc định 8), `missed_grace_hours` (mặc định 12).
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
Menu: **Tổng quan · Soạn bài · Hàng đợi · Fanpage · Cài đặt**.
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
- **Đăng bù trễ tối đa 12 giờ.** Trễ hơn thì đánh dấu `missed` để người dùng tự xếp lại giờ, tránh tình huống bài "chào buổi sáng" lên lúc nửa đêm.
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
