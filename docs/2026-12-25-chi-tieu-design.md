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

## Chưa làm

Thu nhập, nhiều ví, khoản định kỳ, chụp hóa đơn, đồng bộ, dùng chung.
