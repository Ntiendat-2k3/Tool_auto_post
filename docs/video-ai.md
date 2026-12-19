# Tạo caption từ video và lên lịch

## Nhập tự động qua Kho nội dung

1. Mở **Kho nội dung → Mở inbox**. Thả video MP4 hoặc MOV tối đa 1 GB vào thư mục gốc để chỉ lưu trong kho. Thả vào thư mục trang hoặc nhóm để tạo bài. Nhóm sẽ chọn một trang đang hoạt động. Nếu trang chưa có quy tắc đăng, bài được lưu nháp.
2. Worker chuyển video hợp lệ vào kho media. Nếu đã cấu hình khóa, worker gửi video tới Google Gemini để viết caption. Có thể phát sinh phí API. Worker chỉ tự lên lịch sau khi lưu được caption Gemini. Nếu AI lỗi hoặc thiếu khóa, ứng dụng dùng tên file bỏ đuôi cuối cùng làm caption và chỉ lưu nháp cho trang nhận. Ví dụ `07_Bình_minh.v2.mp4` cho caption `07_Bình_minh.v2`.
   Vào **Fanpage → chọn trang → Quy tắc hẹn lịch** để xem lịch riêng hoặc lịch kế thừa. Khi hàng đợi của trang trống và tắt **Bài đầu tiên đăng ngay**, bài đầu chờ đủ khoảng nghỉ hoặc đến khung giờ kế tiếp. Nếu chưa có quy tắc, bài được lưu nháp.
3. Theo dõi tiến độ trong bảng **Kho nội dung**, 20 video mỗi trang. Tìm theo tên hoặc caption, lọc theo thư mục, trạng thái hoặc nguồn caption. Bấm một dòng để phát video và xem toàn bộ caption, trang nhận, lịch và lỗi nếu có. Video đã được dọn vẫn còn thông tin và caption.
4. Mỗi lần thả video MP4 hoặc MOV hợp lệ là một lượt nhập mới, kể cả khi trùng tên hay nội dung. Worker tạo caption riêng và có thể xếp lịch thêm một bài trên trang nhận. Ảnh và các loại file khác được giữ nguyên trong thư mục. Các bản sao cũ trong `_trung` chỉ được nhập nếu bạn thả lại vào thư mục trang, nhóm hoặc thư mục gốc.
5. Vào **Thiết lập kho** để xem nhật ký nhập, đổi thư mục và quản lý các kho mẫu, bình luận, link, ảnh bình luận, tiểu sử và quy tắc nội dung. Caption video được lưu trong cơ sở dữ liệu. Cặp video và file `.mp4.txt` hoặc `.mov.txt` từ phiên bản thử được liệt kê riêng để tránh nhập lại.

## Soạn video thủ công

1. Vào **Cài đặt → Gemini AI**. Nhập khóa API và chọn model hỗ trợ video, lưu rồi kiểm tra kết nối. Nút kiểm tra yêu cầu Gemini tạo một câu ngắn và có thể tính phí API. Để thử luồng video, dùng một clip ngắn và để chế độ tự lên lịch tắt.
2. Vào **Soạn bài → Video AI**, chọn Video (MP4/MOV) hoặc Reel (MP4 dọc 9:16, 3–90 giây) trước khi thêm tệp. Có thể chọn tối đa 100 tệp, mỗi tệp tối đa 1 GB. Giới hạn thực tế còn tùy model và hạn mức tài khoản.
3. Nhập yêu cầu về văn phong nếu muốn và chọn có thêm hashtag hay không. Khi bấm **Tạo caption**, ứng dụng tải lần lượt từng video lên máy chủ của bạn rồi gửi hình ảnh và âm thanh cho Google Gemini. Chỉ dùng video bạn được phép chia sẻ. Phí API có thể phát sinh. Máy chủ yêu cầu xóa bản tạm trên Gemini sau mỗi lần xử lý. Nếu xóa thất bại, máy chủ ghi cảnh báo. Tệp trên máy chủ ứng dụng vẫn theo cơ chế dọn media hiện có.
4. Giữ trang mở. Bạn có thể xem clip, sửa caption (tối đa 2.200 ký tự) hoặc bấm **Viết lại**. Bản nháp chỉ giữ trong phiên soạn. Nút dừng chờ bước đang chạy kết thúc.
5. Chọn các trang đang hoạt động, giờ bắt đầu theo giờ Việt Nam và khoảng cách giữa các video. **Lên lịch** tạo một bài cho từng video có caption hợp lệ trên các trang đã chọn. Xem giờ thực tế ở **Hàng đợi**. Khoảng giãn giữa các trang của cùng một bài theo cấu hình sẵn có.

## Chạy tự động

Bật **Tự lên lịch** trước khi tạo caption và chọn **Tạo caption và lên lịch**. Mỗi video thành công được đưa vào hàng đợi ngay sau khi AI trả kết quả. Bài có thể được đăng theo lịch ngay cả khi các video còn lại vẫn đang xử lý. Nên chừa đủ thời gian tải lên và phân tích trước giờ bắt đầu.

Video lỗi giữ vị trí trong lịch và không làm lệch caption của các video khác. Có thể thử lại riêng từng video. Nếu mất phản hồi ở bước tạo bài, hãy kiểm tra Hàng đợi trước khi tạo lại để tránh đăng trùng. Dừng hoặc làm mới danh sách không hủy bài đã xếp lịch.
