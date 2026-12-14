import { expect, it } from "vitest";
import {
  aggregateScope,
  metricSummary,
  type DataSource,
} from "../src/lib/aggregation";
import { defaultForm as form } from "../src/lib/form-def";
const parent: DataSource = {
  unitId: "A",
  unit: { code: "A", parentCode: null, scope: "INCLUDES_CHILDREN" },
  report: { status: "COMPLETE", values: { "moto_dkm": 10 } },
};
const child: DataSource = {
  unitId: "B",
  unit: { code: "B", parentCode: "C", scope: "DIRECT" },
  report: { status: "COMPLETE", values: { "moto_dkm": 3 } },
};
const graph = [
  parent.unit,
  child.unit,
  { code: "C", parentCode: "A", scope: "DIRECT" },
];
it("không cộng trùng cả khi cấp trung gian không được giao kỳ", () => {
  const summary = metricSummary(form, [parent, child], graph);
  expect(summary.metrics.find((f: { key: string }) => f.key === "moto_dkm")?.value).toBe(10);
  expect(summary.excluded).toEqual(["B"]);
  expect(
    metricSummary(form, [child], graph).metrics.find((f: { key: string }) => f.key === "moto_dkm")
      ?.value,
  ).toBe(3);
});
it("bản tạm chỉ phủ số cấp dưới khi người xem chọn bao gồm bản tạm", () => {
  const draft = { ...parent, report: { ...parent.report!, status: "DRAFT" } };
  expect(
    aggregateScope([draft, child], graph).selected.map((s) => s.unitId),
  ).toEqual(["B"]);
  expect(
    aggregateScope([draft, child], graph, true).selected.map((s) => s.unitId),
  ).toEqual(["A"]);
});
it("phân biệt tổng 0 với chưa có số liệu và giữ mức thiếu nguồn", () => {
  const empty = {
    ...child,
    unitId: "D",
    unit: { ...child.unit, code: "D", parentCode: null },
    report: null,
  };
  const zero = {
    ...parent,
    report: { ...parent.report!, values: { "moto_dkm": 0 } },
  };
  const metrics = metricSummary(form, [zero, empty], graph).metrics;
  expect(metrics.find((f: { key: string }) => f.key === "moto_dkm")).toMatchObject({
    value: 0,
    contributors: 1,
    expected: 2,
    missing: 1,
  });
  expect(metrics.find((f: { key: string }) => f.key === "oto_lephi_tt")?.value).toBeNull();
});
