import { db } from "./db";
import { builtinForm, families, formDefSchema, type Family, type FormDef } from "./form-def";

type Client = Pick<ReturnType<typeof db>, "formTemplate">;

export function periodsEligibleForFormUpgrade(family: Family, version: number) {
  return {
    kind: families[family].kind,
    formVersion: { lt: version },
    assignments: family === "DEPARTMENT"
      ? { none: {} }
      : { none: { report: { isNot: null } } },
  };
}

/** Biểu đang dùng cho kỳ mới của một nhóm: bản admin lưu gần nhất, chưa có thì dùng bản dựng sẵn. */
export async function activeForm(
  client: Client = db(),
  family: Family = "COMMUNE",
): Promise<{ version: number; def: FormDef }> {
  const latest = await client.formTemplate.findFirst({
    where: { family },
    orderBy: { version: "desc" },
  });
  if (latest) {
    const parsed = formDefSchema.safeParse(latest.definition);
    if (parsed.success) return { version: latest.version, def: parsed.data };
  }
  return builtinForm(family);
}
