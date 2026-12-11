-- Khoảng số liệu cấu hình được cho lịch tự động; mặc định giữ nguyên trọn tháng trước.
ALTER TABLE "ReportingSchedule" ADD COLUMN "dataStartDay" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN "dataEndDay" INTEGER NOT NULL DEFAULT 31,
ADD COLUMN "dataEndInOpenMonth" BOOLEAN NOT NULL DEFAULT false;
