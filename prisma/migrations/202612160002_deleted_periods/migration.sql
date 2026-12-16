-- Ghi lại kỳ báo cáo đã xóa để lịch tự động không tạo lại.
CREATE TABLE "DeletedPeriod" (
    "key" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "startDay" TEXT NOT NULL,
    "endDay" TEXT NOT NULL,
    "autoKey" TEXT,
    "title" TEXT NOT NULL,
    "deletedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedBy" TEXT NOT NULL,

    CONSTRAINT "DeletedPeriod_pkey" PRIMARY KEY ("key")
);

CREATE INDEX "DeletedPeriod_kind_idx" ON "DeletedPeriod"("kind");
