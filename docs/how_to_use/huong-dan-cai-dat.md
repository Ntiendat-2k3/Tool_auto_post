# Hướng dẫn cài đặt và kết nối ứng dụng

*Cập nhật 26/12/2026.*

Tài liệu này hướng dẫn từ máy trắng tới lúc tool tự đăng bài.

| Phần | Bắt buộc? | Dùng để |
|---|---|---|
| 1. Cài phần mềm, chạy ứng dụng | ✅ | Chạy tool |
| 2. Meta App (App ID, App Secret) | ✅ | Kết nối Facebook |
| 3. Token fanpage | ✅ | Đăng bài, đọc số liệu từng trang |
| 4. Telegram | Không bắt buộc | Báo lỗi và tóm tắt hằng ngày về điện thoại |
| 5. Gemini AI | Không bắt buộc | Tự viết caption từ video |
| 6. Thư mục nhập video | Không bắt buộc | Thả video vào thư mục để tool tự lên lịch |
| 7. Vận hành | Có sẵn mặc định | Giãn cách bài, bài lỡ giờ, dọn file |

---

## 1. Cài phần mềm và chạy ứng dụng

### 1.1. Phần mềm cần có

- **Node.js**: bản mới, khuyên dùng 22 LTS trở lên.
- **pnpm 10**: cài bằng lệnh `npm i -g pnpm@10`.
- **Git**: để tải tool và lấy bản mới.
- **Docker Desktop**: để chạy database Postgres. Cần bật Docker trước khi chạy tool.

### 1.2. Chạy lần đầu

**Cách nhanh (mỗi người một bản trên máy mình):**

1. Mở terminal ở nơi muốn đặt tool, chạy `git clone https://github.com/Ntiendat-2k3/Tool_auto_post.git`.
2. Vào thư mục `Tool_auto_post`, bấm đúp **`cai-dat.bat`**. File này tự kiểm tra phần mềm, bật Docker, tạo `.env`, tạo database rồi mở tool ở **http://127.0.0.1:3000**.

> ⚠️ Dùng `git clone`, **đừng chép thư mục tool từ máy khác**: trong đó có khoá mã hoá (`.env`) và dữ liệu (`data\`) của người kia.
>
> Đừng đổi tên thư mục tool sau khi cài: Docker đặt tên database theo tên thư mục, đổi tên là tool mở ra database trống (dữ liệu cũ vẫn còn, đổi lại tên cũ là thấy).

**Cách thủ công (cho người sửa code):** mở terminal ở thư mục tool rồi chạy lần lượt:

```bash
pnpm install                      # cài thư viện
pnpm run setup                    # tạo file .env và khoá mã hoá TOKEN_ENC_KEY
pnpm db:up                        # bật database (Docker)
pnpm --filter server db:migrate   # tạo các bảng trong database
pnpm dev                          # chạy tool (bản phát triển)
```

Chạy kiểu này thì mở **http://127.0.0.1:5173**.

> ⚠️ **Sao lưu `TOKEN_ENC_KEY` trong file `.env`.**
> Token Facebook, App Secret, token Telegram và key Gemini đều được mã hoá bằng khoá này.
> Mất khoá hoặc đổi khoá thì tool không đọc được các thông tin đã lưu, và phải nhập lại từ đầu.
> `pnpm run setup` không bao giờ ghi đè khoá đã có.

### 1.3. Tool gồm 3 phần chạy cùng lúc

| Phần | Cổng | Việc |
|---|---|---|
| Web | 5173 (bản dev) | Giao diện |
| API | 3000 | Nhận thao tác từ giao diện |
| **Worker** | — | **Đăng bài đúng giờ**, theo dõi thư mục nhập, gửi Telegram, đồng bộ số liệu 3 giờ/lần, kiểm tra cảnh báo 10 phút/lần |

`pnpm dev` chạy cả 3 phần. **Tắt worker thì tool không đăng bài**, dù giao diện vẫn mở được.

### 1.4. Chạy hằng ngày

**Bấm đúp `chay-tool.bat`.** File này tự bật Docker, database và tool rồi mở trình duyệt. Tool đang chạy sẵn thì chỉ mở trình duyệt.

- Giữ cửa sổ đen mở, đóng là tool ngừng đăng bài (trừ khi đã bật tự chạy).
- Muốn mở từ Desktop: bấm chuột phải vào `chay-tool.bat` → **Send to → Desktop (create shortcut)**. Đừng kéo hẳn file ra Desktop.

Các lệnh tương ứng cho người quen dùng terminal:

- `pnpm start`: bản chạy thật. Giao diện mở ở **http://127.0.0.1:3000**.
- `pnpm autostart:install`: tự chạy tool mỗi khi đăng nhập Windows. Script sẽ:
  - chờ Docker
  - bật database
  - cập nhật bảng
  - chạy tool
  - ghi log vào `data\logs\app-YYYY-MM-DD.log`
- `pnpm autostart:remove`: tắt tự chạy.

**Khi có bản mới**, bấm đúp **`cap-nhat.bat`**. File này lấy code mới, tắt tool đang chạy, cập nhật database rồi bật lại; dữ liệu và `.env` giữ nguyên. Nên chạy lúc không có bài sắp tới giờ đăng.

Làm tay thì chạy `git pull`, `pnpm install`, `pnpm --filter server db:migrate`, rồi khởi động lại tool để cả worker nhận code mới.

---

## 2. Tạo Meta App (làm một lần)

Tool cần một app của riêng bạn trên Meta để được phép đăng bài và đọc số liệu.

### 2.1. Tạo app

1. Vào **https://developers.facebook.com/apps** → **Create App**.
2. Chọn loại **Business**. Nếu Meta hỏi trường hợp sử dụng, chọn mục **quản lý Trang** (*Manage everything on your Page*).
3. Đặt tên tuỳ ý, ví dụ "Tool đăng bài".

### 2.2. Thêm quyền

Vào **Use cases → (mục quản lý Trang) → Customize → Permissions** và bấm **Add** cho đủ 5 quyền:

| Quyền | Dùng để |
|---|---|
| `pages_show_list` | Liệt kê các trang bạn quản lý |
| `pages_read_engagement` | Đọc bài, bình luận, cảm xúc |
| `pages_manage_posts` | Đăng bài, hẹn lịch bài |
| `pages_manage_engagement` | **Đăng comment** dưới bài |
| `read_insights` | Lượt xem, người xem, tương tác, người theo dõi (trang Tổng quan) |

- Không thấy quyền nào thì tìm ở **App Review → Permissions and Features**.
- Giao diện Meta hay đổi nên tên mục có thể hơi khác.

### 2.3. Chế độ Development, không cần Meta duyệt

App mới tạo ở chế độ **Development**. Chế độ này đủ dùng nếu:

- **tài khoản Facebook của bạn có vai trò trong app** (người tạo app mặc định là Admin), và
- **bạn là quản trị viên của các trang.**

Muốn dùng tài khoản Facebook khác để lấy token thì thêm tài khoản đó ở **App Roles → Roles** (vai trò Admin hoặc Developer).

> Lưu ý: khi app ở chế độ Development, bài đăng có thể chỉ hiện với những người có vai trò trong app. Hãy kiểm tra bằng một tài khoản ngoài app trước khi chạy thật.

### 2.4. Đưa App ID và App Secret vào tool

1. Trong app trên Meta: **App settings → Basic**. Sao chép **App ID** và **App Secret** (bấm *Show*).
2. Trong tool: **Cài đặt → Meta App**, dán hai giá trị rồi lưu.
   - App Secret được mã hoá và **không hiện lại** sau khi lưu. Muốn đổi thì dán giá trị mới.

> Nếu bạn bấm **Reset App Secret** trên Meta thì toàn bộ token cũ hết hiệu lực. Khi đó phải dán App Secret mới vào tool, rồi nhập lại token (mục 3).

---

## 3. Token fanpage

### 3.1. Lấy token và nhập trang

1. Mở **Graph API Explorer**: https://developers.facebook.com/tools/explorer
2. Ô **Meta App**: chọn app ở mục 2. Ô **User or Page**: chọn **User Token**.
3. Ô **Permissions**: thêm đủ **5 quyền** ở mục 2.2.
4. Bấm **Generate Access Token**. Facebook sẽ mở hộp thoại xin quyền:
   - bấm **Chỉnh sửa quyền truy cập**, **tick tất cả các trang** muốn dùng với tool
   - đồng ý tất cả các quyền
5. Sao chép token.
6. Trong tool: **Fanpage → "+ Thêm trang"**, dán token rồi chọn các trang.
   - Trang đã có trong tool vẫn chọn lại được. Tool ghi đè token cũ, không tạo trang trùng.

### 3.2. Token dùng được bao lâu?

Token bạn copy từ Graph API Explorer chỉ sống **1–2 giờ**, nhưng **không cần lo**:

- **Tool tự đổi token:** lúc nhập trang, tool dùng App ID và App Secret để đổi token đó sang **token dài hạn** (`fb_exchange_token`).
- **Token trang không hết hạn:** từ token dài hạn, tool lấy token riêng cho từng trang. Đã kiểm tra thực tế ngày 19/12/2026 bằng `debug_token`, token trang có `expires_at = 0`, tức là **không hết hạn**.
- **Quyền đọc dữ liệu thì có hạn:** quyền này hết sau **90 ngày** kể từ lần cuối bạn cấp quyền (`data_access_expires_at`).
  - Quá hạn thì tool vẫn có thể đăng bài, nhưng **số liệu và bình luận có thể không đọc được**.
  - 👉 **Nhập lại token (mục 3.1) khoảng 2–3 tháng một lần** để gia hạn.

### 3.3. Khi nào token bị hỏng?

Token trang hết hiệu lực ngay khi một trong các việc sau xảy ra:

- đổi mật khẩu Facebook, hoặc Facebook bắt đăng nhập lại vì lý do bảo mật
- gỡ app khỏi **Cài đặt Facebook → Doanh nghiệp tích hợp**
- tài khoản mất quyền quản trị trang
- Reset App Secret

**Tool báo token hỏng bằng:**

- thẻ **TOKEN HỎNG** ở màn Fanpage
- cảnh báo mức chặn ở màn **Cảnh báo**
- tin nhắn Telegram (nếu đã kết nối)

**Tool tự kiểm tra token** sau mỗi lần đăng bài lỗi do token. Bạn cũng có thể bấm **Kiểm tra** ở từng trang.

**Cách sửa:** làm lại mục 3.1.

### 3.4. Kiểm tra token đủ quyền chưa

Dán token vào **https://developers.facebook.com/tools/debug/accesstoken** rồi xem dòng **Scopes**.

Phải có đủ 5 quyền ở mục 2.2. Hay bị thiếu nhất:

- `pages_manage_engagement`: thiếu thì **comment không đăng được**
- `read_insights`: thiếu thì **Tổng quan không có lượt xem**

---

## 4. Telegram (không bắt buộc)

Tool gửi về Telegram:

- **bài đăng lỗi**
- **cảnh báo** (trừ cảnh báo nhẹ)
- **tóm tắt hằng ngày lúc 21:00**: đã đăng, lỗi, bỏ lỡ, bài sắp đăng 24 giờ tới, cảnh báo đang mở

**Cách kết nối** (ở **Cài đặt → Telegram**):

1. **Tạo bot:**
   - Trên Telegram, nhắn cho **@BotFather** → gõ `/newbot`, đặt tên.
   - BotFather sẽ gửi lại **Bot Token**, dạng `123456:ABC...`.
2. **Dán Bot Token** vào tool và lưu.
3. **Lấy Chat ID:**
   - Mở bot vừa tạo và nhắn một tin bất kỳ. Muốn nhận tin trong nhóm thì thêm bot vào nhóm rồi nhắn trong nhóm.
   - Quay lại tool bấm **"Tự lấy Chat ID"**. Không tìm thấy thì nhắn lại cho bot rồi bấm thêm lần nữa.
4. Bấm **"Gửi thử"**. Telegram nhận được tin "Tool đã nối Telegram thành công" là xong.
5. Bật/tắt **"Tóm tắt hằng ngày lúc 21:00"** tuỳ ý.

Chưa kết nối Telegram thì tool chỉ hiện một cảnh báo nhẹ, mọi chức năng khác vẫn chạy.

---

## 5. Gemini AI (không bắt buộc)

Gemini dùng để **tự viết caption từ nội dung video**, cho cả video thả vào thư mục nhập lẫn video ở **Soạn bài → Video AI**. Gemini cũng dùng để viết thêm nội dung cho kho bài.

1. Lấy API key tại **https://aistudio.google.com/apikey** → **Create API key**.
2. Trong tool: **Cài đặt → Gemini AI**, dán key và lưu.
   - Key được mã hoá và không hiện lại sau khi lưu.
   - Có thể đặt key trong file `.env` (`GEMINI_API_KEY=`). Key nhập ở Cài đặt được ưu tiên hơn.
3. **Mô hình** mặc định là `gemini-3.5-flash-lite`. Đây là mô hình rẻ, đủ dùng cho caption.
4. Bấm **"Kiểm tra kết nối"**. Lần kiểm tra này **có thể tính phí** nhỏ vào tài khoản Google.

Không có key, hoặc Gemini lỗi, thì tool dùng **tên file làm caption** và chỉ **lưu nháp**, không tự đăng.

---

## 6. Thư mục nhập video (không bắt buộc)

Thả video vào thư mục là tool tự nhận, tự viết caption (nếu có Gemini) và tự xếp lịch.

- **Vị trí mặc định:** `data\inbox` trong thư mục tool. Đổi được ở màn **Kho nội dung**.
- **Thư mục con được tạo sẵn** cho mỗi trang và mỗi nhóm:

  | Thả video vào | Kết quả |
  |---|---|
  | `data\inbox\` (thư mục gốc) | Chỉ lưu vào kho, không tạo bài |
  | `data\inbox\<Tên trang>_<ID trang>\` | Tạo bài cho trang đó |
  | `data\inbox\group_<Tên nhóm>\` | Tạo bài cho các trang trong nhóm. Tool ưu tiên trang chưa đăng video này |

- **Định dạng:** **MP4/MOV**, tối đa **1 GB**/file. Copy file xong, chờ khoảng 5 giây là tool nhận.
- **Tool tự bỏ qua** các thư mục `_trung` (video trùng), `_loi` (lỗi) và `_bo_qua`.
- **Video đã nhận** được chuyển vào `data\media`.
- **Lịch đăng:** trang chưa có quy tắc hẹn lịch (màn Fanpage) thì bài chỉ được **lưu nháp**.

Chi tiết luồng video AI: `docs/video-ai.md`.

---

## 7. Vận hành (Cài đặt → Vận hành)

Có sẵn giá trị mặc định, chỉ đổi khi cần:

| Cài đặt | Mặc định | Ý nghĩa |
|---|---|---|
| Giãn cách giữa các bài | 3–8 phút | Hai bài trên cùng trang cách nhau ngẫu nhiên trong khoảng này |
| Bài lỡ giờ khi máy tắt | Dời sang khung trống kế tiếp | Hoặc đánh dấu "lỡ" nếu trễ quá 6 giờ |
| Chế độ đăng mặc định | Tool đăng | Hoặc hẹn lịch thẳng lên Facebook, để máy tắt vẫn đăng |
| Giãn cách đăng lại video (thư mục nhóm) | 3 ngày | Video đã đăng thì trang khác trong nhóm chỉ đăng sau ít nhất N ngày |
| Dọn file đã đăng | Tắt | Bật để xoá video đã đăng sau N ngày cho đỡ đầy ổ |

---

## 8. Kiểm tra sau khi cài

- [ ] Mở được giao diện. Ô góc trái dưới ghi **"Máy chủ ổn định"**.
- [ ] **Cài đặt → Meta App** đã lưu App ID và App Secret.
- [ ] **Fanpage** có đủ trang, **không** trang nào mang thẻ "TOKEN HỎNG".
- [ ] **Tổng quan → Đồng bộ ngay**: sau 1 phút có lượt xem. Trang quá ít người theo dõi thì Facebook không trả số liệu.
- [ ] (Nếu dùng) Telegram **Gửi thử** thành công.
- [ ] (Nếu dùng) Gemini **Kiểm tra kết nối** thành công.
- [ ] Đăng thử một bài cho một trang, rồi xem bài trên Facebook.
- [ ] Ghi lịch **nhập lại token sau 2–3 tháng** (mục 3.2).

## 9. Sự cố thường gặp

| Hiện tượng | Cách xử lý |
|---|---|
| "Chưa cấu hình Facebook App ID/Secret" khi thêm trang | Làm mục 2.4 |
| Thêm trang không thấy trang nào | Lúc cấp quyền chưa tick trang. Làm lại 3.1 bước 4 |
| Thẻ **TOKEN HỎNG** | Xem mục 3.3 rồi nhập lại token |
| Bài lên nhưng **comment không lên** | Token thiếu `pages_manage_engagement`. Thêm quyền (2.2) rồi nhập lại token (3.1) |
| Tổng quan toàn "—", ghi "Cần quyền read_insights" | Token thiếu `read_insights`, làm giống dòng trên |
| Bài không đăng dù tới giờ | Worker không chạy. Xem lại mục 1.3, khởi động lại tool |
| Lỗi "TOKEN_ENC_KEY phải là 32 byte…" khi khởi động | Chạy `pnpm run setup`. Nếu đã có khoá cũ thì chép lại khoá đã sao lưu vào `.env` |
| Lỗi kết nối database | Bấm đúp `chay-tool.bat` |
| Lỗi "ports are not available" khi bật database | Cổng database bị phần mềm khác dùng. Mở `.env`, đổi cổng ở **cả hai** dòng `DATABASE_URL` và `DB_PORT` sang số khác giống nhau (ví dụ 55433), rồi bấm đúp `chay-tool.bat` |
| Video thả vào thư mục mà không được nhận | Kiểm tra đúng định dạng MP4/MOV ≤ 1 GB, đúng tên thư mục (mục 6), và worker đang chạy |

Giải thích từng con số ở Tổng quan và bảng Nội dung: `docs/report/2026-12-19-so-lieu-noi-dung.md`.
