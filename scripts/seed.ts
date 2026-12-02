import "dotenv/config";
import { hash } from "bcryptjs";
import { db } from "../src/lib/db";
async function main() {
  const username = process.env.ADMIN_USERNAME || "admin",
    password = process.env.ADMIN_PASSWORD;
  if (!password || password.length < 12 || Buffer.byteLength(password) > 72)
    throw new Error(
      "Đặt ADMIN_PASSWORD từ 12 ký tự và không quá 72 byte trước khi seed.",
    );
  const admin = await db().user.upsert({
    where: { username },
    create: {
      username,
      passwordHash: await hash(password, 12),
      role: "ADMIN",
      mustChangePassword: true,
    },
    update: {},
  });
  console.log(
    `Đã đảm bảo tài khoản quản trị ${admin.username}. Seed không đổi mật khẩu tài khoản có sẵn.`,
  );
}
main()
  .catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  })
  .finally(() => db().$disconnect());
