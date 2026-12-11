// Chạy migration khi Vercel build bản Production, trước `next build`.
// Preview dùng chung database với Production nên KHÔNG migrate ở Preview:
// schema chỉ đổi khi mã mới thực sự được merge vào main.
import { spawnSync } from "node:child_process";

if (process.env.VERCEL_ENV !== "production") {
  console.log(
    `[migrate] Bỏ qua migration (VERCEL_ENV=${process.env.VERCEL_ENV || "local"}).`,
  );
  process.exit(0);
}
if (!process.env.DIRECT_URL && !process.env.DATABASE_URL) {
  console.error(
    "[migrate] Thiếu DIRECT_URL/DATABASE_URL khi build Production; dừng deploy để không phục vụ mã lệch schema.",
  );
  process.exit(1);
}
console.log("[migrate] Production: prisma migrate deploy…");
const result = spawnSync("npx", ["prisma", "migrate", "deploy"], {
  stdio: "inherit",
  env: process.env,
});
if (result.status !== 0) {
  console.error("[migrate] Migration thất bại; dừng deploy.");
  process.exit(result.status ?? 1);
}
