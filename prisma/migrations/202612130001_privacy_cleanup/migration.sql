-- Giảm dữ liệu không cần thiết (bước 1 rà soát rủi ro).
-- Chạy được khi code cũ vẫn đang phục vụ: không xóa cột/bảng mà code cũ còn đọc.

-- 1. Bảng số liệu theo ngày của ứng dụng chiến dịch cũ (có quân số từng đơn vị theo ngày).
--    Code hiện tại không đọc bảng này.
DROP TABLE IF EXISTS "CampaignReport";

-- 2. Không lưu số điện thoại người nhập nữa: xóa trắng giá trị cũ.
--    Cột "reporterPhone" giữ lại tạm để code cũ không lỗi trong lúc deploy; bỏ hẳn ở bản sau.
UPDATE "Report" SET "reporterPhone" = '' WHERE "reporterPhone" <> '';
UPDATE "Revision" SET "reporterPhone" = '' WHERE "reporterPhone" <> '';

-- 3. Danh bạ người nhập (họ tên + số điện thoại): xóa toàn bộ.
DELETE FROM "Contact";
