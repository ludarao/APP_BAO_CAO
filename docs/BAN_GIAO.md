# Bàn giao, sao lưu và giới hạn truy cập

Tài liệu cho người tiếp nhận vận hành hệ thống báo cáo nội bộ.

## 1. Các dịch vụ và tài khoản đang dùng

| Dịch vụ | Dùng để | Cần chuyển giao |
| --- | --- | --- |
| GitHub (repo `APP_BAO_CAO`) | Mã nguồn; mỗi lần merge vào `main` là deploy production | Quyền admin repo |
| Vercel (project `app-bao-cao`) | Chạy app, cron dọn dẹp hằng ngày, biến môi trường | Quyền owner project/team |
| Prisma Postgres | Database | Quyền vào console, chuỗi kết nối |
| Cloudflare Turnstile | Chống bot ở trang đăng nhập | Site key, secret key |

Mật khẩu và khóa bí mật chỉ nằm trong biến môi trường của Vercel và file `.env.*` trên máy người vận hành, không có trong repo. Khi bàn giao: đổi mật khẩu admin, tạo lại `CRON_SECRET`, `TURNSTILE_SECRET_KEY` và mật khẩu database, rồi cập nhật trên Vercel.

## 2. Sao lưu và khôi phục

Cần `pg_dump` cùng phiên bản lớn với database (macOS: `brew install libpq`).

```bash
bash scripts/backup-db.sh .env.cloud
```

File sao lưu nằm trong `backups/` (không đưa lên git). Nên sao lưu ít nhất sau mỗi kỳ chốt số liệu và cất bản sao ở nơi an toàn của đơn vị.

Khôi phục vào một database trống:

```bash
pg_restore --clean --if-exists --no-owner --dbname="<chuỗi kết nối đích>" backups/<tên file>.dump
```

## 3. Giới hạn truy cập toàn site

`src/proxy.ts` chặn mọi trang và API trước cả trang đăng nhập. Mặc định tắt; bật bằng biến môi trường trên Vercel (Settings → Environment Variables → Production), rồi deploy lại:

| Biến | Ý nghĩa |
| --- | --- |
| `ACCESS_ALLOWED_IPS` | IP hoặc dải IPv4 dạng CIDR được vào, cách nhau bằng dấu phẩy. Ví dụ `203.0.113.10, 198.51.100.0/24` |
| `ACCESS_BASIC_USER`, `ACCESS_BASIC_PASSWORD` | Mật khẩu chung (Basic Auth) cho người ở ngoài danh sách IP, ví dụ nhập bằng 4G |

- Chỉ đặt danh sách IP: IP lạ nhận lỗi 403.
- Đặt cả hai: IP trong danh sách vào thẳng; IP khác phải nhập mật khẩu chung rồi mới tới trang đăng nhập.
- Chỉ đặt mật khẩu chung: mọi người phải nhập mật khẩu chung trước.
- `/api/maintenance` (cron của Vercel) không bị chặn vì tự kiểm tra `CRON_SECRET`.

Toàn site có `noindex` và `robots.txt` chặn công cụ tìm kiếm.

## 4. Dữ liệu cá nhân đang lưu

- Họ tên người nhập trên mỗi báo cáo và lịch sử sửa đổi.
- Tên đăng nhập (sinh từ tên đơn vị) và mật khẩu đã băm.
- Nhật ký thao tác quản trị: tài khoản, thao tác, thời điểm; không ghi IP.
- IP đăng nhập lưu tạm để chặn dò mật khẩu, xóa ở lần dọn dẹp hằng ngày.

Không còn thu thập số điện thoại. Cột `reporterPhone` và bảng `Contact` đã được xóa trắng và sẽ bỏ hẳn ở bản sau.

## 5. Chuyển sang máy chủ khác

App là Next.js + Postgres, chạy được trên máy chủ bất kỳ có Node.js 20+ và Postgres 16+:

1. Sao lưu database (mục 2) và khôi phục vào Postgres mới.
2. Đặt biến môi trường như `.env.example`, `APP_URL` là địa chỉ mới.
3. `npm ci && npx prisma migrate deploy && npx prisma generate && npx next build && npm start`.
4. Thay cron của Vercel bằng cron của máy chủ, gọi `GET /api/maintenance` với header `Authorization: Bearer <CRON_SECRET>` mỗi ngày một lần.
5. Nếu không muốn dùng dịch vụ nước ngoài: bỏ Cloudflare Turnstile ở `src/lib/auth.ts`, dựa vào giới hạn IP và giới hạn số lần đăng nhập sai.
