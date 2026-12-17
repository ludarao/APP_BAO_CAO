import { describe, expect, it } from "vitest";
import {
  slug,
  timing,
  reportSchema,
  draftImportSchema,
} from "../src/lib/forms";
import {
  canonicalValues,
  DEFAULT_FORM_VERSION,
  defaultForm as form,
  formDefSchema,
  formOfPeriod,
  initialValues,
  inputCells,
  inspectValues,
  legacyForm2,
  departmentForm,
  onlyCarHasValues,
  roleValue,
  validateForm,
  valueOf,
  vehicles,
  type FormDef,
} from "../src/lib/form-def";
const FORM_VERSION = DEFAULT_FORM_VERSION;
describe("Biểu tháng theo Google Sheet", () => {
  it("biểu mặc định và biểu 2 hợp lệ", () => {
    expect(formDefSchema.safeParse(form).success).toBe(true);
    expect(validateForm(form)).toEqual([]);
    expect(validateForm(legacyForm2)).toEqual([]);
  });
  it("ô nhập: 18 chỉ tiêu × 4 loại xe + 4 chỉ tiêu chung, khóa không trùng", () => {
    const cells = inputCells(form);
    expect(cells).toHaveLength(18 * 4 + 4);
    expect(new Set(cells.map((c) => c.key)).size).toBe(cells.length);
    expect(cells.filter((c) => c.vehicle === null).map((c) => c.key)).toEqual([
      "unit_pakn",
      "unit_pakn_tl",
      "unit_tuyentruyen",
      "unit_vnetraffic",
    ]);
    expect(vehicles).toHaveLength(4);
  });
  it("nhập số hóa theo loại xe và tính tỷ lệ trên tổng hồ sơ cùng kỳ", () => {
    const values = { ...initialValues(form), oto_dkm: 10, oto_sohoa: 4, moto_dkm: 30, moto_sohoa: 21 };
    expect(valueOf(form, values, "sohoa_rate", "oto")).toBe(0.4);
    expect(valueOf(form, values, "sohoa_rate", "all")).toBe(25 / 40);
    expect(valueOf(form, values, "sohoa_rate", "xmd")).toBeNull();
    expect(canonicalValues(form, values)).not.toHaveProperty("oto_sohoa_rate");
    expect(inspectValues(form, { ...values, oto_sohoa: 15 }).warnings.oto_sohoa).toBeTruthy();
  });
  it("tính tổng hồ sơ, tổng DVC 8 dòng và tỷ lệ", () => {
    const v = {
      oto_dkm: 10, oto_sangten: 5, oto_capdoi: 3, oto_thuhoi: 2,
      oto_tt_ld: 4, oto_tt_nk: 1, oto_dvc_127: 2, oto_dvc_128: 1,
      oto_dvc_129: 1, oto_dvc_131: 0, oto_dvc_133: 0, oto_dvc_135: 1,
      oto_vneid: 5, oto_lephi_tt: 100, oto_lephi_tp: 50,
      moto_dkm: 10, moto_sangten: 10,
    };
    expect(valueOf(form, v, "total", "oto")).toBe(20);
    expect(valueOf(form, v, "tt_dkm", "oto")).toBe(5);
    expect(roleValue(form, v, "dvcTotal", "oto")).toBe(10);
    expect(roleValue(form, v, "dvcRate", "oto")).toBe(0.5);
    expect(roleValue(form, v, "vneidRate", "oto")).toBe(0.5);
    expect(roleValue(form, v, "fee", "oto")).toBe(150);
    // Cột Cộng: tỷ lệ tính trên tổng, không cộng tỷ lệ.
    expect(roleValue(form, v, "total", "all")).toBe(40);
    expect(roleValue(form, v, "dvcRate", "all")).toBe(0.25);
    // Không chia cho 0.
    expect(roleValue(form, {}, "dvcRate", "moto")).toBeNull();
  });
  it("chặn nộp khi tổng ĐKM toàn trình lớn hơn Đăng ký xe mới, cho phép bằng", () => {
    const base = initialValues(form);
    const over = inspectValues(form, { ...base, moto_dkm: 3, moto_tt_ld: 2, moto_tt_nk: 2 });
    expect(over.ruleErrors.moto_tt_dkm).toContain("không được lớn hơn");
    expect(over.complete).toBe(false);
    const equal = inspectValues(form, { ...base, moto_dkm: 4, moto_tt_ld: 2, moto_tt_nk: 2 });
    expect(equal.ruleErrors).toEqual({});
    expect(equal.complete).toBe(true);
  });
  it("cảnh báo nhưng không chặn khi tỷ lệ vượt 100%", () => {
    const values = { ...initialValues(form), oto_dkm: 2, oto_dvc_128: 5, oto_vneid: 9 };
    const result = inspectValues(form, values);
    expect(result.complete).toBe(true);
    expect(result.warnings.oto_dvc_total).toBeTruthy();
    expect(result.warnings.oto_vneid).toBeTruthy();
    expect(inspectValues(form, { ...initialValues(form), unit_pakn: 1, unit_pakn_tl: 3 }).warnings.unit_pakn_tl).toBeTruthy();
  });
  it("không coi ô trống là số 0, không nhận ô ngoài biểu, giới hạn riêng cho tiền", () => {
    const values = initialValues(form);
    expect(inspectValues(form, values).complete).toBe(true);
    delete values["moto_dkm"];
    expect(inspectValues(form, values).complete).toBe(false);
    expect(canonicalValues(form, values)["moto_dkm"]).toBeNull();
    expect(inspectValues(form, { oto_total: 3 }).errors.oto_total).toBeTruthy();
    expect(inspectValues(form, { oto_dkm: -1 }).errors.oto_dkm).toBeTruthy();
    expect(inspectValues(form, { oto_dkm: 20_000_000 }).errors.oto_dkm).toBeTruthy();
    expect(inspectValues(form, { oto_lephi_tt: 5_000_000_000 }).errors.oto_lephi_tt).toBeUndefined();
  });
  it("kỳ cũ bản 2 vẫn đọc được bằng biểu dựng sẵn", () => {
    expect(formOfPeriod({ formVersion: 2, formSnapshot: [] })).toBe(legacyForm2);
    expect(formOfPeriod({ formVersion: 1, formSnapshot: [] })).toBeNull();
    expect(formOfPeriod({ formVersion: FORM_VERSION, formSnapshot: form })?.rows).toHaveLength(form.rows.length);
  });
});
describe("Kiểm tra nhóm xe khi nộp đủ", () => {
  it.each([form, departmentForm, legacyForm2])("chỉ nhận diện khi ô tô là nhóm duy nhất có số liệu", (definition) => {
    const empty = initialValues(definition);
    const cars = { ...empty, oto_dkm: 10 };
    expect(onlyCarHasValues(definition, cars)).toBe(true);
    expect(onlyCarHasValues(definition, { ...cars, unit_tuyentruyen: 3 })).toBe(true);
    expect(onlyCarHasValues(definition, { ...cars, moto_dkm: 1 })).toBe(false);
    expect(onlyCarHasValues(definition, { ...cars, xmd_dkm: 1 })).toBe(false);
    expect(onlyCarHasValues(definition, { ...cars, khac_dkm: 1 })).toBe(false);
    expect(onlyCarHasValues(definition, { ...empty, moto_dkm: 1 })).toBe(false);
    expect(onlyCarHasValues(definition, empty)).toBe(false);
  });
});
describe("Kiểm tra biểu do admin chỉnh", () => {
  const clone = (): FormDef => JSON.parse(JSON.stringify(form));
  it("báo tham chiếu không tồn tại, vòng lặp và cộng khác phạm vi", () => {
    const missing = clone();
    missing.rows.find((r) => r.id === "total")!.calc = { type: "sum", of: ["dkm", "khong_co"] };
    expect(validateForm(missing).join(" ")).toContain("không tồn tại");
    const loop = clone();
    loop.rows.find((r) => r.id === "tt_dkm")!.calc = { type: "sum", of: ["tt_ld", "dvc_total"] };
    loop.rows.find((r) => r.id === "dvc_total")!.calc = { type: "sum", of: ["tt_dkm", "dvc_127"] };
    expect(validateForm(loop).join(" ")).toContain("vòng lặp");
    const scope = clone();
    scope.rows.find((r) => r.id === "total")!.calc = { type: "sum", of: ["dkm", "pakn"] };
    expect(validateForm(scope).join(" ")).toContain("khác phạm vi");
    const dup = clone();
    dup.rows.push({ ...dup.rows[0] });
    expect(validateForm(dup).join(" ")).toContain("Trùng mã");
  });
});
describe("Thời hạn và định danh", () => {
  it("đúng ranh giới hạn nộp, không lấy lần gửi tạm để đánh giá đủ đúng giờ", () => {
    const due = "2026-10-28T10:00:00Z";
    expect(timing(due, due)).toBe("ON_TIME");
    expect(timing(due, "2026-10-28T10:00:01Z")).toBe("LATE");
    expect(timing(due, null, new Date("2026-10-28T10:00:01Z"))).toBe("OVERDUE");
  });
  it("chuẩn hóa tiếng Việt", () => {
    expect(slug("Phường An Bình")).toBe("phuong_an_binh");
    expect(slug("Đội 01")).toBe("doi_01");
  });
  it("schema giới hạn kiểu dữ liệu và thông tin người nhập", () => {
    expect(reportSchema.safeParse({}).success).toBe(false);
  });
  it("khôi phục được nháp chưa điền thông tin người nhập", () => {
    expect(
      draftImportSchema.safeParse({
        periodId: "test",
        formVersion: FORM_VERSION,
        version: 0,
        values: {},
        notes: { highlights: "", difficulties: "", progress: "" },
        reporterName: "",
      }).success,
    ).toBe(true);
  });
});
describe("Không thu thập số điện thoại", () => {
  it("bỏ qua số điện thoại do bản app cũ gửi lên", async () => {
    const { reportSchema } = await import("../src/lib/forms");
    const parsed = reportSchema.parse({
      periodId: "p",
      formVersion: FORM_VERSION,
      version: 0,
      idempotencyKey: "123e4567-e89b-42d3-a456-426614174000",
      intent: "DRAFT",
      values: {},
      notes: { highlights: "", difficulties: "" },
      reporterName: "Nguyễn A",
      reporterPhone: "0912345678",
    });
    expect("reporterPhone" in parsed).toBe(false);
  });
});
