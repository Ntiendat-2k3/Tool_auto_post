# Trang chi tiết fanpage giống "Lượt xem" của Facebook

## Mục đích
Chủ 25 fanpage muốn xem số liệu một trang ngay trong tool, đủ và giống màn
"Thông tin chi tiết → Lượt xem" và "Thông tin chi tiết về bài viết" của Facebook,
không phải mở Facebook. Số liệu là lõi của dự án: chỉ hiện số Facebook trả qua API;
số nào khác nghĩa với app thì vẫn hiện nhưng ghi rõ nghĩa (quyết định trước đó của chủ dự án).

## Đã kiểm chứng trên API (v27, trang Auto reel, 2026-12-20, chỉ đọc)
| Cần | Chỉ số | Kết quả |
|---|---|---|
| Lượt xem theo ngày | `page_media_view` period day | có, lùi được 90 ngày một lần gọi |
| Xem ≥3 giây theo ngày | `page_video_views` | có |
| Thời gian xem theo ngày | `page_video_view_time` (ms) | có |
| Xem tối thiểu 1 phút | `page_video_views_60s`, `_1min` | **không có** → dùng `page_video_complete_views_30s` |
| Theo dõi/chưa theo dõi theo ngày | `page_media_view` breakdown `is_from_followers` | có |
| Tách theo loại nội dung (tab Thước phim/Bài viết/Tin) | breakdown `media_content_type`, `media_product_type` | **không có** |
| Cảm xúc theo loại của bài | `post_reactions_by_type_total` | có (`{"like":1}`) |
| Lượt click của bài | `post_clicks` | có |
| Thời gian xem TB / tổng của bài | `post_video_avg_time_watched` / `post_video_view_time` | có, khớp app (20 giây / 1:01) |
| Lượt xem của bài theo giờ | `post_media_view` period day | **không có** → tool tự ghi mốc |
| Nguồn "Reels / Trang của bạn" | — | **không có** → chỉ có trang tự đăng / được chia sẻ |

Facebook chốt ngày theo giờ Thái Bình Dương (mốc 07:00/08:00 UTC ≈ 14–15h giờ VN).

## Phương án
- A (chọn): hiện ngay trên trang chi tiết fanpage, bảng bài đầy đủ nằm luôn bên dưới,
  bấm bài nào thì mở rộng chi tiết ngay dưới dòng đó. Chủ dự án chọn.
- B: trang riêng cho chi tiết bài — chủ dự án từ chối ("không cần mở sang trang chi tiết").
- C: giữ bảng trong cửa sổ "Mở bảng đầy đủ" — chủ dự án từ chối.

## Thiết kế (trang chi tiết fanpage, trên xuống dưới)
Giữ nguyên: thanh chọn trang, đầu trang, hàng KPI, "Lịch 7 ngày tới".
Bỏ: khung "Người theo dõi", khung "Loại bài nào ăn view", nút + cửa sổ "Mở bảng đầy đủ".

1. **Khung Lượt xem** (thay "Lượt xem theo ngày · từng bài đăng")
   - Góc phải: chọn kỳ "Hôm nay · 7 · 14 · 28 · 30 · 60 ngày qua", hiện kèm khoảng ngày
     ("30 ngày qua: 20 Tháng 11 - 19 Tháng 12"). "Hôm nay" = ngày gần nhất Facebook đã chốt;
     chú thích ⓘ ghi rõ. Kỳ chọn ở đây áp cho cả trang chi tiết (KPI, các thẻ, bảng bài).
   - 4 thẻ, mỗi thẻ: tổng kỳ + mũi tên % so với kỳ ngay trước (xanh tăng, đỏ giảm, "– 0%" khi
     bằng): Lượt xem · Lượt xem trong tối thiểu 3 giây · **Lượt xem hết hoặc ≥30 giây**
     (ⓘ: Facebook không cung cấp "tối thiểu 1 phút" qua API) · Thời gian xem ("1 phút 13 giây").
   - Bấm thẻ → thẻ viền xanh, biểu đồ đường vẽ chuỗi theo ngày của chỉ số đó.
     Công tắc "Hoạt động đăng" bật/tắt chấm ngày có bài (giữ cam tool / xám đăng tay, rê xem bài).
   - Không làm tab Thước phim/Bài viết/Tin (API không tách).
2. **Hàng 3 thẻ**
   - *Lượt xem theo loại nội dung*: % lượt xem theo loại (Thước phim, Văn bản, Liên kết, Ảnh,
     Video), mỗi thanh chia người theo dõi / chưa theo dõi. Ghi rõ "tính trên các bài đăng trong
     kỳ" (Facebook tính mọi lượt xem phát sinh trong kỳ).
   - *Lượt xem theo người theo dõi so với người chưa theo dõi*: vòng tròn, cộng breakdown
     `is_from_followers` của trang trong kỳ (số đúng như app).
   - *Điều gì mang lại hiệu quả · 7 ngày qua*: loại bài có trung vị lượt xem cao nhất, "+N% so với
     các định dạng khác". Ít hơn 2 loại có bài → "Chưa đủ bài để so sánh".
3. **Bài của trang** — bảng đầy đủ hiện luôn (lọc, sắp xếp, xuất CSV như cửa sổ cũ), bài trong kỳ.
   Bấm dòng → mở rộng ngay dưới, bố cục như "Thông tin chi tiết về bài viết":
   - Lượt xem theo thời gian (trục: giờ/ngày kể từ lúc đăng) + Lượt xem, Người xem,
     Lượt xem trung bình trên mỗi người xem.
   - Tỷ lệ giữ chân (biểu đồ cũ) + Thời gian xem trung bình, Lượt xem tối thiểu 3 giây,
     Thời gian xem, Phần trăm video đã xem trung bình (= thời gian xem TB ÷ thời lượng, ghi rõ là tool tính).
   - N lượt tương tác: Cảm xúc, Lượt click, Bình luận, Lượt chia sẻ; Cảm xúc theo loại (7 loại).
   - Người theo dõi so với Người chưa theo dõi (vòng tròn); Lượt theo dõi (reel).
   - Cách mọi người tìm thấy: Nguồn (Trang tự đăng / Được chia sẻ, ghi rõ API không có Reels/Trang).
   - Người đã xem: tab Độ tuổi và giới tính / Quốc gia hàng đầu (theo thời gian xem, như đã làm).
   - Bài không phải video: ẩn khối giữ chân/thời gian xem/nguồn/người đã xem.
   - Khối nào chưa có số: "Chưa có dữ liệu" + lý do (như đã làm). Không có "Tín hiệu phân phối".

## Dữ liệu
- Kỳ: 1, 7, 14, 28, 30, 60 ngày. So kỳ trước cần gấp đôi ⇒ đồng bộ chỉ số trang lùi 120 ngày
  (chia ≤90 ngày mỗi lần gọi). Bài lấy lùi 60 ngày.
- Chỉ số trang theo ngày lưu thêm: xem ≥3 giây, thời gian xem, xem ≥30 giây, lượt xem từ người
  theo dõi / chưa theo dõi. Thiếu chỉ số nào thì thẻ đó "Chưa có dữ liệu", không ra 0.
- Bài lưu thêm: cảm xúc theo loại, lượt click.
- Lượt xem theo thời gian: mỗi lần đồng bộ ghi một mốc (bài, thời điểm, lượt xem, người xem).
  Thêm lượt đồng bộ nhẹ mỗi giờ chỉ cho bài đăng trong 48 giờ (một lần gọi danh sách bài mỗi
  trang); đồng bộ đầy đủ vẫn 3 giờ/lần. Chỉ có đường từ lúc bắt đầu ghi; trước đó ghi rõ.
- Trang tổng quan "Tất cả trang" giữ chọn 7/30 như cũ.

## Ràng buộc
Token luôn mã hoá; lỗi qua `scrubToken`; không trả token qua HTTP. Lỗi tạm thời của Facebook
không được xoá số đã lưu (giữ cách coalesce đã làm). Test chỉ đường chính + các trường hợp "không được xảy ra".

## Để người làm tự quyết
Cấu trúc component, tên cột/bảng, hình biểu đồ cụ thể theo bảng màu sẵn có, cách chia lệnh gọi 120 ngày.
