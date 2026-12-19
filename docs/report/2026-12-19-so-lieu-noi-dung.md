# Báo cáo: số liệu Facebook ở Tổng quan và bảng Nội dung

*Cập nhật 19/12/2026. Graph API v26. Mọi tên chỉ số dưới đây đã được gọi thử với trang thật.*

Tài liệu này giải thích từng con số hiện ở:

- **Tổng quan → Hiệu quả trên Facebook**: thẻ số liệu, biểu đồ, tiến độ từng trang, bài nổi bật.
- **Popup Nội dung**: mở khi bấm một trang hoặc bấm "Xem tất cả bài".

Với mỗi con số, tài liệu ghi rõ:

- số đó lấy từ đâu
- **số Facebook trả về** hay **số tool tự tính**
- giới hạn của nó

---

## 1. Dữ liệu được lấy thế nào

| Việc | Chi tiết |
|---|---|
| **Lịch đồng bộ** | Mỗi 3 giờ (`15 */3 * * *`, giờ VN), hoặc khi bấm **Đồng bộ ngay**. Code: `apps/server/src/modules/insights/insights.sync.ts` |
| **Quyền cần có** | `read_insights` (số liệu), `pages_read_engagement` (bài, bình luận, cảm xúc) |
| **Số liệu trang** | `GET /{page}/insights?period=day` trong 30 ngày → bảng `page_stats_daily` (mỗi trang một dòng mỗi ngày) |
| **Danh sách bài** | `GET /{page}/published_posts` trong 30 ngày, tối đa 500 bài/trang. **Gồm cả bài đăng tay**, có cả reel. Số liệu bài lấy kèm luôn trong lần gọi này (field expansion, 1 lần gọi cho 50 bài) |
| **Số liệu video/reel** | `GET /{page}/videos` kèm `video_insights`; `GET /{page}/video_reels` để biết video nào là reel |
| **Nơi lưu** | Bảng `fb_post_stats`: mỗi bài một dòng. Mỗi lần đồng bộ thì ghi đè số mới nhất |
| **Bài cũ hơn 30 ngày** | Vẫn còn trong database nhưng **không được cập nhật số nữa** |

**Số "trọn đời":** số liệu của từng bài là số **trọn đời** (lifetime), tức là cộng dồn từ lúc đăng tới lần đồng bộ gần nhất. Bộ lọc 7/30 ngày trong popup chỉ chọn **bài đăng trong khoảng đó**, không cắt số liệu theo ngày.

**Khi Meta đổi tên chỉ số:**

- Mỗi số liệu có một danh sách tên dự phòng. Tool thử lần lượt và dùng tên đầu tiên Facebook nhận.
- Nếu không tên nào được nhận, tool vẫn lấy bài nhưng không kèm số liệu, và ô hiện "—".

---

## 2. Số liệu trang (Tổng quan)

| Hiển thị | Chỉ số Facebook (tên dự phòng) | Ý nghĩa |
|---|---|---|
| Lượt xem | `page_media_view` (`page_impressions`) | Số lần nội dung của trang hiện trên màn hình, kể cả xem lại |
| Người xem | `page_total_media_view_unique` (`page_impressions_unique`) | Số người khác nhau đã xem |
| Tương tác | `page_post_engagements` | Tổng tương tác với bài của trang |
| Người theo dõi | `page_follows` (`page_fans`) + `followers_count` | Tổng follower cuối mỗi ngày. Số của hôm nay lấy `followers_count` hiện tại vì chính xác hơn |
| Lượt theo dõi mới | `page_daily_follows_unique` (`page_daily_follows`, `page_fan_adds_unique`) | Số người bấm theo dõi trong ngày |
| Lượt bỏ theo dõi | `page_daily_unfollows_unique` (`page_daily_unfollows`) | Số người bỏ theo dõi trong ngày |
| Người theo dõi thực | **Tool tính** | Lượt theo dõi mới − lượt bỏ theo dõi, cộng trong khoảng đang xem |
| Bài tool đã đăng | Database của tool (`post_targets`) | Không lấy từ Facebook |
| % tăng/giảm | **Tool tính** | (khoảng này − khoảng trước) ÷ khoảng trước. Ví dụ đang xem 30 ngày thì so với 30 ngày liền trước |

**Mục "Người theo dõi"** (giống trang Tổng quan về đối tượng của Facebook):

- **Biểu đồ:** lượt theo dõi mới theo ngày ở khung trên, lượt bỏ theo dõi ở khung dưới. Rê chuột vào một ngày để xem số "thực" của ngày đó.
- **Phạm vi:** chọn được "Tất cả trang" (cộng các trang) hoặc một trang.
- **Tăng/giảm:** so với khoảng liền trước. Ở ô "Lượt bỏ theo dõi" màu bị đảo, tăng là đỏ, nhưng mũi tên và chữ "Tăng/Giảm" vẫn giữ nguyên.
- **Bảng Tiến độ từng trang:** dưới số người theo dõi có dòng "+theo dõi · −bỏ theo dõi" của trang đó.
- **Hai số có thể lệch nhau:** "Tổng người theo dõi" lấy từ số follower cuối ngày, còn "Người theo dõi thực" cộng từ số theo ngày. Facebook chốt hai loại số này ở thời điểm khác nhau nên có thể lệch vài người. Ảnh chụp Facebook cũng vậy: 145 người thực nhưng tổng tăng 153.

**Lưu ý:**

- Facebook **không trả số liệu** cho trang quá ít người theo dõi. Khi đó trang hiện ghi chú "Facebook chưa có số liệu…".
- `page_impressions` / `post_impressions` đã bị Meta bỏ. Gọi thử sẽ nhận lỗi `(#100) The value must be a valid insights metric`.

---

## 3. Các cột trong bảng Nội dung

### 3.1. Số Facebook trả về

| Cột | Chỉ số Facebook | Áp dụng | Ý nghĩa |
|---|---|---|---|
| **Lượt xem** | `post_media_view` | mọi bài | Số lần bài hiện trên màn hình người xem, kể cả xem lại. Facebook gọi là "Lượt xem" |
| **Người xem** | `post_total_media_view_unique` | mọi bài | Số người khác nhau đã xem |
| **Cảm xúc** | `reactions.summary.total_count` | mọi bài | Thích, yêu thích, haha… cộng lại |
| **Bình luận** | `comments.summary.total_count` | mọi bài | Tổng bình luận, kể cả trả lời |
| **Chia sẻ** | `shares.count` | mọi bài | Số lần bài được chia sẻ |
| **Lượt theo dõi** | `post_video_followers` | reel/video | Số người theo dõi trang nhờ video này |
| **Lượt phát** | `blue_reels_play_count` (video thường: `total_video_views`) | reel/video | Số lần video bắt đầu phát, không tính phát lại |
| **Phát lại** | `fb_reels_replay_count` | reel | Số lần xem lại ngay sau khi xem hết. Cao nghĩa là video "cuốn" |
| **Thời gian xem** | `post_video_view_time` (`total_video_view_total_time`) | reel/video | Tổng thời gian mọi người đã xem, đơn vị mili giây |
| **Xem trung bình** | `post_video_avg_time_watched` (`total_video_avg_time_watched`) | reel/video | Thời gian trung bình mỗi lượt phát, kể cả xem lại |
| **Biểu đồ giữ chân** (mở dòng) | `post_video_retention_graph` | reel/video | Tỉ lệ người còn xem (0–1) ở 41 mốc chia đều thời lượng video: mốc 0 = đầu video, mốc 40 = cuối video |
| **Thời lượng** | trường `length` của video | reel/video | Độ dài video, đơn vị giây |
| **Xem ≥ 3 giây** | `post_video_views` (cấp bài, trọn đời); thiếu thì `total_video_views` | reel/video | Lượt xem từ 3 giây hoặc gần hết video. Chỉ khi Facebook không trả mới dùng ước tính (mục 3.2) |
| **Xem ≥ 1 phút** | `total_video_60s_excludes_shorter_views` | **chỉ video thường** | Với reel, Facebook trả rỗng, nên tool tự ước tính (mục 3.2) |

**Loại bài** (Reel / Video / Ảnh / Link / Chữ) được xác định từ:

- `attachments.media_type` và `status_type` của bài
- có trong `/video_reels` thì là **Reel**, không có thì là **Video**

**Bài "Tool"** là bài có `fb_post_id` khớp với một bài tool đã đăng (bảng `post_targets`). Các bài còn lại là **đăng tay**.

### 3.2. Số tool tự tính

Code: `apps/server/src/modules/insights/derived-metrics.ts`. Số tính ở server, nên bảng và file CSV giống nhau.

| Cột | Công thức | Ghi chú |
|---|---|---|
| **Tương tác** | cảm xúc + bình luận + chia sẻ | Cộng thẳng, không ước lượng |
| **Tỉ lệ tương tác** | tương tác ÷ người xem × 100% | So được bài của trang to với trang nhỏ. Facebook không có cột này |
| **Xem tới cuối** | mốc cuối của biểu đồ giữ chân × 100% | % người còn xem ở giây cuối video. Facebook không có cột này |
| **Xem ≥ 3 giây** (có dấu **≈**, chỉ khi Facebook không trả `post_video_views`) | lượt phát × tỉ lệ còn xem tại giây 3 | Xem phần giải thích bên dưới |
| **Xem ≥ 1 phút** (reel, có dấu **≈**) | lượt phát × tỉ lệ còn xem tại giây 60 | **Chỉ tính khi video ≥ 60 giây**, ngắn hơn thì để "—" |
| **Phân phối** (×2,0 / ×0,5) | lượt xem của bài ÷ **trung vị** lượt xem các bài **cùng trang, cùng loại** trong 30 ngày | Xem phần giải thích bên dưới |

**Cách tính "Xem ≥ 3 giây":**

- **Tỉ lệ còn xem tại giây t:** lấy vị trí `t ÷ thời lượng × 40` trên biểu đồ giữ chân, rồi nội suy tuyến tính giữa hai mốc gần nhất.
- **Ví dụ:** video 64 giây thì giây 3 rơi vào vị trí 1,9. Tỉ lệ nằm giữa mốc 1 và mốc 2, gần mốc 2 hơn.
- **Vì sao chỉ là ước tính:**
  - Biểu đồ giữ chân tính cả lượt xem lại, còn "lượt phát" thì không.
  - Mỗi mốc cách nhau khoảng 1/40 thời lượng, nên tool không biết chính xác giữa hai mốc.
- **Sai số kỳ vọng:** vài phần trăm. Dùng để so các bài với nhau là đủ.

**Vì sao "Xem ≥ 1 phút" bỏ trống với video ngắn hơn 1 phút:** với video ngắn, Facebook vẫn đếm "1 phút" bằng cách cộng thời gian xem lại. Từ số liệu API, tool không tách được phần đó, nên để trống thay vì ghi một số sai.

**Cách đọc cột "Phân phối":**

- **Cách hiển thị:**
  - **×2,0**: gấp đôi một bài bình thường của trang
  - **×0,5**: bằng một nửa
  - **≥ ×1,2**: hiện mũi tên lên (nổi)
  - **≤ ×0,8**: hiện mũi tên xuống (chìm)
- **Mốc so sánh** luôn là 30 ngày, không đổi theo bộ lọc 7/30 ngày, để con số ổn định.
- **Cần ít nhất 3 bài** cùng trang, cùng loại. Ít hơn thì để "—", vì so với 1–2 bài không có nghĩa.
- **Tách theo loại bài** vì reel thường nhiều lượt xem hơn ảnh rất nhiều. So reel với ảnh sẽ luôn ra "nổi".
- **Dùng trung vị** chứ không dùng trung bình, để một bài viral không kéo mốc lên làm mọi bài khác trông "chìm".
- **Không trùng với "Lượt phân phối" của Facebook** (+0,5x, −28,3x), vì Meta không công bố công thức và không có trong API. Hai bên cùng ý nghĩa nên bài nổi / bài chìm sẽ cùng hướng, nhưng **không khớp từng số**.

### 3.3. Không lấy được và không tính được

| Cột trên Facebook | Lý do |
|---|---|
| **Lượt hiển thị** | Meta đã bỏ `impressions` khỏi API (thay bằng "lượt xem"). Không có số nào khác để suy ra phần chênh. Trên giao diện Facebook, hai số này chỉ chênh nhau 3–7% |
| **Lượt phân phối** (số của Facebook) | Không có trong API. Tool thay bằng cột **Phân phối** tự tính (mục 3.2) |

**Các tên đã thử và bị từ chối** (19/12/2026), để lần sau khỏi thử lại:

- `fb_reels_impressions`
- `post_video_impressions`
- `blue_reels_impressions`
- `post_impressions_organic`
- `post_impressions_unique`
- `total_video_impressions`
- `total_video_views_unique`
- `post_video_views_3s`
- `fb_reels_3s_views`
- `blue_reels_3s_play_count`
- `post_video_views_60s`
- `post_video_complete_views`
- `post_video_reach`
- `fb_reels_distribution`
- `post_engaged_users`

---

## 4. Dải tổng trong popup

Dải tổng tính lại theo bộ lọc đang chọn (trang, khoảng ngày, loại, nguồn, ô tìm kiếm).

| Ô | Cách tính |
|---|---|
| Bài | số bài khớp bộ lọc |
| Lượt xem, Tương tác, Lượt theo dõi, Thời gian xem | cộng các bài |
| Người xem (cộng theo bài) | **cộng người xem của từng bài**. Một người xem 3 bài bị đếm 3 lần, nên số này lớn hơn "Người xem" của trang |
| Tỉ lệ tương tác | tổng tương tác ÷ tổng người xem |
| Xem trung bình / lượt phát | tổng thời gian xem ÷ tổng lượt phát |

Ba ô video (Lượt theo dõi, Thời gian xem, Xem trung bình) tự ẩn khi không có video nào.

---

## 5. Khi số liệu trông sai

| Hiện tượng | Nguyên nhân thường gặp |
|---|---|
| Mọi ô "—", ghi "Cần quyền read_insights" | Token thiếu quyền. Xem `docs/how_to_use/huong-dan-cai-dat.md` |
| Trang ghi "Facebook chưa có số liệu…" | Trang quá ít người theo dõi, hoặc chưa tick trang đó khi cấp quyền |
| Reel có Lượt xem nhưng không có biểu đồ giữ chân | Chưa đủ người xem, Facebook chưa dựng biểu đồ |
| Số của bài cũ không đổi nữa | Bài đã quá 30 ngày nên không còn được đồng bộ |
| Phân phối "—" | Trang có dưới 3 bài cùng loại trong 30 ngày |
| Số lệch vài % so với Facebook | Facebook chốt số chậm vài giờ. Tool đồng bộ 3 giờ/lần |
