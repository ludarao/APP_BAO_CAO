import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";
import { campaignInput } from "../src/lib/campaign";
import { campaignDashboardRows, previousCampaignDay } from "../src/lib/campaign-dashboard";

const input = {
  requestId: "2b8fba08-145b-4f2d-8bc1-a9fa9f91e9c5",
  day: "2026-12-01",
  team: "Phường Quy Nhơn",
  target: 100,
  personnel: null,
  personnelDetails: " 5 sinh viên, 2 thực tập sinh ",
  reporter: " Người nhập kiểm thử, Đơn vị mẫu ",
  points: [{ name: "Nhà văn hóa", received: 125 }, { name: "=Điểm 2", received: 0 }],
};

describe("báo cáo chiến dịch", () => {
  it("phân biệt số 0 và ô thu nhận bỏ trống", () => {
    expect(campaignInput.safeParse(input).success).toBe(true);
    expect(campaignInput.safeParse({
      ...input, points: [{ name: "Nhà văn hóa", received: null }],
    }).success).toBe(false);
  });

  it("từ chối các tên điểm trùng nhau sau khi chuẩn hóa", () => {
    expect(campaignInput.safeParse({
      ...input, points: [...input.points, { name: " NHÀ  VĂN HÓA ", received: 25 }],
    }).success).toBe(false);
  });

  it("ghi tổng và chi tiết chung một lần, giữ số không và coi tên điểm là văn bản", () => {
    const search = vi.fn((): object => ({}));
    const batchUpdate = vi.fn<(body: { requests: Record<string, any>[] }, id: string) => void>();
    const source = readFileSync(new URL("../scripts/campaign-sheets.gs", import.meta.url), "utf8");
    const { doPost } = runInNewContext(source + "\n;({ doPost });", {
      ContentService: {
        MimeType: { JSON: "json" },
        createTextOutput: (text: string) => ({ setMimeType: () => JSON.parse(text) }),
      },
      LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
      Utilities: {
        DigestAlgorithm: { SHA_256: "sha256" },
        computeDigest: (algorithm: string, data: string) => createHash(algorithm).update(data).digest(),
        base64EncodeWebSafe: (digest: Buffer) => digest.toString("base64url"),
      },
      Sheets: { Spreadsheets: {
        DeveloperMetadata: { search },
        get: () => ({ sheets: [
          { properties: { title: "Báo cáo", sheetId: 1 } },
          { properties: { title: "Từng điểm", sheetId: 2 } },
        ] }),
        batchUpdate,
      } },
    });
    const send = (body: typeof input) => {
      const contents = JSON.stringify(body);
      return doPost({ postData: { contents, length: contents.length } });
    };
    expect(send(input)).toEqual({ ok: true, id: input.requestId });
    const [reports, points, marker] = batchUpdate.mock.calls[0][0].requests;
    expect(reports.appendCells.rows[0].values.slice(4, 8).map(
      (value: { userEnteredValue: { numberValue: number } }) => value.userEnteredValue.numberValue,
    )).toEqual([125, 100, 25, 1.25]);
    expect(points.appendCells.rows[1].values.slice(2, 4)).toEqual([
      { userEnteredValue: { stringValue: "=Điểm 2" } },
      { userEnteredValue: { numberValue: 0 } },
    ]);
    expect(reports.appendCells.rows[0].values[10]).toEqual({
      userEnteredValue: { stringValue: "5 sinh viên, 2 thực tập sinh" },
    });
    expect(reports.appendCells.rows[0].values[11]).toEqual({
      userEnteredValue: { stringValue: "Người nhập kiểm thử, Đơn vị mẫu" },
    });
    search.mockReturnValue({ matchedDeveloperMetadata: [marker.createDeveloperMetadata] });
    expect(send(input)).toEqual({ ok: true, id: input.requestId });
    expect(send({ ...input, target: 0 })).toEqual({ ok: false, id: input.requestId });
    expect(batchUpdate).toHaveBeenCalledTimes(1);
  });
});

describe("tổng hợp báo cáo chiến dịch", () => {
  it("chọn lần gửi mới nhất và dùng số đã báo trước số nhập bổ sung", () => {
    const report = { team: "  phường  Quy Nhơn ", dayOffset: 0 as const, received: 13,
      timestamp: 3, personnel: 5, personnelDetails: "5 sinh viên" };
    const rows = campaignDashboardRows({
      ok: true,
      reports: [report, { ...report, received: 10, timestamp: 1 },
        { ...report, dayOffset: -1, timestamp: 2, received: 0 }],
      settings: [
        { team: "Phường Quy Nhơn", target: 12, previousReceived: 9 },
        { team: "Phường Quy Nhơn Đông", target: 0, previousReceived: 8 },
      ],
    }, "2026-12-02");
    expect(rows[0]).toMatchObject({ received: 13, previousReported: true, previousReceived: 0,
      target: 12, personnel: 5, personnelDetails: "5 sinh viên" });
    expect(rows[1]).toMatchObject({ received: null, previousReported: false, previousReceived: 8, target: 0 });
  });

  it("giữ mốc 30/11 theo tài liệu và ưu tiên số trực tiếp khi có báo cáo", () => {
    const team = "Phường Quy Nhơn";
    const reference = {
      "2026-11-30": { [team]: { received: 20 } },
      "2026-12-01": { [team]: { received: 30, target: 25, personnel: 3 } },
    };
    const empty = { ok: true as const, reports: [], settings: [] };
    const [historical] = campaignDashboardRows(empty, "2026-12-01", reference);
    expect(historical).toMatchObject({ received: 30, receivedFromReference: true,
      previousReceived: 20, previousFromReference: true, baselineReceived: 20, target: 25 });
    const [live] = campaignDashboardRows({
      ...empty,
      reports: [{ team, dayOffset: 0, received: 0, timestamp: 1, personnel: null, personnelDetails: "" }],
      settings: [{ team, target: 0, previousReceived: 21 }],
    }, "2026-12-01", reference);
    expect(live).toMatchObject({ received: 0, receivedFromReference: false, previousReceived: 21,
      previousFromReference: false, baselineReceived: 20, target: 0, personnel: null });
    expect(campaignDashboardRows(empty, "2026-11-30", reference)[0].baselineReceived).toBeNull();
  });

  it("so sánh với ngày liền trước khi qua tháng và qua năm", () => {
    expect(previousCampaignDay("2026-12-01")).toBe("2026-11-30");
    expect(previousCampaignDay("2027-01-01")).toBe("2026-12-31");
  });
});
