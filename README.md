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

- Bấm **+** rồi gõ đủ số tiền: `45` rồi `000` là 45.000 đ. Dưới 1.000 đ thì app hỏi lại, vì thường là quên số 0.
- **Chia quỹ**: nhập thu nhập rồi chia cho từng quỹ, phần còn lại để dành. Cách chia giữ nguyên cho các kỳ sau đến khi đổi.
- **Tổng quan** cho biết còn tiêu được bao nhiêu mỗi ngày. Quỹ bị vượt thì bù từ quỹ khác, chỉ tính trong kỳ này.
- **Hạn mức**: đổi hạn mức, mức nhắc 70/80/90%, và chọn chỉ nhắc hay hỏi lại khi vượt.
- **Lịch**: tiền chi từng ngày, ngày bắt đầu kỳ, mốc nhắc. App chỉ nhắc khi đang mở.
- **Quét QR**: mã có sẵn số tiền thì app ghi khoản chi rồi mở thẳng màn hình chuyển khoản, quỹ chọn sau. Lần
  sau trả cùng người đó thì app tự lấy quỹ cũ. MB, BIDV, VietinBank, ACB, OCB được điền sẵn; app khác thì số tài khoản được chép sẵn.
  Trong Cài đặt có thể đánh dấu các ngân hàng mình xài để ô chọn app chỉ hiện những app đó.
- App tự lên bản mới khi có mạng, đợi lúc không có gì đang gõ dở mới đổi.
- Mỗi tháng sao lưu một lần (app sẽ nhắc) và cất file ở nơi khác máy.

## Cho người sửa code

```
npm install        # chỉ cần cho test giao diện
npm start          # http://localhost:5180
npm test           # quy tắc, lưu trữ, bản offline
npm run e2e:security  # tấn công thử một bản chạy trên máy này, HOLE là có lỗ hổng
npm run e2e:inbox  # hộp thư chạy trên máy này, cùng với app
npm run e2e:quy    # quỹ đi chợ: 3 điện thoại dùng chung một quỹ
npm run e2e:pay    # quét mã bằng camera giả, trang ngân hàng giả
npm run e2e        # dùng thử app trong Edge, ảnh nằm trong shots/
node tools/publish.mjs https://thesius2012@github.com/thesius2012/WalletInOut.git
```

`app/pay.js` đọc mã VietQR, `app/banks.js` là danh sách ngân hàng (làm mới bằng `node tools/update-banks.mjs`).
`app/update.js` là phần tự lên bản mới, dùng chung cho cả hai app.
`app/fund-link.js` là nút mở Quỹ đi chợ (chỉ hiện khi đã dán link mời trong Cài đặt).
`app/core.js` là quy tắc và sao lưu, `app/budget.js` là quỹ, hạn mức, kỳ, `app/store.js` là lưu trữ.
`app/views.js` dựng các màn hình, `app/app.js` nối chúng với dữ liệu và thao tác.
Thêm file vào `app/` thì thêm vào danh sách trong `app/sw.js` (test sẽ nhắc).
Thiết kế: [docs/2026-12-25-chi-tieu-design.md](docs/2026-12-25-chi-tieu-design.md).

## Quỹ đi chợ (`quy/`)

Link: https://quy-di-cho.chi-tieu-hop-thu.workers.dev

App riêng cho một nhóm dùng chung quỹ: ai góp, ai đi chợ, quỹ còn bao nhiêu. Không cần tài khoản, ai có link mời thì vào được.
Trang và dữ liệu nằm trên một dịch vụ Cloudflare riêng, không chung dữ liệu với Sổ chi tiêu.

- `quy/app/fund.js` là quy tắc và đồng bộ, `quy/app/app.js` là màn hình, `quy/src/worker.js` là dịch vụ. Giao diện (`style.css`, thành `look.css`), `core.js`, `budget.js`, `update.js` và font lấy từ `app/` lúc build, nên sửa một chỗ là cả hai app cùng đổi. `quy/app/style.css` chỉ có phần riêng của quỹ.
- Mất mạng thì khoản mới nằm chờ trên máy rồi tự gửi. Hai người sửa cùng một khoản thì giữ bản tới trước và báo cho người kia.
- Link mời chứa khóa của quỹ. Dịch vụ chỉ giữ mã băm của khóa, nên mất link là không mở lại được trên máy khác.
- Đưa bản mới lên: `npm run deploy:quy`.
