-- Cấp phòng báo cáo tuần: đánh dấu cấp đơn vị và tách biểu theo nhóm. Chỉ thêm cột, không đổi dữ liệu cũ.
ALTER TABLE "Unit" ADD COLUMN "tier" TEXT NOT NULL DEFAULT 'COMMUNE';

ALTER TABLE "FormTemplate" ADD COLUMN "family" TEXT NOT NULL DEFAULT 'COMMUNE';
ALTER TABLE "FormTemplate" DROP CONSTRAINT "FormTemplate_pkey";
ALTER TABLE "FormTemplate" ADD CONSTRAINT "FormTemplate_pkey" PRIMARY KEY ("family", "version");
