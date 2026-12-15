import { describe, expect, it } from "vitest";
import {
  defaultForm,
  departmentForm,
  validateForm,
  inputCells,
  type Values,
} from "../src/lib/form-def";
import { Totals, buildOutputs } from "../src/lib/outputs";

const fill = (def: typeof defaultForm, v: Record<string, number>): Values =>
  Object.fromEntries(inputCells(def).map((c) => [c.key, v[c.key] ?? 0]));

describe("Biểu tuần cấp phòng", () => {
  it("hợp lệ và mọi dòng của bảng nhập chia theo 4 loại xe", () => {
    expect(validateForm(departmentForm)).toEqual([]);
    expect(departmentForm.rows.every((r) => r.scope === "vehicle")).toBe(true);
    // Đúng các dòng của bảng nhập: I, 1–11, 10–20, II, 21–41.
    expect(departmentForm.rows.length).toBe(45);
    // Dòng tổng tiền phải hiện là tiền, giống các dòng tiền thành phần.
    const money = departmentForm.rows.filter((r) => r.calc?.type === "sum" && r.calc.of.some((id) => departmentForm.rows.find((x) => x.id === id)?.unit === "money"));
    expect(money.map((r) => [r.id, r.unit])).toEqual([["lephi", "money"]]);
  });
});

describe("Ba biểu đầu ra", () => {
  const dept = new Totals();
  dept.add(departmentForm, fill(departmentForm, {
    oto_dkm: 10, oto_sangten: 5, moto_dkm: 20, oto_tt_ld: 4, oto_dvc_127: 2,
    moto_dvc_128: 6, oto_lephi_tt: 3_000_000, oto_xp_vu: 2, oto_xp_tien: 1_500_000,
  }));
  dept.add(departmentForm, fill(departmentForm, { oto_dkm: 5 }));
  const commune = new Totals();
  commune.add(defaultForm, fill(defaultForm, {
    oto_dkm: 7, oto_tt_ld: 1, moto_dkm: 3, moto_dvc_128: 2, oto_xp_th: 1,
  }));

  it("cấp phòng: cột xã phường và dòng toàn tỉnh để trống", () => {
    const [b1, b2] = buildOutputs({ dept, commune: null, label: "" });
    const oto = b1.rows[0];
    expect(oto[1]).toBe("Ô tô");
    expect(oto[2]).toBe(20); // ĐKM 10 + 5, sang tên 5
    expect(oto[3]).toBeNull();
    expect(b2.rows[0][2]).toBeNull();
    expect(b2.rows[2][2]).toBe(20);
  });

  it("cộng hai cấp và tính tỷ lệ", () => {
    const [b1, b2, b3] = buildOutputs({ dept, commune, label: "" });
    const oto = b1.rows[0];
    // PC08 ô tô: ĐKM 15, sang tên 5 → tổng 20; xã: ĐKM 7 → tổng 7.
    expect([oto[2], oto[3], oto[4], oto[5]]).toEqual([20, 7, 15, 7]);
    expect(oto[16]).toBe(3); // lệ phí PC08 3 triệu
    expect(oto[18]).toBe(6); // DVC PC08 ô tô: 4 toàn trình + 2 một phần
    expect(oto[19]).toBeCloseTo(6 / 20);
    expect(b1.rows[3][1]).toBe("Xe máy chuyên dùng");
    // Biểu 2: ô tô toàn tỉnh = 20 + 7 hồ sơ, DVC = 6 + 1.
    expect(b2.rows[0].slice(2)).toEqual([27, 7, 7 / 27]);
    expect(b2.rows[2].slice(2)).toEqual([20, 6, 6 / 20]);
    // Biểu 3: dòng (11) lắp ráp trong nước = 4 (cấp phòng) + 1 (xã); trực tiếp 0, tỷ lệ 100%.
    const lr = b3.rows.find((r) => String(r[1]).includes("lắp ráp trong nước (11)"))!;
    expect(lr.slice(4)).toEqual([5, 5, 0, 1, 5, 0, 0, 0]);
    const tamthoi = b3.rows.find((r) => r[1] === "Đăng ký xe tạm thời")!;
    expect(tamthoi.slice(4)).toEqual([0, 0, 0, "-", 0, 0, 0, 0]);
    const sangten = b3.rows.find((r) => String(r[1]).includes("(15)"))!;
    expect(sangten[5]).toBe(8); // 6 + 2
  });

  it("xã phường riêng: biểu 2 chỉ có dòng tính riêng PC08 trống", () => {
    const [, b2] = buildOutputs({ dept: null, commune, label: "" });
    expect(b2.rows.every((r) => r[2] == null)).toBe(true);
  });
});
