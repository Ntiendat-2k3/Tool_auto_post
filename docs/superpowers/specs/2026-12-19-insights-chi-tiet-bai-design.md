# Số liệu chi tiết từng bài trong bảng Insights

**Mục đích.** Khi mở rộng một bài trong "Thư viện nội dung" (ContentModal), ngoài biểu đồ giữ chân
còn có thêm các khối giống app Facebook. Số liệu là phần cốt lõi của dự án nên **chỉ hiện đúng thứ
Facebook trả**, ghi rõ nghĩa khi nghĩa khác app.

## Đã kiểm chứng trên API thật (v27, trang Auto reel, 19/12/2026)
Chỉ đọc; lấy được trong lần gọi danh sách bài `/{page}/published_posts?fields=insights.metric(...)`:

| Khối | Chỉ số (cấp bài) | Kết quả thật |
|---|---|---|
| Theo dõi / chưa theo dõi | `post_media_view` + `.breakdown(is_from_followers)` (gọi riêng) | `[{value:6,is_from_followers:"0"},{value:0,is_from_followers:"1"}]` — **theo lượt xem** |
| Lượt xem ≥3 giây | `post_video_views` (lifetime) | reel 27 lượt xem → 5; reel 6 → 3 |
| Nguồn | `post_video_views_by_distribution_type` | `{"page_owned":5}` — chỉ chia trang đăng / được chia sẻ, **theo lượt xem ≥3 giây** |
| Độ tuổi & giới tính | `post_video_view_time_by_age_bucket_and_gender` | hợp lệ, đang rỗng (cần ~100 người xem); **thời gian xem (ms)** |
| Quốc gia | `post_video_view_time_by_country_id` | hợp lệ, `{}`; **thời gian xem** |

Không có qua API: nguồn kiểu app (Lưu lượng truy cập, Reels, Bảng feed…).
Lỗi sẵn có: `views3s` của reel luôn null vì `total_video_views` không trả cho reel → dùng `post_video_views` cấp bài.

## Cách làm (đã chọn: A)
- **A. Lấy lúc đồng bộ định kỳ, lưu DB** — +1 lần gọi/trang (breakdown); số khớp với mốc "cập nhật lúc" của các cột khác. ✅
- B. Gọi Facebook khi mở rộng bài — mới nhất nhưng chờ và lệch với dòng bảng. Không chọn.

## Thiết kế
- Bộ chỉ số bài đầu tiên thêm `post_video_views`, `post_video_views_by_distribution_type`,
  `post_video_view_time_by_age_bucket_and_gender`, `post_video_view_time_by_country_id`; các bộ dự phòng giữ nguyên.
- Gọi thêm `published_posts` với `insights.metric(post_media_view).breakdown(is_from_followers)`; lỗi không chặn sync (trừ lỗi token/giới hạn/mạng như hiện tại).
- `fb_post_stats` thêm: `views_from_followers`, `views_from_non_followers` (int), `views_by_distribution`,
  `view_time_by_age_gender`, `view_time_by_country` (jsonb `Record<string, number>`). Object rỗng `{}` ⇒ null.
- `views3s` = `post_video_views` cấp bài, không có thì `total_video_views` cấp video.
- Lưu nguyên khoá Facebook trả (không đoán định dạng). Giao diện: khoá dạng `M.25-34`/`F.`/`U.` thì tách giới tính + tuổi,
  khoá lạ hiện nguyên; mã quốc gia 2 chữ đổi tên bằng `Intl.DisplayNames('vi')`. Top 3 + "Khác", phần trăm 1 chữ số.
- Khối mở rộng: "Người xem theo dõi trang" (mọi loại bài), còn lại chỉ video/reel: "Lượt xem / Xem ≥3 giây",
  "Độ tuổi & giới tính (theo thời gian xem)", "Quốc gia (theo thời gian xem)", "Nguồn lượt xem ≥3 giây".
  Không có số ⇒ dòng xám: nhân khẩu học "Facebook chỉ trả khi bài có khoảng ≥100 người xem", còn lại "Chưa có số liệu".

## Ngoài phạm vi
Khu vực (region), nhân khẩu học theo số người (API không có cho reel), nguồn kiểu app.
