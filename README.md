# Chiến dịch 15 ngày đêm · Gia Lai

Ứng dụng ghi nhận kết quả thu nhận VNeID theo từng địa bàn. Báo cáo, chỉ tiêu nhập mới và số liệu đối chiếu bổ sung được lưu trong Google Sheet.

- [Gửi báo cáo](https://app-bao-cao-ten.vercel.app/) mở cho các tổ công tác và không yêu cầu tài khoản. Người gửi chọn ngày, địa bàn, nhập một tổng số thu nhận và bổ sung thông tin người nhập, quân số theo nhóm.
- [Dashboard tổng hợp](https://app-bao-cao-ten.vercel.app/chien-dich/tong-hop) dùng tài khoản quản trị. Chọn ngày để xem số thu nhận, quân số, chênh lệch với ngày trước và mức hoàn thành chỉ tiêu. Có thể nhập số ngày trước khi thiếu báo cáo và đặt chỉ tiêu theo từng địa bàn trong mục **Nhập chỉ tiêu ngày**.
- Dashboard dùng báo cáo mới nhất của mỗi địa bàn trong ngày. Mốc 30/11 lấy từ tài liệu tổng hợp 01/12. Với ngày có dữ liệu Word, kết quả Word được dùng khi thiếu báo cáo trong Google Sheet.

## Chạy local

Dùng Node.js 24 và npm. Chạy `npm install`, rồi chạy `npm run db:local` ở một terminal và giữ tiến trình PostgreSQL chạy. Ở terminal khác:

```sh
npm run db:migrate
npm run db:seed
npm run dev
```

`db:local` tạo `.env` nếu chưa có. Tài khoản quản trị được seed từ `ADMIN_USERNAME` và `ADMIN_PASSWORD`. Seed giữ mật khẩu của tài khoản hiện có. Đăng nhập lần đầu bằng tài khoản mới yêu cầu đổi mật khẩu. Biểu mẫu và dashboard cần biến Google Sheets bên dưới để lưu và đọc số liệu.

## Triển khai

- Đặt `CAMPAIGN_SHEETS_WEB_APP_URL` bằng URL `/exec` của dự án Apps Script. Mã nằm trong `scripts/campaign-sheets.gs`, dùng ID bảng đích và dịch vụ Google Sheets v4. Triển khai chạy dưới tên chủ sở hữu với quyền gọi web app **Bất kỳ ai**. Google Sheet giữ ở chế độ riêng tư.
- Đặt `CAMPAIGN_DASHBOARD_TOKEN` bằng 32 byte ngẫu nhiên mã hóa hexa. Thay `REPLACE_WITH_DASHBOARD_TOKEN_SHA256` trong bản Apps Script triển khai bằng SHA-256 của chuỗi đó. Các tab là **Báo cáo**, **Từng điểm** và **Đối chiếu**.
- Cấu hình `CAMPAIGN_REFERENCE_REPORTS` ở máy chủ cho số liệu tra cứu từ tài liệu Word, theo khóa ngày ISO và tên tổ công tác.
- PostgreSQL lưu tài khoản, phiên và giới hạn đăng nhập. Dùng `DATABASE_URL` cho runtime và `DIRECT_URL` cho migration. Biến `APP_URL` là origin của ứng dụng, không có đường dẫn. Cấu hình `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` và `CRON_SECRET` theo `.env.example`. Cron dọn phiên và dữ liệu giới hạn đăng nhập hết hạn.
- Vercel dùng `npm run build`, Node.js 24 và vùng Singapore. Chạy migration riêng khi khởi tạo cơ sở dữ liệu.

```sh
npm test
npm run build
```
