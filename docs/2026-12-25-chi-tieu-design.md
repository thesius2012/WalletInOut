# Sổ chi tiêu: thiết kế

Người dùng: một người, chỉ dùng trên điện thoại, muốn ghi thật nhanh.
Việc chính: vừa tiêu tiền xong thì ghi lại trong vài giây.

## Quyết định

- Web app tĩnh (PWA), không server, không đăng nhập, chạy được khi mất mạng. Miễn phí.
- Dữ liệu nằm trong `localStorage` của máy (khóa `chitieu:v1`). Không gửi đi đâu.
- JavaScript thuần dạng ES module, không có bước đóng gói. `playwright-core` chỉ dùng để kiểm thử.
- Đặt ở repo GitHub Pages riêng. Không đặt chung nhánh `gh-pages` của repo `emde`, vì
  lệnh xuất bản app luyện nói thay toàn bộ nhánh đó.

## Màn hình

1. **Ghi**: bàn phím số trong app, đơn vị nghìn (`45` là 45.000đ, `45,5` là 45.500đ). Chọn danh
   mục, ghi chú (không bắt buộc), ngày (mặc định hôm nay), Lưu. Cũng dùng để sửa một khoản.
2. **Tháng này**: tổng, so với cùng kỳ tháng trước, ngân sách còn lại, theo ngày, theo danh mục.
   Xem lại được tháng cũ (so với cả tháng trước đó).
3. **Lịch sử**: nhóm theo ngày, tìm không cần dấu, lọc danh mục. Xóa có hoàn tác.
4. **Cài đặt**: ngân sách tháng, danh mục (thêm, sửa, ẩn), sao lưu, khôi phục, xuất CSV.

## Quy tắc

- Tiền là số nguyên đồng. Ngày là chuỗi `YYYY-MM-DD` theo giờ của máy, không qua UTC.
- Ẩn danh mục không làm mất khoản chi cũ.
- Khôi phục là gộp: khoản đang có được giữ nguyên, khoản thiếu được thêm vào.
- Chỉ báo "đã lưu" sau khi ghi xuống máy thành công. Lỗi thì giữ nguyên nội dung đang nhập.
- Dữ liệu hỏng không bị ghi đè: bản gốc được chép sang khóa khác.
- Nhắc sao lưu khi có từ 10 khoản và lần sao lưu gần nhất đã quá 30 ngày (hoặc chưa có).
- Trên iPhone, app ở màn hình chính có vùng lưu riêng với Safari, nên app nhắc cài trước khi ghi.

## Giao diện

Màu theo tờ tiền polymer: thẻ số tiền đổi màu theo mệnh giá lớn nhất không vượt quá số đang nhập
(10 vàng nâu, 20 xanh dương, 50 hồng, 100 xanh lá, 200 đỏ cam, 500 xanh ngọc). Gõ nhầm một số 0
là thấy khác màu ngay. Danh mục đang chọn hiện trong "cửa sổ trong" của tờ tiền.

## Quét QR rồi trả

Ghi trước, trả sau: quét VietQR, khoản chi được ghi, app ngân hàng mở ra với thông tin điền sẵn. Mã đủ số
tiền và ngân hàng tự điền được thì không phải bấm gì ở giữa. Danh mục hỏi ở lần quay lại, hoặc lấy theo lần
trả trước cho cùng tài khoản; chưa trả lời thì tính vào Khác. Không đọc
được giao dịch hay thông báo của app khác trên iPhone, nên đây là lúc duy nhất app biết khoản chi.

- Mã sai mã kiểm (CRC) bị từ chối, để không chuyển nhầm người.
- App hỏi lại "Đã trả chưa?" ở lần mở sau, vì ngân hàng không báo kết quả về.
- Dùng link miễn phí `dl.vietqr.io` của Casso. Họ ghi nhận tài khoản nhận, số tiền, nội dung và địa chỉ IP.
  Chỉ gửi nội dung có sẵn trong mã, không gửi danh mục hay ghi chú. Điều khoản cấm script truy cập
  trang này, nên test luôn dùng trang giả. Điều khoản: https://dl.vietqr.io/term
- Đọc mã bằng jsQR (Apache 2.0) ngay trên máy.

## Tự ghi từ MoMo

MoMo không có link công khai để mở sẵn màn hình chuyển tiền, nên làm ngược lại: trả xong, gõ lưng iPhone, Phím tắt
chụp màn hình, đọc chữ rồi gửi vào hộp thư (`inbox/`, Cloudflare Worker + D1). App mở lên thì lấy về.

- Hộp thư chỉ giữ số tiền, nơi nhận, giờ. Phần chữ còn lại bỏ ngay, không ghi log.
- App giữ khóa ngẫu nhiên. Tên hộp là mã băm của khóa, nên link trong Phím tắt chỉ gửi vào được, không đọc ra được.
- App ghi vào sổ xong mới báo hộp thư xóa. Số thứ tự đã nhận được nhớ lại, nên không ghi hai lần.
- Khóa không nằm trong file sao lưu. Đổi máy thì bật lại và lấy link mới.
- Cách đọc màn hình (`inbox/src/receipt.js`) mới dựa trên mẫu tự đặt, cần chỉnh theo màn hình MoMo thật.
- Địa chỉ hộp thư nằm ở `INBOX` trong `app/inbox.js`. Để trống thì tính năng này ẩn.
- Đưa bản mới của hộp thư lên: `cd inbox && npm install && npm run deploy`.

## Chưa làm

Thu nhập, nhiều ví, khoản định kỳ, chụp hóa đơn, đồng bộ, dùng chung.

## Giao diện chia quỹ (25/12/2026)

Thay cho giao diện đầu tiên. Chỗ nào ở trên nói khác thì phần này đúng.

- Danh mục cũng là quỹ. Khoản chi cũ giữ nguyên; ngân sách tháng cũ được coi là thu nhập khi chưa chia quỹ.
- `plans['YYYY-MM'] = {income, save, limits}` có hiệu lực tới khi có bản mới hơn. Kỳ mang tên tháng mà nó bắt đầu.
- `moves['YYYY-MM']` là tiền bù giữa các quỹ, chỉ trong kỳ đó. `marks` là mốc nhắc theo ngày. `startDay` là ngày bắt đầu kỳ; tháng ngắn hơn thì lấy ngày cuối tháng.
- Số tiền gõ đủ, có phím `000`. Dưới 1.000 đ không nhận.
- Khi vượt hạn mức: chỉ nhắc, hoặc hỏi lại trước khi ghi. Không bao giờ chặn hẳn.
- Mốc nhắc chỉ hiện trong app, trước 3 ngày. App không gửi thông báo.
- Có thêm so với bản mẫu: Quét QR, tự ghi từ MoMo, tìm ghi chú, nút Cài đặt, bản tối.
