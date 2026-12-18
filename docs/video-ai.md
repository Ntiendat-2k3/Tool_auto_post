# Tạo caption từ video và lên lịch

## Nhập tự động qua Kho nội dung

1. Mở **Kho nội dung → Mở inbox**. Thả video MP4 hoặc MOV tối đa 1 GB vào thư mục gốc để chỉ lưu trong kho. Thả vào thư mục trang hoặc nhóm để tạo bài. Nhóm sẽ chọn một trang đang hoạt động. Nếu trang chưa có quy tắc đăng, bài được lưu nháp.
2. Khi worker chạy, video hợp lệ sẽ rời inbox và được chuyển vào kho media. Nếu đã cấu hình khóa, video được gửi tới Google Gemini để viết caption. Có thể phát sinh phí API. Khi không tạo được caption, ứng dụng dùng tên file chỉ bỏ đuôi cuối cùng. Ví dụ `07_Bình_minh.v2.mp4` cho caption `07_Bình_minh.v2`.
3. Theo dõi tiến độ trong bảng **Kho nội dung**, 20 video mỗi trang. Tìm theo tên hoặc caption, lọc theo thư mục, trạng thái hoặc nguồn caption. Bấm một dòng để phát video và xem toàn bộ caption, trang nhận, lịch và lỗi nếu có. Video đã được dọn vẫn còn thông tin và caption.
4. Muốn tạo bài từ video **Chỉ lưu kho**, thả lại cùng nội dung vào thư mục trang hoặc nhóm. Worker dùng lại video và caption trong kho. Bản vừa thả được chuyển vào `_trung` khi bài đã được tạo.
5. Vào **Thiết lập kho** để xem nhật ký nhập, đổi thư mục và quản lý các kho mẫu, bình luận, link, ảnh bình luận, tiểu sử và quy tắc nội dung. Caption video được lưu trong cơ sở dữ liệu. Cặp video và file `.mp4.txt` hoặc `.mov.txt` từ phiên bản thử được liệt kê riêng để tránh nhập lại.

## Soạn video thủ công

1. Vào **Cài đặt → Gemini AI**. Nhập khóa API và chọn model hỗ trợ video, lưu rồi kiểm tra kết nối. Nút kiểm tra chỉ đọc thông tin model. Để thử luồng video, dùng một clip ngắn và để chế độ tự lên lịch tắt.
2. Vào **Soạn bài → Video AI**, chọn Video (MP4/MOV) hoặc Reel (MP4 dọc 9:16, 3–90 giây) trước khi thêm tệp. Có thể chọn tối đa 100 tệp, mỗi tệp tối đa 1 GB. Giới hạn thực tế còn tùy model và hạn mức tài khoản.
3. Nhập yêu cầu về văn phong nếu muốn và chọn có thêm hashtag hay không. Khi bấm **Tạo caption**, ứng dụng tải lần lượt từng video lên máy chủ của bạn rồi gửi hình ảnh và âm thanh cho Google Gemini. Chỉ dùng video bạn được phép chia sẻ. Phí API có thể phát sinh. Máy chủ yêu cầu xóa bản tạm trên Gemini sau mỗi lần xử lý. Nếu xóa thất bại, máy chủ ghi cảnh báo. Tệp trên máy chủ ứng dụng vẫn theo cơ chế dọn media hiện có.
4. Giữ trang mở. Bạn có thể xem clip, sửa caption (tối đa 2.200 ký tự) hoặc bấm **Viết lại**. Bản nháp chỉ giữ trong phiên soạn. Nút dừng chờ bước đang chạy kết thúc.
5. Chọn các trang đang hoạt động, giờ bắt đầu theo giờ Việt Nam và khoảng cách giữa các video. **Lên lịch** tạo một bài cho từng video có caption hợp lệ trên các trang đã chọn. Xem giờ thực tế ở **Hàng đợi**. Khoảng giãn giữa các trang của cùng một bài theo cấu hình sẵn có.

## Chạy tự động

Bật **Tự lên lịch** trước khi tạo caption và chọn **Tạo caption và lên lịch**. Mỗi video thành công được đưa vào hàng đợi ngay sau khi AI trả kết quả. Bài có thể được đăng theo lịch ngay cả khi các video còn lại vẫn đang xử lý. Nên chừa đủ thời gian tải lên và phân tích trước giờ bắt đầu.

Video lỗi giữ vị trí trong lịch và không làm lệch caption của các video khác. Có thể thử lại riêng từng video. Nếu mất phản hồi ở bước tạo bài, hãy kiểm tra Hàng đợi trước khi tạo lại để tránh đăng trùng. Dừng hoặc làm mới danh sách không hủy bài đã xếp lịch.
