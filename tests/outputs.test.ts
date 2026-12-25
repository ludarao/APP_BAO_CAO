import { describe, expect, it } from "vitest";
import {
  defaultForm,
  departmentForm,
  canonicalValues,
  formOfPeriod,
  legacyForm2,
  validateForm,
  inputCells,
  type Values,
} from "../src/lib/form-def";
import { Totals, buildOutputs } from "../src/lib/outputs";

const fill = (def: typeof defaultForm, v: Record<string, number>): Values =>
  Object.fromEntries(inputCells(def).map((c) => [c.key, v[c.key] ?? 0]));

describe("Biểu tuần cấp phòng", () => {
  it("giữ bốn loại xe đến mục 27 và dùng một số chung cho mỗi mục 28–41", () => {
    expect(validateForm(departmentForm)).toEqual([]);
    const inputsByRow = Map.groupBy(inputCells(departmentForm), ({ row }) => row.id);
    for (const row of departmentForm.rows) {
      const common = /^(?:2[89]|3[0-9]|4[01])\./.test(row.label);
      expect(row.scope).toBe(common ? "unit" : "vehicle");
      if (!row.calc) expect(inputsByRow.get(row.id)).toHaveLength(common ? 1 : 4);
    }
    expect(departmentForm.rows.filter((row) => row.scope === "unit")).toHaveLength(14);
    expect(departmentForm.rows.filter((row) => row.scope === "unit" && row.unit === "money").map(({ id }) => id))
      .toEqual(["xp_tien", "cqdt_tien"]);
    // Đúng các dòng của bảng nhập: I, 1–11, 10–20, II, 21–41.
    expect(departmentForm.rows.length).toBe(45);
    // Dòng tổng tiền phải hiện là tiền, giống các dòng tiền thành phần.
    const money = departmentForm.rows.filter((r) => r.calc?.type === "sum" && r.calc.of.some((id) => departmentForm.rows.find((x) => x.id === id)?.unit === "money"));
    expect(money.map((r) => [r.id, r.unit])).toEqual([["lephi", "money"]]);
  });

  it("đọc đúng số liệu của hai phiên bản khi tổng hợp chung", () => {
    const legacy = structuredClone(departmentForm);
    const total = legacy.rows.find((row) => row.id === "tn_total")!;
    if (total.calc?.type !== "sum") throw new Error("Thiếu công thức tổng tiếp nhận");
    total.calc.of = ["dkm", "sangten", "thuhoi", "capdoi"];
    for (const row of legacy.rows) row.scope = "vehicle";
    const snapshot = formOfPeriod({ formVersion: 3, formSnapshot: legacy })!;
    const dept = new Totals();
    dept.add(snapshot, fill(snapshot, { oto_dkm: 4, oto_bien_xanh: 50, oto_xp_vu: 3, oto_tuyentruyen: 2 }));
    const current = canonicalValues(departmentForm, {
      oto_bien_xanh: 5, oto_bien_nv: 6, unit_xp_vu: 7, oto_xp_vu: 100, unit_tuyentruyen: 8,
    });
    expect(current).not.toHaveProperty("oto_xp_vu");
    dept.add(departmentForm, current);
    const [summary] = buildOutputs({ dept, commune: null, label: "" });
    expect(summary.rows[0][2]).toBe(15);
    expect(summary.rows[0][22]).toBe(3);
    expect(summary.rows[4][22]).toBe(10);
    expect(dept.get("tuyentruyen")).toBe(10);
  });
});

describe("Ba biểu đầu ra", () => {
  const dept = new Totals();
  dept.add(departmentForm, fill(departmentForm, {
    oto_dkm: 10, oto_sangten: 5, moto_dkm: 20, oto_tt_ld: 4, oto_dvc_127: 2,
    moto_dvc_128: 6, oto_lephi_tt: 3_000_000, oto_bien_xanh: 2, oto_bien_nv: 3,
    moto_bien_xanh: 7, moto_bien_nv: 9, unit_xp_vu: 2, unit_xp_tien: 1_500_000,
  }));
  dept.add(departmentForm, fill(departmentForm, { oto_dkm: 5 }));
  const commune = new Totals();
  commune.add(defaultForm, fill(defaultForm, {
    oto_dkm: 7, oto_tt_ld: 1, moto_dkm: 3, moto_dvc_128: 2, oto_xp_th: 1,
  }));

  it("cấp phòng: cột xã phường và dòng toàn tỉnh để trống", () => {
    const tables = buildOutputs({ dept, commune: null, label: "" });
    expect(tables).toHaveLength(3);
    const [b1, b2] = tables;
    const oto = b1.rows[0];
    expect(oto[1]).toBe("Ô tô");
    expect(oto[2]).toBe(25);
    expect(b1.rows[1][2]).toBe(36);
    expect(b1.rows[4][2]).toBe(61);
    expect(oto[3]).toBeNull();
    expect(b1.rows.slice(0, 4).map((row) => row.slice(22, 24)))
      .toEqual(Array.from({ length: 4 }, () => [null, null]));
    expect(b1.rows[4].slice(22, 24)).toEqual([2, 1.5]);
    expect(b2.rows[0][2]).toBeNull();
    expect(b2.rows[2][2]).toBe(25);
  });

  it("cộng hai cấp và tính tỷ lệ", () => {
    const [b1, b2, b3] = buildOutputs({ dept, commune, label: "" });
    const oto = b1.rows[0];
    expect([oto[2], oto[3], oto[4], oto[5]]).toEqual([25, 7, 15, 7]);
    expect(oto[16]).toBe(3); // lệ phí PC08 3 triệu
    expect(oto[18]).toBe(6); // DVC PC08 ô tô: 4 toàn trình + 2 một phần
    expect(oto[19]).toBeCloseTo(6 / 25);
    expect(b1.rows[3][1]).toBe("Xe máy chuyên dùng");
    expect(b2.rows[0].slice(2)).toEqual([32, 7, 7 / 32]);
    expect(b2.rows[2].slice(2)).toEqual([25, 6, 6 / 25]);
    // Biểu 3: dòng (11) lắp ráp trong nước = 4 (cấp phòng) + 1 (xã); trực tiếp 0, tỷ lệ 100%.
    const lr = b3.rows.find((r) => String(r[1]).includes("lắp ráp trong nước (11)"))!;
    expect(lr.slice(4)).toEqual([5, 5, 0, 1, 5, 0, 0, 0]);
    const tamthoi = b3.rows.find((r) => r[1] === "Đăng ký xe tạm thời")!;
    expect(tamthoi.slice(4)).toEqual([0, 0, 0, "-", 0, 0, 0, 0]);
    const sangten = b3.rows.find((r) => String(r[1]).includes("(15)"))!;
    expect(sangten[5]).toBe(8); // 6 + 2
  });

  it("Biểu 3 cấp phòng giữ dòng 7 nhưng loại số nộp phạt khỏi tổng hồ sơ toàn trình", () => {
    const department = new Totals();
    department.add(departmentForm, fill(departmentForm, {
      oto_tt_ld: 12, oto_tt_nk: 1, unit_xp_vu: 1,
    }));
    const [, , table] = buildOutputs({ dept: department, commune: null, label: "" });
    const penalty = table.rows.find((row) => String(row[1]).startsWith("Nộp phạt"));
    expect(penalty?.[0]).toBe(7);
    expect(penalty?.slice(4)).toEqual([1, 1, 0, 1, 1, 0, 0, 0]);
    for (const row of [
      table.rows.find((entry) => entry[0] === "VIII"),
      table.rows.find((entry) => entry[1] === "Tổng cộng toàn trình"),
    ]) {
      expect(row?.slice(4)).toEqual([13, 13, 0, 1, 13, 0, 0, 0]);
    }
  });

  it("xã phường riêng: biểu 2 chỉ có dòng tính riêng PC08 trống", () => {
    const [, b2] = buildOutputs({ dept: null, commune, label: "" });
    expect(b2.rows.every((r) => r[2] == null)).toBe(true);
  });

  it("điền 14 cột C:P từ dữ liệu xã/phường và tính tỷ lệ DVC trên tổng hồ sơ", () => {
    const monthly = new Totals();
    monthly.add(defaultForm, {
      oto_dkm: 10, oto_sangten: 3, oto_capdoi: 2, oto_thuhoi: 1, oto_tt_ld: 2, oto_tt_nk: 1,
      oto_sohoa: 0, oto_lephi_tt: 1_500_000, oto_lephi_tp: 250_000, oto_dvc_127: 3,
      oto_xp_th: 2, oto_xp_tien: 2_300_000,
      moto_dkm: 40, moto_tt_ld: 4, moto_dvc_128: 16, moto_sohoa: 8,
    });
    const table = buildOutputs({ dept, commune: monthly, label: "" })[3];
    expect(table.header.map((row) => row.length)).toEqual([14, 14]);
    expect(table.rows).toHaveLength(5);
    expect(table.rows[0]).toEqual([1, "Ô tô", 16, 10, 3, 2, 1, 3, 0, 1.75, 6, 6 / 16, 2, 2.3]);
    expect(table.rows[4]).toEqual(["Tổng", "", 56, 50, 3, 2, 1, 7, 8, 1.75, 26, 26 / 56, 2, 2.3]);
    expect(table.rows[2].slice(2)).toEqual(Array(12).fill(null));
  });

  it("giữ trống số hóa khi kỳ v3 chưa thu thập và đọc được giá trị từ v2", () => {
    const version3 = formOfPeriod({
      formVersion: 3,
      formSnapshot: {
        ...defaultForm,
        rows: defaultForm.rows.filter((row) => !row.id.startsWith("sohoa")),
        rules: defaultForm.rules.filter((rule) => rule.id !== "sohoa_le_total"),
      },
    })!;
    const monthly = new Totals();
    monthly.add(version3, { oto_dkm: 12, oto_tt_ld: 4 });
    const total = () => buildOutputs({ dept: null, commune: monthly, label: "" })[3].rows[4];
    expect(total()[8]).toBeNull();
    monthly.add(legacyForm2, { oto_dkm: 10, oto_toantrinh: 3, oto_sohoa: 2 });
    expect(total().slice(7, 9)).toEqual([7, 2]);
  });
});
