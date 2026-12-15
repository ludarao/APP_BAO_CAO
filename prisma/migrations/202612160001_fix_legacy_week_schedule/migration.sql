-- Dòng lịch WEEK còn từ thời app có nhiều loại kỳ mang ngày chốt 31 (không phải thứ trong tuần),
-- nên các kỳ tuần tự động tạo từ dòng này lệch ngày. Khi gặp dòng như vậy:
-- 1) xóa các kỳ tuần tự động chưa có báo cáo nào (kèm phần giao), 2) đưa dòng lịch về mặc định:
-- chốt và mở cổng thứ Sáu, hạn 17:00 cùng ngày, khóa sau 2 ngày. Kỳ đã có báo cáo được giữ nguyên.
DELETE FROM "Assignment" a
USING "Period" p
WHERE a."periodId" = p."id"
  AND p."autoKey" LIKE 'WEEK:%'
  AND NOT EXISTS (SELECT 1 FROM "Assignment" x JOIN "Report" r ON r."assignmentId" = x."id" WHERE x."periodId" = p."id")
  AND EXISTS (SELECT 1 FROM "ReportingSchedule" s WHERE s."kind" = 'WEEK' AND (s."dataEndDay" > 7 OR s."openingDay" > 7));

DELETE FROM "Period" p
WHERE p."autoKey" LIKE 'WEEK:%'
  AND NOT EXISTS (SELECT 1 FROM "Assignment" a WHERE a."periodId" = p."id")
  AND EXISTS (SELECT 1 FROM "ReportingSchedule" s WHERE s."kind" = 'WEEK' AND (s."dataEndDay" > 7 OR s."openingDay" > 7));

UPDATE "ReportingSchedule"
SET "dataEndDay" = 5, "openingDay" = 5, "dataStartDay" = 1, "dataEndInOpenMonth" = false,
    "opensTime" = '08:00', "dueTime" = '17:00', "closesTime" = '17:00',
    "dueAfterDays" = 0, "closeAfterDays" = 2, "updatedAt" = CURRENT_TIMESTAMP
WHERE "kind" = 'WEEK' AND ("dataEndDay" > 7 OR "openingDay" > 7);
