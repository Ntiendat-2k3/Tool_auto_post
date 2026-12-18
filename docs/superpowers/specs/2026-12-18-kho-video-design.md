# Kho nội dung · Một video, một caption

**Điều chỉnh ngày 18/12/2026** · Bảng 20 dòng theo yêu cầu duyệt. [Kế hoạch](../plans/2026-12-18-kho-video.md)

## Điều người dùng nhìn thấy

Mở **Kho nội dung** là thấy ngay video mới nhất. Khi worker lấy video khỏi thư mục nhập, dòng video vẫn ở đây. Trong cột caption, dòng “Gemini đang đọc video…” tự đổi thành caption. Nhìn cùng dòng biết video đến từ đâu, sẽ lên trang nào, lúc nào và caption do AI viết hay lấy từ tên file.

Ví dụ thả `07_Bình_minh.mp4` vào `group_Du lịch`. Worker chuyển file vào vùng media do ứng dụng quản lý. Kho hiển thị nguồn “Du lịch” và trang được chọn. Nếu AI lỗi, cột caption hiển thị nguyên `07_Bình_minh` với nhãn “Tên file”. Thư mục nhập trống trở lại. Không tạo file văn bản.

## Giao diện

- Chỉ một mục menu và một màn hình tại `/kho-noi-dung`. Đường dẫn cũ chuyển đến đây. Bỏ cả thanh tab “Thư mục video / Quản lý kho / Định dạng link / Spintax & Token”.
- Một bảng 20 video mỗi trang, phân trang đánh số. Không hiển thị ảnh hoặc nạp video trong danh sách. Mỗi dòng có tên tệp, caption, nguồn caption, trạng thái, thư mục và đích nhận. Bấm vào dòng để mở phần chi tiết, xem video và đọc toàn bộ caption, lý do lỗi và lịch đăng.
- Tìm theo tên file hoặc caption. Lọc theo thư mục nguồn, trạng thái bài hoặc nguồn caption. Bộ lọc thu hẹp cùng một bảng. Xóa lọc đưa về toàn bộ. Giữ bộ lọc khi xem chi tiết và khi dữ liệu cập nhật.
- “Mở inbox” mở Explorer. “Thiết lập kho” mở bảng trượt ngay trên bảng, nhóm các thao tác theo mục đích. **Thư mục** có đường dẫn, đổi thư mục, tạo lại, số file chờ và nhật ký nhập. **Nội dung dùng chung** giữ CRUD, nhập, AI thủ công, gán kho trang/nhóm và cấu hình hàng loạt cho caption mẫu, link, comment, ảnh comment và bio. **Quy tắc** giữ định dạng link và Spintax. Dùng các mục mở rộng, không tạo màn hình/tab thứ hai. Giữ các chức năng cũ, gồm kho caption dùng cho ảnh và soạn bài.
- Trống lần đầu hiển thị đường dẫn và hướng dẫn thả file. Không có kết quả thì hiện “Xóa bộ lọc”. API lỗi giữ dữ liệu gần nhất kèm cảnh báo. Media đã dọn vẫn có caption, nhãn “Đã dọn video”, không có nút phát. Trạng thái lỗi có giải thích, không hiển thị thông tin xác thực.
- V1 thiên về quan sát, chưa thêm sửa caption sau khi lên lịch, chưa thay Soạn bài → Video AI hoặc Hàng đợi.

## Quy tắc nghiệp vụ

| Vị trí thả | Sau khi nhập hợp lệ | Trạng thái người dùng thấy |
|---|---|---|
| Gốc `inbox` | Giữ trong kho ứng dụng, chưa chọn trang, không tạo bài | Chỉ lưu kho |
| Thư mục trang đang hoạt động | Giữ trang đích và quy tắc giờ hiện có | Nháp nếu thiếu quy tắc, ngược lại theo Hàng đợi |
| Thư mục nhóm | Phân về một trang đang hoạt động theo logic hiện có, giữ cả nguồn nhóm và đích | Như thư mục trang |
| Trùng, sai định dạng, thiếu điều kiện comment STT, không có trang hợp lệ | Giữ chính sách hiện có, xem lý do trong nhật ký. Không gọi AI cho file bị loại trước khi nhập | Bỏ qua / Trùng / Lỗi |

1. Worker nhận file đã ghi ổn định (5 giây), quét bù mỗi 5 phút. Giữ MP4/MOV, tối đa 1 GB theo quy tắc media hiện tại, gồm Reel. Kiểm tra file gốc, chống trùng SHA-256, không theo symlink hoặc quét thư mục hệ thống. Ảnh và file lạ giữ hành vi cũ.
2. **Di chuyển file trước khi gọi AI** vào `MEDIA_DIR` theo đường dẫn duy nhất. Khác ổ đĩa thì chép tới file tạm, kiểm tra đủ dữ liệu rồi mới bỏ bản nguồn. Ghi nhận media và trạng thái đang xử lý để web hiển thị trước khi Gemini trả lời. Worker hoạt động khi đóng web.
3. Gửi nội dung video qua dịch vụ Gemini hiện có (hình, chữ, âm thanh), viết lại một caption tiếng Việt sát video, tối đa 2.200 ký tự. Không lấy ngẫu nhiên hoặc khớp STT từ kho caption cho video. Không tự thêm hashtag. Báo trong thiết lập rằng video được gửi tới Google khi có khóa, có thể phát sinh phí. Giữ cơ chế yêu cầu xóa bản tạm từ xa.
4. Thiếu khóa, lỗi, timeout, phản hồi trống hoặc quá dài → giữ tên file gốc chỉ bỏ đuôi cuối cùng. Giữ STT, dấu, khoảng trắng và gạch dưới. Lưu nguồn và lý do an toàn, cho phép tiếp tục lịch cũ. Không tự gọi lại AI sau khi đã có caption.
5. Lưu caption gốc theo video trong DB. Với trang/nhóm, dùng caption này để giải comment và ghép link một lần như cấu hình, tính lịch sau AI. Tạo đúng một bài theo luồng hiện có. Giữ riêng caption gốc và nội dung đăng cuối cùng. Trạng thái bài đọc từ target để khớp Hàng đợi, giờ Việt Nam. Không thêm bước chờ duyệt từng bài.
6. Mở lại web, khởi động lại worker, quét lại thư mục rỗng đều không làm mất dòng hoặc tạo lại bài. Không dùng `.txt` để lưu caption mới hay xác định đã nhập.

### Hai trường hợp đặc biệt

- **Chuyển từ kho sang đăng**. Cho phép thả lại đúng nội dung đã ở trạng thái “Chỉ lưu kho” vào thư mục trang/nhóm. Khi bản trong media còn nguyên, tận dụng video và caption đã lưu, cập nhật nguồn trên cùng dòng, lưu dấu nguồn gốc ban đầu. Chỉ sau khi liên kết bài thành công mới đưa bản thả lại vào `_trung`. Nếu đã có bài hoặc đang xử lý, vẫn chặn trùng. Nếu thiếu file media thì dừng, giữ bản vừa thả để kiểm tra.
- **Đích thay đổi trong lúc xử lý**. Kiểm tra lại trang còn hoạt động và còn thuộc đúng nhóm ngay trước khi tạo bài, kể cả khi tiếp tục sau gián đoạn. Nếu sai, giữ video và caption, hiện “Cần kiểm tra”, không tự đổi sang trang khác. Đây là lỗi nhập, KHÔNG tạo target.

## Dữ liệu và khôi phục

- Dùng một bản ghi `video_imports` bền vững cho mỗi lần nhận hợp lệ, kể cả video gốc chưa có bài. Lưu ID, tên và thư mục nguồn tương đối ban đầu và hiện hành, SHA-256, đường dẫn media dự kiến khi di chuyển, mediaId duy nhất, ID nhóm và trang đích nếu có, caption gốc, nguồn, mã lý do, giai đoạn và mốc thời gian. Dùng ID thay cho tên file. Lịch sử lấy từ DB, không phụ thuộc 50 dòng nhật ký hoặc nội dung còn trên đĩa.
- Ghi nhận quyền xử lý theo SHA trước khi chuyển. Một worker giữ quyền, có hạn và gia hạn. Khi tiếp quản, kiểm tra file nguồn, đích và hash. Nếu đích đủ thì hoàn tất gắn media, nếu còn nguồn hợp lệ thì tiếp tục chuyển. Nếu không xác định được, dừng ở lỗi có thể kiểm tra. Không xóa file mới trùng tên. Dùng lại kết quả đã lưu. Gián đoạn ngay trong lần gọi Gemini có thể phải gọi lại nếu chưa lưu được kết quả.
- Giai đoạn `moving → analyzing → ready → linked`, hoặc `ready → stored` ở gốc. `failed` cho lỗi nhập cần kiểm tra, có thể giữ caption đã có. Chống tạo bài đôi qua transaction gắn `media.postId` của `createWithTargets`. Nếu đã có postId thì khôi phục liên kết, không tạo lại. Không nhân đôi lần tiêu thụ kho khi khôi phục sau commit. Lỗi AI có fallback là nhập thành công.
- Bảo vệ video trong kho chưa gắn bài khỏi dọn file mồ côi sau 24 giờ, gồm cả lúc đang xử lý và lỗi còn media. Video có bài giữ chính sách dọn hiện tại. Khi file mất, hiển thị rõ và giữ dữ liệu còn lại. Chỉ lưu kho tới khi người dùng chủ động quản lý dung lượng, không tự động đăng hoặc xóa video gốc chưa gắn bài.
- API danh sách phân trang 20 dòng, mới nhất trước, có nguồn và số liệu lọc riêng. Web cập nhật khoảng 3 giây khi có tác vụ, 15 giây khi rảnh, làm mới khi quay lại. Chỉ dùng media ID cho preview. Không trả đường dẫn vật lý media hay khóa. Chỉ nạp video khi mở chi tiết. Preview lỗi không che caption.
- **Chuyển tiếp an toàn**. Hiển thị bài inbox cũ có media và bài qua liên kết sẵn có, nhãn “Đã nhập trước đây” nếu không biết nguồn caption. Không suy đoán AI hay thư mục nhóm. Khi quét thư mục, kiểm kê các cặp video + `.txt` còn sót từ bản thử. Không tự xóa, ghi đè, gửi lại AI hay tạo bài từ những cặp này. Báo riêng số cặp cần xem và đường dẫn trong nhật ký. Không thay đổi file cũ trong đợt này.

## Điều kiện duyệt

- [ ] Một màn hình, không có tab con tách hai luồng. Vẫn truy cập được mọi chức năng kho cũ qua thiết lập.
- [ ] Thư mục đầu vào hết video mới hợp lệ, không sinh `.txt`. Dòng video xuất hiện khi AI đang chạy và cập nhật tại chỗ.
- [ ] Caption, nguồn, trang đích và trạng thái bài không lẫn nhau giữa các video, kể cả trùng tên khác nội dung.
- [ ] Khi AI lỗi vẫn có caption đúng tên gốc. Với video ở thư mục gốc, chỉ lưu kho. Khi có trang đích, giữ luồng nháp/lịch tự động.
- [ ] Khởi động lại, quét lại, dọn media hoặc gặp cặp file cũ không gây đăng trùng, xóa nhầm hay mất caption đã lưu.
