# Trang chi tiết fanpage giống Facebook — kế hoạch

> For agentic workers: thực thi inline (superpowers:executing-plans), chủ dự án chọn "tự làm hết".

**Goal:** Trang chi tiết fanpage có khung Lượt xem (chọn kỳ, 4 thẻ, biểu đồ), 3 thẻ phân tích, bảng
"Bài của trang" đầy đủ như Thư viện nội dung, mở dòng ra chi tiết bài như "Thông tin chi tiết về bài viết".

**Spec:** docs/superpowers/specs/2026-12-20-trang-chi-tiet-nhu-facebook-design.md

## Kiểm chứng thêm trên API (2026-12-20)
- `post_video_views_60s_excludes_shorter` có ở cấp bài, cả reel ⇒ "Xem tối thiểu 1 phút" là số thật.
- Không có chỉ số hiển thị nào (`post_impressions*` bị từ chối) ⇒ bỏ cột "Lượt hiển thị".
- Chỉ số trang: gọi một lần tối đa ~90 ngày (120 ngày bị từ chối) ⇒ chia 2 cửa sổ 60 ngày.

## Global Constraints
- Token mã hoá, lỗi qua scrubToken, không trả token qua HTTP.
- Lỗi tạm thời không xoá số đã lưu (coalesce như cũ, áp cho cột mới).
- Kỳ: 1, 7, 14, 28, 30, 60. Trang "Tất cả trang" vẫn chỉ 7/30.
- Test đường chính + trường hợp "không được xảy ra".

## Task 1: Dữ liệu ở server (schema, đồng bộ)
- Migration 0019: `page_stats_daily` + `views_3s`, `view_time_ms` (bigint), `views_30s`,
  `views_from_followers`, `views_from_non_followers`; `fb_post_stats` + `reactions_by_type` (jsonb), `clicks`;
  bảng `fb_post_snapshots(post_id → fb_post_stats cascade, at timestamptz, views, viewers, PK(post_id, at))`.
- Sync: PAGE_METRICS thêm `views3s: page_video_views`, `viewTimeMs: page_video_view_time`,
  `views30s: page_video_complete_views_30s`; thêm lần gọi `page_media_view` breakdown `is_from_followers`;
  chỉ số trang lấy lùi 120 ngày qua 2 cửa sổ; bài lấy lùi 60 ngày.
- Bộ chỉ số bài đầu tiên thêm `post_reactions_by_type_total`, `post_clicks`, `post_video_views_60s_excludes_shorter`.
  `views60s` video = số cấp bài ?? số video cũ.
- Mỗi lần đồng bộ ghi mốc (views, viewers) cho bài ≤7 ngày tuổi; `runRecent()` mỗi giờ (cron `45 * * * *`)
  chỉ lấy bài ≤48 giờ (một lần gọi danh sách bài mỗi trang) và ghi mốc.
- Test: sync lưu đủ chỉ số trang mới + chia theo dõi; bài có cảm xúc theo loại/click/1 phút; runRecent ghi mốc.

## Task 2: Đọc dữ liệu (DTO, repository)
- `overviewRange` nhận 1/7/14/28/30/60.
- `overviewPage` thêm metric + series: `views3s`, `viewTimeMs`, `views30s`, `viewsFromFollowers`,
  `viewsFromNonFollowers`; `bestFormat: {kind, lift} | null` (7 ngày, trung vị theo loại, ≥2 loại).
- `contentPost` thêm `reactionsByType`, `clicks`, `snapshots: {at, views, viewers}[]`.
- Test db (rollback): overview trả số mới đúng kỳ và kỳ trước; content trả mốc.

## Task 3: Giao diện
- `PostsChart` nhận `format`, `unitLabel`, `showPosts`.
- `ViewsPanel`: chọn kỳ (ghi `ky`), khoảng ngày, 4 thẻ có % so kỳ trước, bấm thẻ đổi biểu đồ, công tắc "Hoạt động đăng".
- `InsightCards`: theo loại nội dung (từ bài trong kỳ), theo dõi/chưa theo dõi (trang), hiệu quả 7 ngày.
- `ContentTable` (thay ContentModal): bảng inline, cột như Thư viện nội dung + nút "Cột" bật cột của tool,
  lọc loại/nguồn, tìm, xuất CSV; mở dòng ra `PostDetail` giống Facebook.
- PageDetail bỏ "Người theo dõi", "Loại bài nào ăn view", "Mở bảng đầy đủ".
- Test: bấm thẻ đổi biểu đồ; PostDetail hiện các khối; bảng có cột Facebook.

## Review Focus
- Kỳ 1 ngày trước 15h (Facebook chưa chốt) ⇒ "Chưa có dữ liệu", không phải 0.
- Kỳ trước = 0 ⇒ "mới", không chia cho 0.
- Bài không phải video ⇒ không có khối video.
- Lần đồng bộ thiếu bộ chỉ số đầu ⇒ không xoá cảm xúc theo loại/click đã lưu.
- Mốc thời gian trùng giờ ⇒ không lỗi khoá chính.
