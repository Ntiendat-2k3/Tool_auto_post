# Tạo caption từ video và lên lịch

1. Vào **Cài đặt → Gemini AI**. Nhập khóa API và chọn model hỗ trợ video, lưu rồi kiểm tra kết nối. Nút kiểm tra chỉ đọc thông tin model. Để thử luồng video, dùng một clip ngắn và để chế độ tự lên lịch tắt.
2. Vào **Soạn bài → Video AI**, chọn Video (MP4/MOV) hoặc Reel (MP4 dọc 9:16, 3–90 giây) trước khi thêm tệp. Có thể chọn tối đa 100 tệp, mỗi tệp tối đa 1 GB. Giới hạn thực tế còn tùy model và hạn mức tài khoản.
3. Nhập yêu cầu về văn phong nếu muốn và chọn có thêm hashtag hay không. Khi bấm **Tạo caption**, ứng dụng tải lần lượt từng video lên máy chủ của bạn rồi gửi hình ảnh và âm thanh cho Google Gemini. Chỉ dùng video bạn được phép chia sẻ. Phí API có thể phát sinh. Máy chủ yêu cầu xóa bản tạm trên Gemini sau mỗi lần xử lý. Nếu xóa thất bại, máy chủ ghi cảnh báo. Tệp trên máy chủ ứng dụng vẫn theo cơ chế dọn media hiện có.
4. Giữ trang mở. Bạn có thể xem clip, sửa caption (tối đa 2.200 ký tự) hoặc bấm **Viết lại**. Bản nháp chỉ giữ trong phiên soạn. Nút dừng chờ bước đang chạy kết thúc.
5. Chọn các trang đang hoạt động, giờ bắt đầu theo giờ Việt Nam và khoảng cách giữa các video. **Lên lịch** tạo một bài cho từng video có caption hợp lệ trên các trang đã chọn. Xem giờ thực tế ở **Hàng đợi**. Khoảng giãn giữa các trang của cùng một bài theo cấu hình sẵn có.

## Chạy tự động

Bật **Tự lên lịch** trước khi tạo caption và chọn **Tạo caption và lên lịch**. Mỗi video thành công được đưa vào hàng đợi ngay sau khi AI trả kết quả. Bài có thể được đăng theo lịch ngay cả khi các video còn lại vẫn đang xử lý. Nên chừa đủ thời gian tải lên và phân tích trước giờ bắt đầu.

Video lỗi giữ vị trí trong lịch và không làm lệch caption của các video khác. Có thể thử lại riêng từng video. Nếu mất phản hồi ở bước tạo bài, hãy kiểm tra Hàng đợi trước khi tạo lại để tránh đăng trùng. Dừng hoặc làm mới danh sách không hủy bài đã xếp lịch.
