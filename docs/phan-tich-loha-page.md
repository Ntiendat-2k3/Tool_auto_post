# Phân tích LoHa Page 6.3.2 (tham khảo để dựng app riêng)

Nguồn: `LoHa-Page-Setup-6.3.2.exe` được giải nén tĩnh bằng 7-Zip và `@electron/asar`. Không chạy app.
Bản giải nén nằm ở `_reference/` và chỉ dùng để tham khảo. Không chép code hay asset của nó vào app mới.

## 1. Kiến trúc quan sát được

| Lớp | Công nghệ (từ `package.json` và cấu trúc file) |
| --- | --- |
| Vỏ desktop | Electron, bộ cài NSIS (electron-builder), tự cập nhật bằng `electron-updater` |
| Backend cục bộ | Express 5 (`api-server`) chạy trong main process và phục vụ REST `/api/*` cho UI |
| UI | SPA (React + Vite, bundle `web-dist/assets/index-*.js`), font Inter / Plus Jakarta Sans |
| CSDL | SQLite (`better-sqlite3`), token mã hoá bằng Electron `safeStorage` |
| Tự động hoá trình duyệt | `playwright-core` điều khiển Chrome (`flow-chrome`, `flow-account`), cửa sổ phụ `auto-token` lấy token |
| Lịch đăng | `node-cron` + `scheduler` + `schedule-rule` (quy tắc khung giờ theo trang hoặc nhóm) |
| Mạng | Proxy HTTP/SOCKS (`https-proxy-agent`, `socks-proxy-agent`), xoay IP (`proxy-xoay`) |
| Công cụ kèm (Windows) | `bo-tai/`: python, ffmpeg, yt-dlp, node, script render, dùng để tải và dựng lại video từ kênh nguồn |
| Khác | `exceljs` (xuất báo cáo), `ws`, `chokidar` (theo dõi thư mục media) |
| Bảo vệ mã | Code backend được obfuscate rồi biên dịch thành **V8 bytecode (.jsc, bytenode)**, nên không đọc được logic gốc |

## 2. Bản đồ tính năng (suy ra từ tên module và 256 route API mà UI gọi)

Danh sách route đầy đủ: [loha-api-routes.txt](loha-api-routes.txt).

| Nhóm | Module backend | Route chính | Chức năng (suy luận) |
| --- | --- | --- | --- |
| Fanpage | `facebook`, `fb-api`, `tu-chua-token-trang` | `/api/pages*` (25) | Quản lý trang, cấu hình nội dung và bình luận theo trang, đếm bài, xoá bài hàng loạt, kiểm tra avatar |
| Nhóm trang | — | `/api/groups*` (20) | Gom trang thành nhóm, áp lịch và cấu hình theo nhóm |
| Token | `token-gate`, `auto-token-*` | `/api/tokens*`, `/api/token-pools` | Nhập token hàng loạt, làm mới, thay thế, kho token, chiến lược phân bổ |
| Bài đăng / lịch | `scheduler`, `schedule-rule`, `lich-hen`, `gian-cach-trang` | `/api/posts*`, `/api/scheduler/*`, `/api/schedule-rule*` | Hàng đợi bài, đăng ngay, đồng bộ trạng thái, giới hạn luồng song song, giãn cách giữa các trang |
| Kho nội dung | `file-service`, `video-pool`, `spintax` | `/api/content-pools`, `/api/link-pools`, `/api/comment-pools`, `/api/bio-pools`, `/api/spin/preview` | Kho caption, link, bình luận và bio. Spintax `{a\|b}` để tạo biến thể |
| Media cục bộ | `anh-trang`, `watermark*`, `overlay-ten` | `/api/anh-trang/*`, `/api/uploads-path` | Quét thư mục ảnh/video theo trang, đóng watermark, chèn tên trang |
| Kênh nguồn | `kenh-nguon*`, `bo-tai` | `/api/kenh-nguon/*` | Lấy video từ kênh khác (yt-dlp), render lại theo mẫu rồi đưa vào hàng đợi |
| AI | `sinh-caption`, `viec-sinh-*`, `gemini-web` | `/api/caption-ai/*`, `/api/avatar-ai/*` | Sinh caption và avatar bằng AI (Gemini) |
| Trợ lý AI | `tro-ly-*` (vòng lặp, MCP, nhà cung cấp, quyền, Telegram) | `/tro-ly`, `/mcp` | Agent chat điều khiển app qua công cụ, có MCP server và điều khiển qua Telegram |
| Tương tác | `reply-engine` | `/api/reply-rules`, `/api/auto-reply`, `/api/comments` | Tự trả lời bình luận theo luật, comment đầu bài |
| Insights | `insights-*`, `metrics` | `/api/insights`, `/api/dashboard/*` | Thống kê bài và trang, dashboard hoạt động |
| Instagram | `insta-*`, `ig-api` | `/api/insta/*` (36) | Phiên bản tương tự cho Instagram (tài khoản, nhóm, nội dung, hàng đợi, thống kê) |
| Proxy | `proxy*` | `/api/proxies*`, `/api/proxy-pools`, `/api/check-proxy` | Kho proxy, gán cho trang, đổi IP, kiểm tra |
| Hạn chế quốc gia | `han-che-quoc-gia-routes` | `/api/han-che-quoc-gia/*` | Đặt giới hạn quốc gia hiển thị cho trang |
| Thông báo | `telegram`, `broadcast` | `/api/telegram-*`, `/api/alerts`, `/api/notify-config` | Cảnh báo qua Telegram |
| Hệ thống | `license`, `updater`, `diagnostics`, `i18n`, `phan-cung` | `/api/license`, `/api/auth/*`, `/api/maintenance` | Bản quyền, cập nhật, chẩn đoán, đa ngôn ngữ (**không dựng lại phần license**) |

## 3. Giới hạn của phân tích
- Logic backend nằm trong V8 bytecode nên chỉ suy ra được **tính năng gì**, không thấy được **cách cài đặt chi tiết** (thuật toán lịch, cách gọi Graph API, cách lấy token).
- Phần "Chức năng" ở bảng trên là **suy luận** từ tên module, tên route và chuỗi trong UI. App chưa được chạy để quan sát.
- Đã chạy REA `analyze-javascript-application` trên `app.asar`: 2.635 file, 2.030 file JS được parse, độ phủ ở mức "partial". Hầu hết là `node_modules`. REA không tìm thấy BrowserWindow hay IPC handler nào phía main, vì main process nằm trong `.jsc`. Kết quả này xác nhận logic nghiệp vụ không khôi phục được bằng phân tích tĩnh. Evidence đầy đủ (~200 MB) lưu trong cache của REA: `ev_697dd8f0…`.

## 4. Gợi ý cho app riêng
Đăng bài lên Page nên dùng **Facebook Graph API chính thức**: Page access token lấy từ một app Meta của chính bạn, đăng qua `/{page-id}/feed`, `/photos` và `/videos`, có thể hẹn giờ bằng `scheduled_publish_time`. Cách này ổn định hơn và ít rủi ro khoá tài khoản hơn so với tự động hoá trình duyệt hay lấy token từ cookie.
