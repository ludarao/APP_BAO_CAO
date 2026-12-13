import { describe, expect, it } from "vitest";
import {
  applicableFields,
  canonicalValues,
  derived,
  inspectValues,
  initialValues,
  fields,
  vehicles,
  slug,
  timing,
  reportSchema,
  draftImportSchema,
  FORM_VERSION,
} from "../src/lib/forms";
describe("Biểu đăng ký xe theo file Excel mẫu", () => {
  it("4 loại xe × 11 ô nhập, khóa không trùng", () => {
    expect(vehicles.map((v) => v.name)).toEqual([
      "Ô tô",
      "Mô tô",
      "Xe máy điện",
      "Xe khác",
    ]);
    expect(fields).toHaveLength(44);
    expect(new Set(fields.map((f) => f.key)).size).toBe(44);
    expect(applicableFields()).toHaveLength(44);
    expect(fields.filter((f) => f.money).map((f) => f.metric)).toEqual(
      Array(4).fill(["lephi", "xp_tien"]).flat(),
    );
  });
  it("tính Tổng hồ sơ và tỷ lệ như công thức Excel", () => {
    const v = {
      oto_dkm: 10,
      oto_sangten: 5,
      oto_capdoi: 3,
      oto_thuhoi: 2,
      oto_dvc: 15,
      oto_vneid: 6,
    };
    expect(derived(v, "oto")).toEqual({
      total: 20,
      dvcRate: 0.75,
      vneidRate: 0.4,
    });
    expect(derived({}, "moto")).toEqual({
      total: null,
      dvcRate: null,
      vneidRate: null,
    });
    // Không chia cho 0 như lỗi #DIV/0! trong file mẫu.
    expect(derived({ moto_dvc: 0, moto_vneid: 0 }, "moto").vneidRate).toBeNull();
  });
  it("không coi ô trống là số 0", () => {
    const values = initialValues();
    expect(inspectValues(values).complete).toBe(true);
    delete values["moto_dkm"];
    expect(inspectValues(values).complete).toBe(false);
    expect(canonicalValues(values)["moto_dkm"]).toBeNull();
  });
  it("cảnh báo nhưng không chặn khi tỷ lệ vượt 100%", () => {
    const values = { ...initialValues(), oto_dkm: 2, oto_dvc: 5, oto_vneid: 9 };
    const result = inspectValues(values);
    expect(result.complete).toBe(true);
    expect(result.warnings.oto_dvc).toBeTruthy();
    expect(result.warnings.oto_vneid).toBeTruthy();
    const fine = inspectValues({ ...initialValues(), xmd_xp_th: 2 });
    expect(fine.warnings.xmd_xp_tien).toBeTruthy();
  });
  it("không nhận ô ngoài biểu, số âm/lẻ và giới hạn riêng cho tiền", () => {
    expect(inspectValues({ "01": 3 }).errors["01"]).toBeTruthy();
    expect(inspectValues({ oto_dkm: -1 }).errors.oto_dkm).toBeTruthy();
    expect(inspectValues({ oto_dkm: 1.5 }).errors.oto_dkm).toBeTruthy();
    expect(inspectValues({ oto_dkm: 20_000_000 }).errors.oto_dkm).toBeTruthy();
    expect(
      inspectValues({ oto_lephi: 5_000_000_000 }).errors.oto_lephi,
    ).toBeUndefined();
  });
  it("giữ số đã lưu, ô mới mặc định 0", () => {
    const v = initialValues({ khac_sohoa: 7 });
    expect(Object.keys(v)).toHaveLength(44);
    expect(v.khac_sohoa).toBe(7);
    expect(v.oto_dkm).toBe(0);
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
