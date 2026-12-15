import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { body, endpoint, ApiError } from "@/lib/http";
import { formDefSchema, validateForm, builtinForm, families, type Family } from "@/lib/form-def";
import { activeForm } from "@/lib/form-store";

/** Biểu đang dùng, lịch sử các bản và số kỳ chưa có báo cáo sẽ nhận biểu mới. */
const familySchema = z.enum(["COMMUNE", "DEPARTMENT"]).default("COMMUNE");
export const GET = endpoint(async (req) => {
  await requireUser(true);
  const family: Family = familySchema.parse(
    new URL(req.url).searchParams.get("family") || undefined,
  );
  const kind = families[family].kind;
  const [active, versions] = await Promise.all([
    activeForm(db(), family),
    db().formTemplate.findMany({
      where: { family },
      orderBy: { version: "desc" },
      take: 50,
      select: { version: true, note: true, createdAt: true },
    }),
  ]);
  const usage = await db().period.groupBy({
    where: { kind },
    by: ["formVersion"],
    _count: { _all: true },
  });
  const pending = await db().period.count({
    where: {
      kind,
      formVersion: { lt: active.version },
      assignments: { none: { report: { isNot: null } } },
    },
  });
  return NextResponse.json({
    active,
    family,
    builtinVersion: builtinForm(family).version,
    versions,
    usage: usage.map((u) => ({ version: u.formVersion, periods: u._count._all })),
    pending,
  });
});

const saveSchema = z.object({
  family: familySchema,
  definition: formDefSchema,
  note: z.string().trim().max(300).default(""),
});

/**
 * Lưu biểu thành phiên bản mới. Kỳ chưa có báo cáo nào chuyển sang biểu mới ngay;
 * kỳ đã có báo cáo giữ nguyên biểu cũ để số liệu không lệch.
 */
export const POST = endpoint(async (req) => {
  const actor = await requireUser(true);
  const input = saveSchema.parse(await body(req));
  const problems = validateForm(input.definition);
  if (problems.length) throw new ApiError(400, problems[0], { problems });
  const result = await db().$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(701029)`;
    // Chặn lần gửi báo cáo đang diễn ra (báo cáo giữ khóa chia sẻ 701030)
    // để không đổi biểu của kỳ vừa nhận báo cáo.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(701030)`;
    const current = await activeForm(tx, input.family);
    const version = current.version + 1;
    await tx.formTemplate.create({
      data: {
        family: input.family,
        version,
        definition: input.definition,
        note: input.note,
        createdBy: actor.id,
      },
    });
    const upgraded = await tx.period.updateMany({
      where: {
        kind: families[input.family].kind,
        formVersion: { lt: version },
        assignments: { none: { report: { isNot: null } } },
      },
      data: { formVersion: version, formSnapshot: input.definition },
    });
    await tx.audit.create({
      data: {
        actorId: actor.id,
        action: "SAVE_FORM",
        target: `${input.family}:${version}`,
        detail: {
          note: input.note,
          rows: input.definition.rows.length,
          upgradedPeriods: upgraded.count,
        },
      },
    });
    return { version, upgraded: upgraded.count };
  });
  return NextResponse.json(result);
});
