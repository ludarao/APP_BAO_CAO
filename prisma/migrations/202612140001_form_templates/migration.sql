-- Phiên bản biểu báo cáo do admin chỉnh. Bảng mới, không ảnh hưởng code cũ.
CREATE TABLE "FormTemplate" (
    "version" INTEGER NOT NULL,
    "definition" JSONB NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "FormTemplate_pkey" PRIMARY KEY ("version")
);
