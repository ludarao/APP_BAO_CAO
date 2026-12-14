import { db } from "./db";
import {
  DEFAULT_FORM_VERSION,
  defaultForm,
  formDefSchema,
  type FormDef,
} from "./form-def";

type Client = Pick<ReturnType<typeof db>, "formTemplate">;

/** Biểu đang dùng cho kỳ mới: bản admin lưu gần nhất, chưa có thì dùng bản 3 dựng sẵn. */
export async function activeForm(client: Client = db()): Promise<{
  version: number;
  def: FormDef;
}> {
  const latest = await client.formTemplate.findFirst({
    orderBy: { version: "desc" },
  });
  if (latest) {
    const parsed = formDefSchema.safeParse(latest.definition);
    if (parsed.success) return { version: latest.version, def: parsed.data };
  }
  return { version: DEFAULT_FORM_VERSION, def: defaultForm };
}
