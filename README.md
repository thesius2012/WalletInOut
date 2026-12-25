# Sổ chi tiêu

Link: https://thesius2012.github.io/WalletInOut/

App ghi chi tiêu hằng ngày cho điện thoại. Cài từ trình duyệt, chạy được khi mất mạng, không cần
đăng nhập. Dữ liệu chỉ nằm trên máy người dùng.

## Cài lên điện thoại

- **iPhone:** mở link bằng Safari, bấm Chia sẻ, chọn Thêm vào MH chính, rồi mở app từ màn hình chính.
  Cài trước rồi mới ghi, vì app ngoài màn hình chính không thấy dữ liệu đã ghi trong Safari.
- **Android:** mở link bằng Chrome, bấm Cài app.
- Link gửi qua Zalo phải mở lại bằng Safari hoặc Chrome.

## Cách dùng

- Số tiền tính bằng nghìn: `45` là 45.000đ, `45,5` là 45.500đ. Thẻ đổi màu theo mệnh giá tiền.
- Mỗi tháng sao lưu một lần (app sẽ nhắc) và cất file ở nơi khác máy.

## Cho người sửa code

```
npm install        # chỉ cần cho test giao diện
npm start          # http://localhost:5180
npm test           # quy tắc, lưu trữ, bản offline
npm run e2e        # dùng thử app trong Edge, ảnh nằm trong shots/
node tools/publish.mjs https://thesius2012@github.com/thesius2012/WalletInOut.git
```

`app/core.js` là quy tắc, `app/store.js` là lưu trữ, `app/app.js` là màn hình.
Thêm file vào `app/` thì thêm vào danh sách trong `app/sw.js` (test sẽ nhắc).
Thiết kế: [docs/2026-12-25-chi-tieu-design.md](docs/2026-12-25-chi-tieu-design.md).
