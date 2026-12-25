"use client";
import { useEffect, useRef, useState } from "react";
import {
  ArrowDownToLine,
  ArrowRight,
  Building2,
  CalendarClock,
  CalendarDays,
  ChevronDown,
  CheckCheck,
  Clock3,
  ClipboardList,
  FileClock,
  FileSpreadsheet,
  Filter,
  History,
  KeyRound,
  LockKeyhole,
  Plus,
  RotateCw,
  Search,
  Send,
  Trash2,
  Upload,
  Users,
  XCircle,
} from "lucide-react";
import { api } from "@/lib/client";
import { formatDate, kinds, slug, timing, type Values } from "@/lib/forms";
import { unitRowSchema } from "@/lib/admin";
import type { Assignment, Bootstrap, Period, Unit } from "@/lib/types";
import { Modal } from "./portal";
import ScheduleSettings from "./schedule-settings";
import { ValuesMatrix } from "./vehicle-report";
import type { FormDef } from "@/lib/form-def";
import type { OutputScope } from "./outputs";

type Props = {
  data: Bootstrap;
  tab: string;
  refresh: (id?: string) => Promise<void>;
  notify: (v: string) => void;
};
type Credential = { code?: string; username: string; password: string };
type UnitRow = {
  code: string;
  name: string;
  group: string;
  parentCode: string;
  username: string;
  password: string;
  scope: "DIRECT" | "INCLUDES_CHILDREN";
  tier?: "COMMUNE" | "DEPARTMENT";
};
// Mẫu cấp tài khoản: chỉ mã, tên, tài khoản và mật khẩu.
const unitHeaders = ["Mã đơn vị", "Tên đơn vị", "Tài khoản", "Mật khẩu"];
const autoUsername = (r: { name: string; code: string }) =>
  `${slug(r.name).slice(0, 50)}_${slug(r.code)}`;
const statusText: Record<string, string> = {
  EMPTY: "Chưa nhận dữ liệu",
  DRAFT: "Đã gửi tạm",
  ON_TIME: "Đủ đúng hạn",
  LATE: "Đủ nộp muộn",
  OVERDUE: "Quá hạn chưa đủ",
};
function state(a: Assignment, p?: Period) {
  const t = timing(a.dueAt || p!.dueAt, a.report?.firstCompleteAt);
  return a.report?.status === "COMPLETE"
    ? t
    : t === "OVERDUE"
      ? "OVERDUE"
      : a.report
        ? "DRAFT"
        : "EMPTY";
}
const icons = [ClipboardList, CheckCheck, FileClock, Clock3, XCircle];

async function downloadExcel(path: string, filename: string) {
  const response = await fetch(path);
  if (!response.ok) {
    const result = await response.json().catch(() => null);
    throw new Error(result?.error || "Không thể xuất báo cáo.");
  }
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function RangeExport({
  period,
  close,
  notify,
}: {
  period?: Period;
  close: () => void;
  notify: Props["notify"];
}) {
  const calendar = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Ho_Chi_Minh" });
  const [scope, setScope] = useState<OutputScope>(period?.kind === "WEEK" ? "dept" : "commune");
  const [from, setFrom] = useState(() => calendar.format(period ? new Date(period.startAt) : new Date(Date.now() - 30 * 86400000)));
  const [to, setTo] = useState(() => calendar.format(period ? new Date(period.endAt) : new Date()));
  const [drafts, setDrafts] = useState(false);
  const [exporting, setExporting] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!from || !to || from > to || exporting) return;
    const params = new URLSearchParams({ scope, from, to, drafts: String(drafts), format: "xlsx" });
    setExporting(true);
    try {
      await downloadExcel(`/api/admin/outputs?${params}`, `bao-cao-${scope}-${from}_${to}.xlsx`);
    } catch (error) {
      notify((error as Error).message);
    } finally {
      setExporting(false);
    }
  }

  return (
    <Modal title="Xuất báo cáo theo khoảng thời gian" close={close}>
      <form onSubmit={submit}>
        <p>Excel tổng hợp toàn bộ số liệu của các kỳ có ngày chốt nằm trong khoảng đã chọn (giờ Việt Nam).</p>
        <label>
          Phạm vi báo cáo
          <select value={scope} onChange={(event) => setScope(event.target.value as OutputScope)}>
            <option value="commune">Xã/phường</option>
            <option value="dept">Cấp phòng</option>
            <option value="province">Toàn tỉnh</option>
          </select>
        </label>
        <div className="form-grid">
          <label>
            Từ ngày
            <input type="date" value={from} max={to || undefined} onChange={(event) => setFrom(event.target.value)} required />
          </label>
          <label>
            Đến ngày
            <input type="date" value={to} min={from || undefined} onChange={(event) => setTo(event.target.value)} required />
          </label>
        </div>
        <label className="check-row">
          <input type="checkbox" checked={drafts} onChange={(event) => setDrafts(event.target.checked)} />
          Bao gồm bản gửi tạm
        </label>
        <div className="actions end">
          <button className="button" disabled={!from || !to || from > to || exporting}>
            <ArrowDownToLine size={16} />
            {exporting ? "Đang xuất…" : "Tải Excel theo khoảng ngày"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export default function Admin({ data, tab, refresh, notify }: Props) {
  const periods = data.periods || [],
    units = data.units || [],
    assignments = data.assignments || [];
  const period = periods.find((p) => p.id === data.selectedId);
  const [periodKind, setPeriodKind] = useState<"WEEK" | "MONTH">("MONTH");
  // Hai thẻ lịch tự động chỉ hiện khi bấm nút, để không che danh sách kỳ.
  const [showSchedules, setShowSchedules] = useState(false);
  const [search, setSearch] = useState(""),
    [group, setGroup] = useState(""),
    [status, setStatus] = useState(""),
    [selected, setSelected] = useState<string[]>([]);
  const [deleting, setDeleting] = useState<Unit | null>(null);
  // Kỳ đang mở hộp xác nhận xóa (chỉ một kỳ mỗi lần).
  const [deletingPeriod, setDeletingPeriod] = useState<Period | null>(null);
  const [modal, setModal] = useState(""),
    [credentials, setCredentials] = useState<Credential[]>([]),
    [busy, setBusy] = useState(false),
    [includeDrafts, setIncludeDrafts] = useState(false);
  const [audits, setAudits] = useState<
      {
        id: string;
        action: string;
        target: string;
        createdAt: string;
        detail: unknown;
      }[]
    >([]),
    [revisions, setRevisions] = useState<Record<string, unknown>[]>([]),
    [revisionForm, setRevisionForm] = useState<FormDef | null>(null);
  const [page, setPage] = useState(0);
  useEffect(() => {
    setPage(0);
    setSelected([]);
  }, [data.selectedId, search, status, group, tab]);
  useEffect(() => {
    if (tab === "audit")
      api("/api/admin/history")
        .then((r) => setAudits(r.audits))
        .catch((e) => notify(e.message));
  }, [tab, notify]);
  const filtered = assignments.filter(
    (a) =>
      (!search ||
        `${a.unit.code} ${a.unit.name}`
          .toLowerCase()
          .includes(search.toLowerCase())) &&
      (!group || a.unit.group === group) &&
      (!status || state(a, period) === status),
  );
  const stats = [
    assignments.length,
    assignments.filter((a) => a.report?.status === "COMPLETE").length,
    assignments.filter((a) => a.report?.status === "DRAFT").length,
    assignments.filter(
      (a) =>
        a.report?.status === "COMPLETE" &&
        timing(a.dueAt || period!.dueAt, a.report.firstCompleteAt) === "LATE",
    ).length,
    assignments.filter((a) => !a.report || a.report.status !== "COMPLETE")
      .length,
  ];
  const finished = stats[0] ? Math.round((stats[1] / stats[0]) * 100) : 0;
  async function exportFile() {
    if (!period || busy) return;
    setBusy(true);
    try {
      await downloadExcel(
        `/api/admin/export?periodId=${period.id}&drafts=${includeDrafts}`,
        `bao-cao-${slug(period.title)}.xlsx`,
      );
    } catch (e) {
      notify((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function resetAccount(userId?: string) {
    if (
      !userId ||
      !confirm("Đặt lại mật khẩu sẽ thu hồi các phiên của tài khoản. Tiếp tục?")
    )
      return;
    try {
      const result = await api("/api/admin/accounts", { userId });
      setCredentials([result]);
      setModal("credentials");
    } catch (e) {
      notify((e as Error).message);
    }
  }
  async function toggleUnit(u: Unit) {
    if (!confirm(`${u.active ? "Khóa" : "Mở khóa"} đơn vị ${u.name}?`)) return;
    try {
      await api(
        "/api/admin/units",
        { unitId: u.id, active: !u.active },
        "PATCH",
      );
      await refresh(data.selectedId);
      notify("Đã cập nhật trạng thái đơn vị.");
    } catch (e) {
      notify((e as Error).message);
    }
  }
  async function removeUnit(u: Unit, confirmCode: string) {
    const r = await api(
      "/api/admin/units",
      { unitId: u.id, confirmCode },
      "DELETE",
    );
    setDeleting(null);
    await refresh(data.selectedId);
    notify(
      `Đã xóa đơn vị ${r.name}${r.reports ? ` cùng ${r.reports} báo cáo` : ""}.`,
    );
  }
  async function removePeriod(p: Period, expectedReports: number, confirmText: string) {
    const r = await api(
      "/api/admin/periods",
      { periodId: p.id, expectedReports, confirmText },
      "DELETE",
    );
    setDeletingPeriod(null);
    // Kỳ vừa xóa đang được chọn thì để máy chủ chọn kỳ khác.
    await refresh(data.selectedId === p.id ? undefined : data.selectedId);
    notify(
      `Đã xóa ${r.title}${r.reports ? ` cùng ${r.reports} báo cáo` : ""}.`,
    );
  }
  async function showHistory(a: Assignment) {
    if (!a.report) return;
    try {
      const r = await api(`/api/admin/history?reportId=${a.report.id}`);
      setRevisions(r.revisions);
      setRevisionForm(r.form);
      setModal("history");
    } catch (e) {
      notify((e as Error).message);
    }
  }
  const headings: Record<
    string,
    { eyebrow: string; title: string; text: string }
  > = {
    dashboard: {
      eyebrow: "ĐIỀU HÀNH BÁO CÁO",
      title: "Nắm bắt tiến độ, kịp thời tổng hợp",
      text: "Theo dõi số liệu và tình hình nộp báo cáo của các đơn vị.",
    },
    reports: {
      eyebrow: "THEO DÕI BÁO CÁO",
      title: "Tiến độ theo từng đơn vị",
      text: "Kiểm tra mức hoàn thành, hạn nộp và lịch sử cập nhật.",
    },
    units: {
      eyebrow: "QUẢN TRỊ HỆ THỐNG",
      title: "Đơn vị & tài khoản",
      text: "Cấp tài khoản, nhập danh sách Excel và quản lý quyền truy cập.",
    },
    periods: {
      eyebrow: "TỔ CHỨC BÁO CÁO",
      title: "Các kỳ báo cáo",
      text: "Thiết lập khoảng số liệu, thời gian nhận và đơn vị được giao.",
    },
    audit: {
      eyebrow: "LỊCH SỬ QUẢN TRỊ",
      title: "Nhật ký hệ thống",
      text: "100 thao tác quản trị gần nhất được lưu để đối chiếu.",
    },
  };
  const h = headings[tab] || headings.dashboard;
  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">{h.eyebrow}</div>
          <h1>{h.title}</h1>
          <p>{h.text}</p>
        </div>
        <div className="actions">
          <button
            className="button secondary"
            disabled={busy}
            onClick={() => refresh(data.selectedId)}
          >
            <RotateCw size={16} />
            Làm mới
          </button>
          {tab === "units" ? (
            <>
              <button
                className="button secondary"
                onClick={() => setModal("unit")}
              >
                <Plus size={16} />
                Thêm đơn vị
              </button>
              <button className="button" onClick={() => setModal("import")}>
                <Upload size={16} />
                Nhập Excel
              </button>
            </>
          ) : tab === "periods" ? (
            <>
              <button
                className={`button secondary schedule-toggle ${showSchedules ? "active" : ""}`}
                aria-expanded={showSchedules}
                aria-controls="schedule-panel"
                onClick={() => setShowSchedules((x) => !x)}
              >
                <CalendarClock size={16} />
                Lịch tự động
                <ChevronDown size={15} className="chev" />
              </button>
              <button className="button" onClick={() => setModal("period")}>
                <Plus size={17} />
                Tạo kỳ báo cáo
              </button>
            </>
          ) : tab !== "audit" ? (
            <>
              {tab === "reports" && (
                <button className="button secondary" onClick={() => setModal("export-range")}>
                  <CalendarDays size={16} />
                  Xuất theo khoảng thời gian
                </button>
              )}
              <button
                className="button"
                disabled={!period || busy}
                onClick={exportFile}
              >
                <ArrowDownToLine size={16} />
                {busy ? "Đang xuất…" : "Xuất báo cáo"}
              </button>
            </>
          ) : null}
        </div>
      </div>
      {(tab === "dashboard" || tab === "reports") && (
        <>
          <div className="period-toolbar card">
            <div className="period-picker">
              <span className="section-icon">
                <CalendarDays size={21} />
              </span>
              <div>
                <label htmlFor="period-select">KỲ BÁO CÁO ĐANG THEO DÕI</label>
                <select
                  id="period-select"
                  value={data.selectedId || ""}
                  onChange={(e) => refresh(e.target.value)}
                >
                  <option value="" disabled>
                    Chưa có kỳ báo cáo
                  </option>
                  {(["MONTH", "WEEK"] as const).map((k) => (
                    <optgroup
                      key={k}
                      label={k === "MONTH" ? "Xã phường · kỳ tháng" : "Cấp phòng · kỳ tuần"}
                    >
                      {periods
                        .filter((p) => p.kind === k)
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.title}
                          </option>
                        ))}
                    </optgroup>
                  ))}
                </select>
              </div>
            </div>
            <div className="toolbar-meta">
              {period && (
                <>
                  <span
                    className={`badge ${new Date() < new Date(period.opensAt) ? "neutral" : new Date() > new Date(period.closesAt) ? "amber" : "green"}`}
                  >
                    <span className="status-dot" />
                    {new Date() < new Date(period.opensAt)
                      ? "Chưa mở"
                      : new Date() > new Date(period.closesAt)
                        ? "Đã khóa"
                        : "Đang nhận báo cáo"}
                  </span>
                  <span>
                    Hạn chung: <strong>{formatDate(period.dueAt)}</strong>
                  </span>
                </>
              )}
            </div>
          </div>
          <div className="stats five">
            {[
              "Đơn vị phải báo cáo",
              "Đã nộp đầy đủ",
              "Đã gửi tạm",
              "Đủ nhưng nộp muộn",
              "Chưa nộp đủ",
            ].map((label, i) => {
              const Icon = icons[i];
              return (
                <div className="card stat-card" key={label}>
                  <div className="row-between">
                    <span>{label}</span>
                    <span className={`stat-icon stat-${i}`}>
                      <Icon size={18} />
                    </span>
                  </div>
                  <strong
                    className={
                      i === 1 ? "text-green" : i === 4 ? "text-amber" : ""
                    }
                  >
                    {stats[i].toString().padStart(2, "0")}
                  </strong>
                  <small>
                    {
                      [
                        "Theo danh sách được giao",
                        `${finished}% tổng số đơn vị`,
                        "Máy chủ đã nhận bản tạm",
                        "Theo hạn có hiệu lực",
                        "Chưa gửi hoặc còn thiếu",
                      ][i]
                    }
                  </small>
                </div>
              );
            })}
          </div>
          {tab === "dashboard" && (
            <div className="overview-grid">
              <section className="card overview-progress">
                <div className="row-between">
                  <div>
                    <h2>Tiến độ hoàn thành</h2>
                    <p>Chỉ tính các báo cáo đã nộp đủ</p>
                  </div>
                  <span className="subtle-tag">
                    {period ? kinds[period.kind] : "Chưa có kỳ"}
                  </span>
                </div>
                <div className="progress-body">
                  <div
                    className="donut"
                    style={
                      { "--progress": `${finished}%` } as React.CSSProperties
                    }
                  >
                    <div>
                      <strong>
                        {finished}
                        <small>%</small>
                      </strong>
                      <span>hoàn thành</span>
                    </div>
                  </div>
                  <div className="progress-legend">
                    {[
                      { label: "Đã nộp đủ", value: stats[1], color: "green" },
                      { label: "Đã gửi tạm", value: stats[2], color: "blue" },
                      {
                        label: "Chưa gửi",
                        value: assignments.filter((a) => !a.report).length,
                        color: "gray",
                      },
                    ].map((s) => (
                      <div key={s.label}>
                        <span className={`legend-dot ${s.color}`} />
                        <span>{s.label}</span>
                        <strong>{s.value}</strong>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="card-bottom-note">
                  Cập nhật lúc{" "}
                  {data.refreshedAt ? formatDate(data.refreshedAt) : "—"} · Nhấn
                  Làm mới để cập nhật
                </div>
              </section>
              <section className="card attention-card">
                <div className="row-between">
                  <div>
                    <h2>Cần theo dõi</h2>
                    <p>Những việc cần xử lý trong kỳ</p>
                  </div>
                  <span className="section-icon amber">
                    <Clock3 size={21} />
                  </span>
                </div>
                <div className="attention-row">
                  <span className="attention-number">
                    {
                      assignments.filter((a) => state(a, period) === "OVERDUE")
                        .length
                    }
                  </span>
                  <div>
                    <strong>Đơn vị quá hạn chưa nộp đủ</strong>
                    <p>Kiểm tra và nhắc hoàn thành báo cáo</p>
                  </div>
                  <ArrowRight size={18} />
                </div>
                <div className="attention-row">
                  <span className="attention-number blue">{stats[2]}</span>
                  <div>
                    <strong>Bản gửi tạm cần bổ sung</strong>
                    <p>Đơn vị đã gửi nhưng chưa xác nhận nộp đủ</p>
                  </div>
                  <ArrowRight size={18} />
                </div>
                <button
                  className="button secondary full"
                  disabled={!period}
                  onClick={() => setModal("reminder")}
                >
                  <Send size={15} />
                  Xem danh sách cần nhắc
                </button>
              </section>
            </div>
          )}
          <section className="card report-list">
            <div className="table-title">
              <div>
                <h2>Tình hình báo cáo của đơn vị</h2>
                <p>
                  Nháp chưa gửi trên thiết bị chưa xuất hiện trong danh sách.
                </p>
              </div>
              <button
                className="button secondary small"
                disabled={!period}
                onClick={() => setModal("deadline")}
              >
                <Clock3 size={15} />
                Điều chỉnh thời gian
              </button>
            </div>
            <div className="table-filters">
              <div className="search-box">
                <Search size={17} />
                <input
                  aria-label="Tìm đơn vị"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Tìm tên hoặc mã đơn vị…"
                />
              </div>
              <select
                aria-label="Lọc nhóm đơn vị"
                value={group}
                onChange={(e) => setGroup(e.target.value)}
              >
                <option value="">Tất cả nhóm đơn vị</option>
                {[...new Set(assignments.map((a) => a.unit.group))].map((g) => (
                  <option key={g}>{g}</option>
                ))}
              </select>
              <select
                aria-label="Lọc trạng thái"
                value={status}
                onChange={(e) => setStatus(e.target.value)}
              >
                <option value="">Tất cả trạng thái</option>
                {Object.entries(statusText).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>
                      <input
                        aria-label="Chọn trang đơn vị"
                        type="checkbox"
                        checked={
                          !!filtered.slice(page * 20, page * 20 + 20).length &&
                          filtered
                            .slice(page * 20, page * 20 + 20)
                            .every((a) => selected.includes(a.unitId))
                        }
                        onChange={(e) =>
                          setSelected(
                            e.target.checked
                              ? [
                                  ...new Set([
                                    ...selected,
                                    ...filtered
                                      .slice(page * 20, page * 20 + 20)
                                      .map((a) => a.unitId),
                                  ]),
                                ]
                              : selected.filter(
                                  (id) =>
                                    !filtered
                                      .slice(page * 20, page * 20 + 20)
                                      .some((a) => a.unitId === id),
                                ),
                          )
                        }
                      />
                    </th>
                    <th>ĐƠN VỊ</th>
                    <th>TRẠNG THÁI</th>
                    <th>TIẾN ĐỘ</th>
                    <th>HẠN NỘP</th>
                    <th>CẬP NHẬT CUỐI</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {filtered.slice(page * 20, page * 20 + 20).map((a) => (
                    <tr key={a.id}>
                      <td>
                        <input
                          aria-label={`Chọn ${a.unit.code}`}
                          type="checkbox"
                          checked={selected.includes(a.unitId)}
                          onChange={(e) =>
                            setSelected(
                              e.target.checked
                                ? [...selected, a.unitId]
                                : selected.filter((id) => id !== a.unitId),
                            )
                          }
                        />
                      </td>
                      <td>
                        <div className="unit-cell">
                          <span className="unit-icon">
                            <Building2 size={18} />
                          </span>
                          <div>
                            <strong>{a.unit.name}</strong>
                            <small>
                              {a.unit.code} · {a.unit.group}
                            </small>
                          </div>
                        </div>
                      </td>
                      <td>
                        <Status value={state(a, period)} />
                      </td>
                      <td>
                        <span className="table-progress-label">
                          {a.report
                            ? `${a.report.completed}/${a.report.required} ô`
                            : "Chưa có dữ liệu"}
                        </span>
                        <div className="progress-track small-track">
                          <span
                            style={{
                              width: `${a.report ? (a.report.completed / a.report.required) * 100 : 0}%`,
                            }}
                          />
                        </div>
                      </td>
                      <td className="nowrap">
                        {formatDate(a.dueAt || period!.dueAt)}
                        {a.dueAt && (
                          <small className="text-green">Hạn riêng</small>
                        )}
                      </td>
                      <td className="nowrap">
                        {a.report ? (
                          <>
                            {formatDate(a.report.updatedAt)}
                            <small>{a.report.reporterName}</small>
                          </>
                        ) : (
                          <span className="muted">—</span>
                        )}
                      </td>
                      <td>
                        <button
                          className="icon-button"
                          disabled={!a.report}
                          aria-label={`Lịch sử ${a.unit.name}`}
                          onClick={() => showHistory(a)}
                        >
                          <History size={17} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!filtered.length && (
                <div className="empty">
                  <ClipboardList size={30} />
                  <h3>
                    {period ? "Không có đơn vị phù hợp" : "Chưa có kỳ báo cáo"}
                  </h3>
                  <p>
                    {period
                      ? "Thử thay đổi bộ lọc hoặc thêm đơn vị vào kỳ mới."
                      : "Bắt đầu bằng cách thêm đơn vị và tạo kỳ báo cáo."}
                  </p>
                  {!period && (
                    <button
                      className="button"
                      onClick={() => setModal("period")}
                    >
                      <Plus size={16} />
                      Tạo kỳ báo cáo
                    </button>
                  )}
                </div>
              )}
            </div>
            <div className="table-footer">
              <span>
                {selected.length ? `Đã chọn ${selected.length} đơn vị · ` : ""}
                Hiển thị {Math.min(page * 20 + 1, filtered.length)}–
                {Math.min(page * 20 + 20, filtered.length)} / {filtered.length}{" "}
                đơn vị
              </span>
              <div className="actions">
                <label className="check-row compact">
                  <input
                    type="checkbox"
                    checked={includeDrafts}
                    onChange={(e) => setIncludeDrafts(e.target.checked)}
                  />
                  Xuất gồm bản tạm
                </label>
                <button
                  className="button secondary small"
                  disabled={!page}
                  onClick={() => setPage(page - 1)}
                >
                  Trước
                </button>
                <button
                  className="button secondary small"
                  disabled={(page + 1) * 20 >= filtered.length}
                  onClick={() => setPage(page + 1)}
                >
                  Sau
                </button>
              </div>
            </div>
          </section>
        </>
      )}
      {tab === "units" && (
        <section className="card">
          <div className="table-title">
            <div>
              <h2>Danh sách đơn vị</h2>
              <p>
                {units.length} đơn vị · {units.filter((u) => u.active).length}{" "}
                đang hoạt động
              </p>
            </div>
            <div className="search-box">
              <Search size={17} />
              <input
                aria-label="Tìm đơn vị"
                placeholder="Tìm đơn vị…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>ĐƠN VỊ</th>
                  <th>NHÓM / CẤP TRÊN</th>
                  <th>TÊN ĐĂNG NHẬP</th>
                  <th>TRẠNG THÁI</th>
                  <th>THAO TÁC</th>
                </tr>
              </thead>
              <tbody>
                {units
                  .filter(
                    (u) =>
                      !search ||
                      `${u.code} ${u.name}`
                        .toLowerCase()
                        .includes(search.toLowerCase()),
                  )
                  .map((u) => (
                    <tr key={u.id}>
                      <td>
                        <strong>
                          {u.name}
                          {u.tier === "DEPARTMENT" && (
                            <span className="badge blue tier-badge">Cấp phòng</span>
                          )}
                        </strong>
                        <small>
                          {u.code}
                          {u.scope === "INCLUDES_CHILDREN"
                            ? " · Số liệu gồm cấp dưới"
                            : ""}
                        </small>
                      </td>
                      <td>
                        {u.group}
                        <small>
                          {u.parentCode
                            ? `Cấp trên: ${u.parentCode}`
                            : "Không có cấp trên"}
                        </small>
                      </td>
                      <td>
                        <code>{u.users?.[0]?.username || "Chưa cấp"}</code>
                      </td>
                      <td>
                        <span
                          className={`badge ${u.active ? "green" : "neutral"}`}
                        >
                          {u.active ? "Hoạt động" : "Đã khóa"}
                        </span>
                      </td>
                      <td>
                        <div className="actions">
                          <button
                            className="button secondary small"
                            onClick={() => resetAccount(u.users?.[0]?.id)}
                          >
                            <KeyRound size={14} />
                            Đặt lại MK
                          </button>
                          <button
                            className="icon-button"
                            title={u.active ? "Khóa đơn vị" : "Mở khóa"}
                            aria-label={u.active ? "Khóa đơn vị" : "Mở khóa"}
                            onClick={() => toggleUnit(u)}
                          >
                            <LockKeyhole size={16} />
                          </button>
                          <button
                            className="icon-button danger"
                            title="Xóa đơn vị"
                            aria-label={`Xóa đơn vị ${u.name}`}
                            onClick={() => setDeleting(u)}
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
            {!units.length && (
              <div className="empty">
                <Building2 size={34} />
                <h3>Thêm những đơn vị đầu tiên</h3>
                <p>
                  Tạo thủ công hoặc tải danh sách từ Excel để cấp tài khoản hàng
                  loạt.
                </p>
                <button className="button" onClick={() => setModal("import")}>
                  <Upload size={16} />
                  Nhập danh sách Excel
                </button>
              </div>
            )}
          </div>
        </section>
      )}
      {tab === "periods" && showSchedules && (
        <div id="schedule-panel" className="schedule-panel">
          <div className="schedule-panel-head">
            <div>
              <h2>Lịch báo cáo tự động</h2>
              <p>Cấp phòng giao kỳ tuần, xã phường giao kỳ tháng. Lưu riêng từng lịch.</p>
            </div>
            <button
              className="button secondary"
              onClick={() => setShowSchedules(false)}
            >
              <XCircle size={16} />
              Đóng
            </button>
          </div>
          <ScheduleSettings
            notify={notify}
            done={() => refresh(data.selectedId)}
          />
        </div>
      )}
      {tab === "periods" && (
        <div className="pf-tabs period-kind-tabs two" role="tablist">
          {(["MONTH", "WEEK"] as const).map((k) => (
            <button
              key={k}
              role="tab"
              aria-selected={periodKind === k}
              className={`pf-tab ${periodKind === k ? "selected" : ""}`}
              onClick={() => setPeriodKind(k)}
            >
              <span className="pf-label">
                {k === "MONTH" ? "Xã phường · kỳ tháng" : "Cấp phòng · kỳ tuần"}
              </span>
              <b>{periods.filter((p) => p.kind === k).length}</b>
            </button>
          ))}
        </div>
      )}
      {tab === "periods" && (
        <div className="period-grid">
          {periods.filter((p) => p.kind === periodKind).map((p) => (
            <article className="card period-card" key={p.id}>
              <div className="row-between">
                <span className="kind-badge">
                  BÁO CÁO {kinds[p.kind].toUpperCase()}
                </span>
                <CalendarDays size={20} />
              </div>
              <h3>{p.title}</h3>
              <p>
                {p._count?.assignments || 0} đơn vị được giao ·{" "}
                {p.autoKey
                  ? p.scheduleOverride
                    ? "Tự động · đã chỉnh riêng"
                    : "Theo lịch tự động"
                  : "Tạo thủ công"}
              </p>
              <dl>
                <div>
                  <dt>Khoảng số liệu</dt>
                  <dd>
                    {formatDate(p.startAt)} — {formatDate(p.endAt)}
                  </dd>
                </div>
                <div>
                  <dt>Mở nhập</dt>
                  <dd>{formatDate(p.opensAt)}</dd>
                </div>
                <div>
                  <dt>Hạn đúng giờ</dt>
                  <dd>{formatDate(p.dueAt)}</dd>
                </div>
                <div>
                  <dt>Khóa nhận</dt>
                  <dd>{formatDate(p.closesAt)}</dd>
                </div>
              </dl>
              <div className="period-card-actions">
                <button
                  className="button secondary full"
                  onClick={async () => {
                    await refresh(p.id);
                    setModal("deadline");
                  }}
                >
                  Chỉnh thời gian kỳ
                  <ArrowRight size={16} />
                </button>
                <button
                  className="icon-button danger"
                  title={`Xóa ${p.title}`}
                  aria-label={`Xóa ${p.title}`}
                  onClick={() => setDeletingPeriod(p)}
                >
                  <Trash2 size={17} />
                </button>
              </div>
            </article>
          ))}
          {!periods.some((p) => p.kind === periodKind) && (
            <div className="card empty">
              <CalendarDays size={34} />
              <h3>Chưa có kỳ báo cáo {periodKind === "WEEK" ? "tuần" : "tháng"}</h3>
              <p>
                {periodKind === "WEEK"
                  ? "Lưu lịch tuần tự động hoặc tạo kỳ tuần và giao cho các đơn vị cấp phòng."
                  : "Lưu lịch tháng tự động hoặc tạo kỳ tháng và giao cho các xã phường."}
              </p>
            </div>
          )}
        </div>
      )}
      {tab === "audit" && (
        <section className="card audit-list">
          {!audits.length && (
            <div className="empty">Chưa có thao tác quản trị.</div>
          )}
          {audits.map((a) => (
            <details key={a.id}>
              <summary>
                <span className="section-icon">
                  <History size={17} />
                </span>
                <strong>
                  {(
                    {
                      IMPORT_UNITS: "Nhập danh sách đơn vị",
                      CREATE_PERIOD: "Tạo kỳ báo cáo",
                      CHANGE_DEADLINE: "Thay đổi thời gian nhập",
                      RESET_PASSWORD: "Đặt lại mật khẩu",
                      UNIT_ACTIVE: "Đổi trạng thái đơn vị",
                      DELETE_UNIT: "Xóa đơn vị",
                      DELETE_PERIOD: "Xóa kỳ báo cáo",
                    } as Record<string, string>
                  )[a.action] || a.action}
                </strong>
                <span>{formatDate(a.createdAt)}</span>
              </summary>
              <pre>{JSON.stringify(a.detail, null, 2)}</pre>
            </details>
          ))}
        </section>
      )}
      {deletingPeriod && (
        <DeletePeriod
          period={deletingPeriod}
          close={() => setDeletingPeriod(null)}
          confirm={(expected, text) => removePeriod(deletingPeriod, expected, text)}
        />
      )}
      {deleting && (
        <DeleteUnit
          unit={deleting}
          close={() => setDeleting(null)}
          confirm={(code) => removeUnit(deleting, code)}
        />
      )}
      {modal === "export-range" && (
        <RangeExport period={period} close={() => setModal("")} notify={notify} />
      )}
      {(modal === "import" || modal === "unit") && (
        <ImportUnits
          manual={modal === "unit"}
          close={() => setModal("")}
          notify={notify}
          onDone={async (creds) => {
            await refresh(data.selectedId);
            setCredentials(creds);
            setModal(creds.length ? "credentials" : "");
          }}
        />
      )}
      {modal === "period" && (
        <NewPeriod
          units={units}
          close={() => setModal("")}
          notify={notify}
          done={async (id) => {
            await refresh(id);
            setModal("");
          }}
        />
      )}
      {modal === "deadline" && period && (
        <Deadline
          period={period}
          assignments={assignments}
          selected={selected}
          close={() => setModal("")}
          notify={notify}
          done={async () => {
            await refresh(period.id);
            setModal("");
          }}
        />
      )}
      {modal === "credentials" && (
        <Modal
          title="Thông tin tài khoản vừa cấp"
          close={() => setModal("")}
          wide
        >
          <div className="alert warning">
            Mật khẩu chỉ hiển thị trong lần cấp này. Hãy tải danh sách trước khi
            đóng.
          </div>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Mã đơn vị</th>
                  <th>Tài khoản</th>
                  <th>Mật khẩu khởi tạo</th>
                </tr>
              </thead>
              <tbody>
                {credentials.map((c) => (
                  <tr key={c.username}>
                    <td>{c.code || "—"}</td>
                    <td>
                      <code>{c.username}</code>
                    </td>
                    <td>
                      <code>{c.password}</code>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="actions end">
            <button
              className="button"
              onClick={() => exportCredentials(credentials)}
            >
              <ArrowDownToLine size={16} />
              Tải danh sách tài khoản
            </button>
          </div>
        </Modal>
      )}
      {modal === "reminder" && (
        <Modal
          title="Danh sách đơn vị cần nhắc"
          close={() => setModal("")}
          wide
        >
          <p>
            {period?.title} ·{" "}
            {assignments.filter((a) => a.report?.status !== "COMPLETE").length}{" "}
            đơn vị chưa nộp đủ.
          </p>
          <textarea
            readOnly
            rows={12}
            value={assignments
              .filter((a) => a.report?.status !== "COMPLETE")
              .map(
                (a) =>
                  `${a.unit.code} — ${a.unit.name}: ${a.report ? `đã gửi tạm ${a.report.completed}/${a.report.required} ô` : "chưa nhận dữ liệu"}; hạn ${formatDate(a.dueAt || period!.dueAt)}${a.report?.reporterName ? `; người nhập ${a.report.reporterName}` : ""}`,
              )
              .join("\n")}
          />
          <div className="actions end">
            <button
              className="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(
                    `Đề nghị các đơn vị hoàn thành ${period?.title}:\n${assignments
                      .filter((a) => a.report?.status !== "COMPLETE")
                      .map(
                        (a) =>
                          `${a.unit.name} — hạn ${formatDate(a.dueAt || period!.dueAt)}`,
                      )
                      .join("\n")}`,
                  );
                  notify("Đã sao chép nội dung nhắc.");
                } catch {
                  notify(
                    "Trình duyệt chưa cho phép sao chép. Bạn có thể chọn nội dung trong ô.",
                  );
                }
              }}
            >
              Sao chép nội dung nhắc
            </button>
          </div>
        </Modal>
      )}
      {modal === "history" && (
        <Modal
          title="Các phiên bản báo cáo đã nhận"
          close={() => setModal("")}
          wide
        >
          {revisions.map((r) => (
            <details className="history-row" key={String(r.id)}>
              <summary>
                v{String(r.version)} ·{" "}
                {r.status === "COMPLETE" ? "Nộp đủ" : "Gửi tạm"} ·{" "}
                {formatDate(String(r.receivedAt))} · {String(r.reporterName)}
              </summary>
              <p>Hạn lúc gửi: {formatDate(String(r.dueAt))}</p>
              {revisionForm ? (
                <ValuesMatrix form={revisionForm} values={r.values as Values} />
              ) : (
                <p className="muted">Biểu cũ, không hiển thị được bảng số liệu.</p>
              )}
              {Object.entries(r.notes as Record<string, string>)
                .filter(([, v]) => v)
                .map(([k, v]) => (
                  <p key={k}>
                    <strong>
                      {k === "highlights"
                        ? "Giải trình số liệu"
                        : k === "difficulties"
                          ? "Khó khăn, kiến nghị"
                          : k}
                      :
                    </strong>{" "}
                    {v}
                  </p>
                ))}
            </details>
          ))}
        </Modal>
      )}
    </>
  );
}
function Status({ value }: { value: string }) {
  return (
    <span
      className={`badge ${value === "ON_TIME" ? "green" : value === "DRAFT" ? "blue" : value === "LATE" || value === "OVERDUE" ? "amber" : "neutral"}`}
    >
      <span className="status-dot" />
      {statusText[value]}
    </span>
  );
}
async function exportCredentials(rows: Credential[]) {
  const ExcelJS = (await import("exceljs")).default;
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet("Tài khoản");
  sheet.addRow(["Mã đơn vị", "Tên đăng nhập", "Mật khẩu khởi tạo"]);
  rows.forEach((r) => sheet.addRow([r.code || "", r.username, r.password]));
  sheet.columns.forEach((c) => (c.width = 32));
  saveBlob(
    new Blob([new Uint8Array(await book.xlsx.writeBuffer())]),
    "credentials-don-vi.xlsx",
  );
}
function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
type PeriodImpact = {
  period: { title: string; kind: string; startAt: string; endAt: string; autoKey: string | null };
  assignments: number;
  complete: number;
  draft: number;
  reports: number;
  revisions: number;
};
/** Hộp xác nhận xóa một kỳ: tải số liệu liên quan; kỳ đã có báo cáo phải gõ XÓA. */
function DeletePeriod({
  period,
  close,
  confirm,
}: {
  period: Period;
  close: () => void;
  confirm: (expectedReports: number, confirmText: string) => Promise<void>;
}) {
  const [info, setInfo] = useState<PeriodImpact | null>(null),
    [text, setText] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    api(`/api/admin/periods?id=${encodeURIComponent(period.id)}`)
      .then(setInfo)
      .catch((e) => setError((e as Error).message));
  }, [period.id]);
  const typed = text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .trim()
    .toUpperCase() === "XOA";
  const ready = !!info && (info.reports === 0 || typed);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!info || !ready || busy) return;
    setBusy(true);
    setError("");
    try {
      await confirm(info.reports, text);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }
  return (
    <Modal title="Xóa kỳ báo cáo" close={() => !busy && close()}>
      <form onSubmit={submit} className="delete-unit delete-period">
        <dl className="delete-facts">
          <div>
            <dt>Kỳ</dt>
            <dd>
              <strong>{period.title}</strong> · {period.kind === "WEEK" ? "kỳ tuần" : "kỳ tháng"}
            </dd>
          </div>
          <div>
            <dt>Khoảng số liệu</dt>
            <dd>
              {formatDate(period.startAt)} — {formatDate(period.endAt)}
            </dd>
          </div>
          <div>
            <dt>Đơn vị được giao</dt>
            <dd>{info ? info.assignments : "…"}</dd>
          </div>
          <div>
            <dt>Báo cáo đã gửi</dt>
            <dd>
              {info
                ? `${info.reports} (${info.complete} nộp đủ, ${info.draft} gửi tạm) · ${info.revisions} lần lưu`
                : "…"}
            </dd>
          </div>
        </dl>
        <p>
          Chỉ xóa kỳ này cùng phân công, báo cáo và lịch sử sửa của kỳ. Các kỳ khác,
          đơn vị và tài khoản giữ nguyên. Không khôi phục được.
        </p>
        {period.autoKey && (
          <p className="muted">
            Kỳ do lịch tự động tạo: sau khi xóa, lịch sẽ không tạo lại kỳ này. Muốn
            có lại thì dùng “Tạo kỳ báo cáo”.
          </p>
        )}
        {info && info.reports > 0 && (
          <div className="delete-warning">
            <p>
              Kỳ này đã có <strong>{info.reports} báo cáo</strong>. Số liệu của các
              báo cáo này sẽ mất khỏi tổng hợp và file Excel. Nên xuất Excel trước khi
              xóa.
            </p>
            <label>
              <span>
                Gõ <strong>XÓA</strong> để xác nhận
              </span>
              <input
                value={text}
                onChange={(e) => setText(e.target.value)}
                autoFocus
                autoComplete="off"
              />
            </label>
          </div>
        )}
        {error && <p className="error-text">{error}</p>}
        <div className="actions end">
          <button
            type="button"
            className="button secondary"
            onClick={close}
            disabled={busy}
          >
            Hủy
          </button>
          <button className="button danger" disabled={!ready || busy}>
            <Trash2 size={15} />
            {busy ? "Đang xóa…" : "Xóa kỳ này"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
function DeleteUnit({
  unit,
  close,
  confirm,
}: {
  unit: Unit;
  close: () => void;
  confirm: (code: string) => Promise<void>;
}) {
  const [code, setCode] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const match = code.trim() === unit.code;
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!match || busy) return;
    setBusy(true);
    setError("");
    try {
      await confirm(code.trim());
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }
  return (
    <Modal title="Xóa đơn vị" close={() => !busy && close()}>
      <form onSubmit={submit} className="delete-unit">
        <p>
          Xóa vĩnh viễn <strong>{unit.name}</strong> ({unit.code}), tài khoản{" "}
          <code>{unit.users?.[0]?.username || "chưa cấp"}</code>, cùng toàn bộ
          báo cáo đã gửi và lịch sử sửa của đơn vị. Không khôi phục được.
        </p>
        <p className="muted">
          Nếu chỉ muốn tạm ngừng, dùng nút khóa đơn vị thay vì xóa. Số liệu
          của đơn vị sẽ không còn trong tổng hợp và file Excel sau khi xóa.
        </p>
        <label>
          <span>
            Gõ lại mã đơn vị <strong>{unit.code}</strong> để xác nhận
          </span>
          <input
            value={code}
            onChange={(e) => setCode(e.target.value)}
            autoFocus
            autoComplete="off"
            autoCapitalize="characters"
          />
        </label>
        {error && <p className="error-text">{error}</p>}
        <div className="actions end">
          <button
            type="button"
            className="button secondary"
            onClick={close}
            disabled={busy}
          >
            Hủy
          </button>
          <button className="button danger" disabled={!match || busy}>
            <Trash2 size={15} />
            {busy ? "Đang xóa…" : "Xóa đơn vị"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
function ImportUnits({
  manual,
  close,
  notify,
  onDone,
}: {
  manual: boolean;
  close: () => void;
  notify: (s: string) => void;
  onDone: (c: Credential[]) => Promise<void>;
}) {
  const [rows, setRows] = useState<UnitRow[]>([]),
    [errors, setErrors] = useState<string[]>([]),
    [busy, setBusy] = useState(false),
    [progress, setProgress] = useState("");
  const [form, setForm] = useState<UnitRow>({
    code: "",
    name: "",
    group: "Đơn vị trực thuộc",
    parentCode: "",
    username: "",
    password: "",
    scope: "DIRECT",
    tier: "COMMUNE",
  });
  const picker = useRef<HTMLInputElement>(null);
  async function template() {
    const ExcelJS = (await import("exceljs")).default;
    const book = new ExcelJS.Workbook(),
      sheet = book.addWorksheet("Đơn vị");
    sheet.addRow(unitHeaders);
    sheet.addRow(["DV001", "Đơn vị mẫu", "donvimau", "donvimau@matkhau1"]);
    sheet.getRow(1).font = { bold: true };
    sheet.columns.forEach((c) => (c.width = 28));
    saveBlob(
      new Blob([new Uint8Array(await book.xlsx.writeBuffer())]),
      "mau-danh-sach-don-vi.xlsx",
    );
  }
  async function read(file?: File) {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024)
      return notify("Chọn file Excel dưới 5 MB.");
    setBusy(true);
    try {
      const ExcelJS = (await import("exceljs")).default;
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(await file.arrayBuffer());
      const sheet = wb.worksheets[0];
      if (!sheet || sheet.rowCount > 2001)
        throw new Error("File cần 1–2.000 dòng dữ liệu.");
      const expected = unitHeaders;
      if (
        !expected.every(
          (v, i) =>
            sheet
              .getRow(1)
              .getCell(i + 1)
              .text.trim() === v,
        )
      )
        throw new Error("Tiêu đề chưa đúng. Hãy dùng file mẫu.");
      const parsed: UnitRow[] = [],
        issues: string[] = [],
        codes = new Set<string>(),
        usernames = new Set<string>();
      sheet.eachRow((row, index) => {
        if (index === 1) return;
        const cells = expected.map((_, i) => row.getCell(i + 1));
        if (cells.some((c) => c.type === ExcelJS.ValueType.Formula)) {
          issues.push(`Dòng ${index}: không dùng công thức.`);
          return;
        }
        const vals = cells.map((c) => c.text.trim());
        if (!vals.some(Boolean)) return;
        const value = {
          code: vals[0],
          name: vals[1],
          username: vals[2],
          password: vals[3],
        };
        const result = unitRowSchema.safeParse(value);
        if (!result.success) {
          issues.push(`Dòng ${index}: ${result.error.issues[0].message}`);
          return;
        }
        const username = result.data.username || autoUsername(result.data);
        if (codes.has(value.code) || usernames.has(username)) {
          issues.push(`Dòng ${index}: trùng mã đơn vị hoặc tên đăng nhập.`);
          return;
        }
        codes.add(value.code);
        usernames.add(username);
        parsed.push(result.data);
      });
      setRows(parsed);
      setErrors(issues);
      if (!parsed.length && !issues.length)
        notify("File không có dòng dữ liệu.");
    } catch (e) {
      setRows([]);
      notify((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function submit(e?: React.FormEvent) {
    e?.preventDefault();
    let values = rows;
    if (manual) {
      const result = unitRowSchema.safeParse(form);
      if (!result.success) return notify(result.error.issues[0].message);
      values = [result.data];
    }
    if (!values.length || errors.length) return;
    setBusy(true);
    const credentials: Credential[] = [];
    // Parent records are imported first; API validates cycles and unknown parents again.
    const ordered: UnitRow[] = [],
      remaining = [...values],
      inFile = new Set(values.map((v) => v.code));
    while (remaining.length) {
      const index = remaining.findIndex(
        (r) =>
          !r.parentCode ||
          !inFile.has(r.parentCode) ||
          ordered.some((o) => o.code === r.parentCode),
      );
      if (index < 0) {
        setBusy(false);
        return notify("Quan hệ cấp trên có vòng lặp trong file.");
      }
      ordered.push(...remaining.splice(index, 1));
    }
    try {
      for (let i = 0; i < ordered.length; i += 20) {
        setProgress(
          `Đang xử lý ${i + 1}–${Math.min(i + 20, ordered.length)}/${ordered.length} đơn vị`,
        );
        const result = await api("/api/admin/units", {
          rows: ordered.slice(i, i + 20),
          batchId: crypto.randomUUID(),
        });
        credentials.push(...result.credentials);
      }
      notify(
        `Đã xử lý ${values.length} đơn vị. ${credentials.length} tài khoản mới được cấp.`,
      );
      await onDone(credentials);
    } catch (e) {
      if (credentials.length) {
        await exportCredentials(credentials);
      }
      notify(
        `${(e as Error).message} Các lô thành công đã được giữ. Nếu mất phản hồi của lô, kiểm tra danh sách và đặt lại mật khẩu tài khoản chưa nhận được.`,
      );
    } finally {
      setBusy(false);
      setProgress("");
    }
  }
  return (
    <Modal
      title={
        manual ? "Thêm hoặc cập nhật đơn vị" : "Nhập danh sách đơn vị từ Excel"
      }
      close={() => {
        if (!busy) close();
      }}
      wide={!manual}
    >
      {manual ? (
        <form onSubmit={submit}>
          <div className="form-grid">
            <label>
              Mã đơn vị
              <input
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value })}
                required
              />
            </label>
            <label>
              Tên đơn vị
              <input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                required
              />
            </label>
            <label>
              Cấp đơn vị
              <select
                value={form.tier}
                onChange={(e) =>
                  setForm({ ...form, tier: e.target.value as UnitRow["tier"] })
                }
              >
                <option value="COMMUNE">Xã phường · báo cáo tháng</option>
                <option value="DEPARTMENT">Cấp phòng · báo cáo tuần</option>
              </select>
            </label>
            <label>
              Tài khoản
              <input
                value={form.username}
                onChange={(e) => setForm({ ...form, username: e.target.value })}
                placeholder="Để trống: tự sinh từ tên và mã"
                autoCapitalize="none"
                autoComplete="off"
              />
            </label>
            <label>
              Mật khẩu
              <input
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                placeholder="Để trống: tự sinh mật khẩu ngẫu nhiên"
                autoCapitalize="none"
                autoComplete="new-password"
              />
            </label>
          </div>
          <p className="muted">
            Đơn vị đăng nhập lần đầu sẽ phải đổi mật khẩu. Nếu mã đã tồn tại,
            chỉ cập nhật tên và cấp đơn vị, giữ tài khoản và mật khẩu cũ. Đổi
            cấp thì đơn vị được giao lại các kỳ tự động sắp tới theo cấp mới.
          </p>
          <div className="actions end">
            <button className="button" disabled={busy}>
              {busy ? "Đang lưu…" : "Lưu đơn vị và cấp tài khoản"}
            </button>
          </div>
        </form>
      ) : (
        <>
          <p>
            File mẫu gồm 4 cột: <strong>Mã đơn vị, Tên đơn vị, Tài khoản, Mật
            khẩu</strong>. Để trống tài khoản hoặc mật khẩu thì hệ thống tự
            sinh. Đơn vị đã có (trùng mã) chỉ được cập nhật tên, giữ tài khoản
            cũ.
          </p>
          <div
            className="upload-zone"
            onClick={() => !busy && picker.current?.click()}
          >
            <FileSpreadsheet size={38} />
            <strong>Chọn file danh sách đơn vị</strong>
            <span>Định dạng .xlsx · tối đa 5 MB, 2.000 dòng</span>
            <input
              hidden
              ref={picker}
              type="file"
              accept=".xlsx"
              onChange={(e) => {
                void read(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </div>
          <button className="text-button" onClick={template}>
            <ArrowDownToLine size={15} />
            Tải file Excel mẫu
          </button>
          {errors.length > 0 && (
            <div className="alert warning">
              <div>
                <strong>{errors.length} lỗi cần sửa trước khi nhập</strong>
                {errors.slice(0, 15).map((e) => (
                  <p key={e}>{e}</p>
                ))}
              </div>
            </div>
          )}
          {!!rows.length && (
            <div className="import-preview table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Mã</th>
                    <th>Tên đơn vị</th>
                    <th>Tài khoản</th>
                    <th>Mật khẩu</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.slice(0, 50).map((r) => (
                    <tr key={r.code}>
                      <td>{r.code}</td>
                      <td>{r.name}</td>
                      <td>{r.username || autoUsername(r)}</td>
                      <td className="muted">
                        {r.password ? "Theo file" : "Tự sinh"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="actions end">
            <span className="muted">
              {progress ||
                `${rows.length} dòng hợp lệ${rows.length > 50 ? " · xem trước 50 dòng" : ""}`}
            </span>
            <button
              className="button"
              disabled={busy || !rows.length || !!errors.length}
              onClick={() => submit()}
            >
              {busy ? "Đang xử lý…" : "Xác nhận nhập và cấp tài khoản"}
            </button>
          </div>
        </>
      )}
    </Modal>
  );
}
function localValue(date: Date) {
  return new Date(date.getTime() + 7 * 3600000).toISOString().slice(0, 16);
}
function iso(value: string) {
  return new Date(`${value}:00+07:00`).toISOString();
}
function NewPeriod({
  units,
  close,
  notify,
  done,
}: {
  units: Unit[];
  close: () => void;
  notify: (s: string) => void;
  done: (id: string) => Promise<void>;
}) {
  const now = new Date();
  const tierOf = (kind: string) => (kind === "WEEK" ? "DEPARTMENT" : "COMMUNE");
  const eligible = (kind: string) =>
    units.filter((u) => u.active && (u.tier || "COMMUNE") === tierOf(kind));
  // Mặc định kỳ tháng là tháng trước; kỳ tuần là tuần thứ Bảy → thứ Sáu gần nhất.
  const defaults = (kind: "MONTH" | "WEEK") => {
    if (kind === "WEEK") {
      const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59);
      end.setDate(end.getDate() - ((end.getDay() - 5 + 7) % 7));
      const start = new Date(end.getFullYear(), end.getMonth(), end.getDate() - 6);
      return {
        title: `Báo cáo tuần ${start.getDate()}/${start.getMonth() + 1}–${end.getDate()}/${end.getMonth() + 1}/${end.getFullYear()}`,
        startAt: localValue(start),
        endAt: localValue(end),
      };
    }
    const monthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const monthEnd = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59);
    return {
      title: `Báo cáo tháng ${monthStart.getMonth() + 1}/${monthStart.getFullYear()}`,
      startAt: localValue(monthStart),
      endAt: localValue(monthEnd),
    };
  };
  const [busy, setBusy] = useState(false),
    [ids, setIds] = useState(eligible("MONTH").map((u) => u.id));
  const [form, setForm] = useState({
    ...defaults("MONTH"),
    kind: "MONTH" as "MONTH" | "WEEK",
    opensAt: localValue(now),
    dueAt: localValue(new Date(now.getTime() + 2 * 86400000)),
    closesAt: localValue(new Date(now.getTime() + 3 * 86400000)),
  });
  const pool = eligible(form.kind);
  const repeat = 1;
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!ids.length) return notify("Chọn ít nhất một đơn vị.");
    setBusy(true);
    let last = "";
    let created = 0;
    try {
      for (let i = 0; i < repeat; i++) {
        const shifted = (value: string) =>
          new Date(
            new Date(iso(value)).getTime() + i * 7 * 86400000,
          ).toISOString();
        const result = await api("/api/admin/periods", {
          ...form,
          title: repeat > 1 ? `${form.title} · ${i + 1}` : form.title,
          startAt: shifted(form.startAt),
          endAt: shifted(form.endAt),
          opensAt: shifted(form.opensAt),
          dueAt: shifted(form.dueAt),
          closesAt: shifted(form.closesAt),
          unitIds: ids,
        });
        last = result.period.id;
        created++;
      }
      notify(`Đã tạo ${created} kỳ báo cáo.`);
      await done(last);
    } catch (e) {
      notify(
        `${(e as Error).message}${created ? ` Đã tạo ${created} kỳ thành công; hãy kiểm tra trước khi tạo tiếp.` : ""}`,
      );
      if (created) await done(last);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title="Tạo kỳ báo cáo" close={() => !busy && close()} wide>
      <form onSubmit={submit}>
        <div className="form-grid">
          <label>
            Loại kỳ
            <select
              value={form.kind}
              onChange={(e) => {
                const kind = e.target.value as "MONTH" | "WEEK";
                setForm({ ...form, ...defaults(kind), kind });
                setIds(eligible(kind).map((u) => u.id));
              }}
            >
              <option value="MONTH">Kỳ tháng · giao xã phường</option>
              <option value="WEEK">Kỳ tuần · giao cấp phòng</option>
            </select>
          </label>
          <label>
            Tên kỳ báo cáo
            <input
              required
              value={form.title}
              placeholder="Ví dụ: Báo cáo tháng 12/2026"
              onChange={(e) => setForm({ ...form, title: e.target.value })}
            />
          </label>
          {(
            [
              { key: "startAt", label: "Bắt đầu khoảng số liệu" },
              { key: "endAt", label: "Kết thúc khoảng số liệu" },
              { key: "opensAt", label: "Mở cổng nhập" },
              { key: "dueAt", label: "Hạn nộp đúng giờ" },
              { key: "closesAt", label: "Khóa nhận báo cáo" },
            ] as const
          ).map((f) => (
            <label key={f.key}>
              {f.label}
              <input
                type="datetime-local"
                required
                value={form[f.key]}
                onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
              />
            </label>
          ))}
        </div>
        <div className="section-title">
          <h3>Đơn vị được giao ({ids.length})</h3>
          <button
            type="button"
            className="text-button"
            onClick={() =>
              setIds(ids.length === pool.length ? [] : pool.map((u) => u.id))
            }
          >
            Chọn / bỏ tất cả
          </button>
        </div>
        <div className="unit-checks">
          {pool
            .map((u) => (
              <label className="check-row" key={u.id}>
                <input
                  type="checkbox"
                  checked={ids.includes(u.id)}
                  onChange={(e) =>
                    setIds(
                      e.target.checked
                        ? [...ids, u.id]
                        : ids.filter((id) => id !== u.id),
                    )
                  }
                />
                {u.code} · {u.name}
              </label>
            ))}
          {!pool.length && (
            <p>
              Chưa có đơn vị {form.kind === "WEEK" ? "cấp phòng" : "xã phường"} đang
              hoạt động. Hãy tạo đơn vị trước khi tạo kỳ.
            </p>
          )}
        </div>
        <p className="muted">
          Thời gian theo giờ Việt Nam. Sau hạn đúng giờ và trước khóa vẫn nhận,
          đánh dấu nộp muộn.
        </p>
        <div className="actions end">
          <button className="button" disabled={busy || !ids.length}>
            {busy ? "Đang tạo…" : "Tạo kỳ và giao báo cáo"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
function Deadline({
  period,
  assignments,
  selected,
  close,
  notify,
  done,
}: {
  period: Period;
  assignments: Assignment[];
  selected: string[];
  close: () => void;
  notify: (s: string) => void;
  done: () => Promise<void>;
}) {
  const [scope, setScope] = useState(selected.length ? "selected" : "all"),
    [ids, setIds] = useState(selected),
    [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    startAt: localValue(new Date(period.startAt)),
    endAt: localValue(new Date(period.endAt)),
    opensAt: localValue(new Date(period.opensAt)),
    dueAt: localValue(new Date(period.dueAt)),
    closesAt: localValue(new Date(period.closesAt)),
    reason: "",
  });
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (scope === "selected" && !ids.length)
      return notify("Chọn ít nhất một đơn vị.");
    setBusy(true);
    try {
      await api("/api/admin/deadlines", {
        periodId: period.id,
        unitIds: scope === "selected" ? ids : [],
        ...(scope === "all"
          ? {
              startAt: iso(form.startAt),
              endAt: iso(form.endAt),
              opensAt: iso(form.opensAt),
            }
          : {}),
        dueAt: iso(form.dueAt),
        closesAt: iso(form.closesAt),
        reason: form.reason,
      });
      notify("Đã cập nhật thời gian và lưu lịch sử.");
      await done();
    } catch (e) {
      notify((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title="Điều chỉnh thời gian kỳ báo cáo"
      close={() => !busy && close()}
      wide
    >
      <p>{period.title}</p>
      <form onSubmit={submit}>
        <label>
          Phạm vi áp dụng
          <select value={scope} onChange={(e) => setScope(e.target.value)}>
            <option value="all">Thời gian chung của toàn kỳ</option>
            <option value="selected">Hạn riêng cho các đơn vị được chọn</option>
          </select>
        </label>
        {scope === "selected" && (
          <div className="unit-checks">
            {assignments.map((a) => (
              <label className="check-row" key={a.unitId}>
                <input
                  type="checkbox"
                  checked={ids.includes(a.unitId)}
                  onChange={(e) =>
                    setIds(
                      e.target.checked
                        ? [...ids, a.unitId]
                        : ids.filter((id) => id !== a.unitId),
                    )
                  }
                />
                {a.unit.code} · {a.unit.name}
              </label>
            ))}
          </div>
        )}
        <div className="form-grid">
          {(
            [
              { key: "startAt", label: "Bắt đầu khoảng số liệu" },
              { key: "endAt", label: "Kết thúc khoảng số liệu" },
              { key: "opensAt", label: "Mở cổng nhập" },
              { key: "dueAt", label: "Hạn nộp đúng giờ" },
              { key: "closesAt", label: "Khóa nhận" },
            ] as const
          )
            .filter(
              (f) =>
                scope === "all" ||
                !["startAt", "endAt", "opensAt"].includes(f.key),
            )
            .map((f) => (
              <label key={f.key}>
                {f.label}
                <input
                  type="datetime-local"
                  required
                  value={form[f.key]}
                  onChange={(e) =>
                    setForm({ ...form, [f.key]: e.target.value })
                  }
                />
              </label>
            ))}
        </div>
        <label>
          Lý do thay đổi
          <textarea
            minLength={5}
            required
            maxLength={1000}
            rows={3}
            value={form.reason}
            onChange={(e) => setForm({ ...form, reason: e.target.value })}
            placeholder="Ví dụ: Gia hạn bổ sung số liệu theo yêu cầu…"
          />
        </label>
        <p className="muted">
          Đổi thời gian chung giữ nguyên hạn riêng đã cấp. Biên nhận cũ vẫn giữ
          hạn áp dụng tại lúc nhận.
        </p>
        <div className="actions end">
          <button className="button" disabled={busy}>
            {busy ? "Đang lưu…" : "Lưu điều chỉnh"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
