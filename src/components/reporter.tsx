"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  CloudUpload,
  Save,
  Send,
  AlertCircle,
  AlertTriangle,
  History,
  Lock,
  RotateCw,
  Table2,
} from "lucide-react";
import {
  draftImportSchema,
  formatDate,
  formatDay,
  formatMoneyShort,
  formatNumber,
  formatRate,
  kinds,
  reportSchema,
} from "@/lib/forms";
import {
  canonicalValues,
  cellKey,
  defaultForm,
  formOfPeriod,
  initialValues,
  inputCells,
  inspectValues,
  isMoneyRow,
  isRatio,
  roleRow,
  roleValue,
  rowById,
  valueOf,
  vehicles,
  type FormDef,
  type FormRow,
  type FormSection,
  type Values,
  type VehicleId,
} from "@/lib/form-def";
import {
  NumberInput,
  ValuesMatrix,
  VehicleIcon,
  formatRowValue,
  moneyWords,
} from "./vehicle-report";
import { api, downloadJson, loadDraft, saveDraft } from "@/lib/client";
import { withRetry } from "@/lib/retry";
import type { Assignment, Bootstrap } from "@/lib/types";
import { Modal } from "./portal";
import UnitDashboard from "./unit-dashboard";
type Draft = {
  values: Values;
  notes: { highlights: string; difficulties: string; progress: string };
  reporterName: string;
  version: number;
  updatedAt?: string;
  pending?: { signature: string; key: string };
  formVersion: number;
  unitId: string;
  periodId: string;
};
export default function Reporter({
  data,
  tab,
  setTab,
  refresh,
  notify,
}: {
  data: Bootstrap;
  tab: string;
  setTab: (v: string) => void;
  refresh: () => Promise<void>;
  notify: (v: string) => void;
}) {
  const [selected, setSelected] = useState<string | null>(null),
    [viewId, setViewId] = useState<string | null>(null),
    [filter, setFilter] = useState<PeriodFilter>("todo");
  const assignments = data.assignments || [];
  const active = assignments.find((a) => a.id === selected);
  if (tab === "stats")
    return (
      <UnitDashboard
        key={viewId ?? "latest"}
        data={data}
        initialId={viewId}
        refresh={refresh}
      />
    );
  if (active && tab === "reports")
    return (
      <Entry
        key={`${active.id}:${data.me.id}`}
        assignment={active}
        data={data}
        back={() => setSelected(null)}
        refresh={refresh}
        notify={notify}
      />
    );
  const now = Date.now();
  const rows = assignments.map((a) => {
    const p = a.period;
    const due = a.dueAt || p.dueAt,
      closes = a.closesAt || p.closesAt;
    const notYet = now < new Date(p.opensAt).getTime(),
      closed = now > new Date(closes).getTime();
    const open = !notYet && !closed;
    const done = a.report?.status === "COMPLETE";
    const draft = !!a.report && !done;
    return {
      a,
      due,
      closes,
      notYet,
      closed,
      open,
      done,
      draft,
      overdue: open && !done && now > new Date(due).getTime(),
    };
  });
  type Row = (typeof rows)[number];
  const groups: Record<
    PeriodFilter,
    { label: string; short: string; test: (r: Row) => boolean; empty: string }
  > = {
    todo: {
      label: "Cần nhập",
      short: "Cần nhập",
      test: (r) => r.open && !r.done,
      empty: "Không có kỳ nào đang mở cần nhập.",
    },
    draft: {
      label: "Đã nhập, chưa nộp đủ",
      short: "Đã nhập",
      test: (r) => r.draft,
      empty: "Chưa có kỳ nào gửi tạm.",
    },
    done: {
      label: "Đã nộp",
      short: "Đã nộp",
      test: (r) => r.done,
      empty: "Chưa có kỳ nào nộp đủ.",
    },
    all: {
      label: "Tất cả",
      short: "Tất cả",
      test: () => true,
      empty: "Chưa có kỳ được giao.",
    },
  };
  const shown = rows.filter(groups[filter].test);
  if (filter === "todo")
    shown.sort((x, y) => new Date(x.due).getTime() - new Date(y.due).getTime());
  function openRow(r: Row) {
    const p = r.a.period;
    if (r.open) {
      setSelected(r.a.id);
      setTab("reports");
    } else if (r.closed && r.a.report) {
      setViewId(r.a.id);
      setTab("stats");
      window.scrollTo({ top: 0 });
    } else
      notify(
        r.notYet
          ? `Kỳ "${p.title}" chưa mở. Cổng nhập mở lúc ${formatDate(p.opensAt)}.`
          : `Kỳ "${p.title}" đã khóa nhận báo cáo từ ${formatDate(r.closes)}. Liên hệ quản trị viên nếu cần gia hạn.`,
      );
  }
  return (
    <>
      <div className="page-heading compact">
        <div>
          <div className="eyebrow">
            {data.me.unit?.code} · KHÔNG GIAN ĐƠN VỊ
          </div>
          <h1>
            {tab === "dashboard"
              ? "Báo cáo của đơn vị"
              : "Chọn kỳ để nhập báo cáo"}
          </h1>
          <p>{data.me.unit?.name}</p>
        </div>
        <button className="button secondary small" onClick={() => refresh()}>
          <RotateCw size={15} />
          Làm mới
        </button>
      </div>
      <div className="pf-tabs" role="tablist" aria-label="Lọc kỳ báo cáo">
        {(Object.keys(groups) as PeriodFilter[]).map((k) => {
          const n = rows.filter(groups[k].test).length;
          return (
            <button
              key={k}
              role="tab"
              aria-selected={filter === k}
              className={`pf-tab ${k} ${filter === k ? "selected" : ""}`}
              onClick={() => setFilter(k)}
            >
              <span className="pf-label">
                <span className="wide">{groups[k].label}</span>
                <span className="narrow">{groups[k].short}</span>
              </span>
              <b>{n}</b>
            </button>
          );
        })}
      </div>
      {!shown.length ? (
        <div className="pf-empty">
          <ClipboardList size={20} />
          <span>{groups[filter].empty}</span>
          {filter !== "all" && rows.length > 0 && (
            <button
              className="button secondary small"
              onClick={() => setFilter("all")}
            >
              Hiện tất cả {rows.length} kỳ
            </button>
          )}
        </div>
      ) : (
        <div className="pf-list card">
          {shown.map((r) => {
            const a = r.a,
              p = a.period;
            const state = r.done
              ? ["green", "Đã nộp đủ"]
              : r.draft
                ? ["amber", r.open ? "Gửi tạm" : "Gửi tạm · đã khóa"]
                : r.open
                  ? ["blue", "Chưa nhập"]
                  : r.notYet
                    ? ["neutral", "Chưa mở"]
                    : ["neutral", "Đã khóa"];
            const action = r.open
              ? r.a.report
                ? "Cập nhật"
                : "Nhập báo cáo"
              : r.closed && a.report
                ? "Xem số liệu"
                : r.notYet
                  ? "Chưa mở"
                  : "Đã khóa";
            const locked = !r.open && !(r.closed && a.report);
            return (
              <div
                className={`pf-row ${state[0]} ${locked ? "is-locked" : ""}`}
                key={a.id}
              >
                <span className={`pf-dot ${state[0]}`} aria-hidden />
                <div className="pf-main">
                  <strong>{p.title}</strong>
                  <span className="pf-meta">
                    Số liệu {formatDay(p.startAt)} – {formatDay(p.endAt)}
                    <span className="sep">·</span>
                    {r.notYet ? (
                      <>Mở lúc {formatDate(p.opensAt)}</>
                    ) : (
                      <span className={r.overdue ? "pf-late" : ""}>
                        Hạn {formatDate(r.due)}
                        {r.overdue ? " · quá hạn" : ""}
                      </span>
                    )}
                  </span>
                </div>
                <div className="pf-status">
                  <span className={`badge ${state[0]}`}>{state[1]}</span>
                  {a.report && (
                    <span className="pf-progress" title="Số ô máy chủ đã nhận">
                      <span className="progress-track">
                        <span
                          style={{
                            width: `${(a.report.completed / Math.max(1, a.report.required)) * 100}%`,
                          }}
                        />
                      </span>
                      {a.report.completed}/{a.report.required} · v
                      {a.report.version}
                    </span>
                  )}
                </div>
                <button
                  className={`button small ${r.open ? "" : "secondary"} ${locked ? "locked" : ""}`}
                  aria-disabled={locked || undefined}
                  onClick={() => openRow(r)}
                >
                  {locked ? <Lock size={14} /> : null}
                  {action}
                  {!locked && <ArrowRight size={14} />}
                </button>
              </div>
            );
          })}
        </div>
      )}
      <p className="pf-note">
        <Save size={14} />
        Bản nháp lưu trên thiết bị; báo cáo chỉ được ghi nhận khi có biên nhận
        sau khi gửi.
      </p>
    </>
  );
}
type PeriodFilter = "todo" | "draft" | "done" | "all";
function Entry({
  assignment: a,
  data,
  back,
  refresh,
  notify,
}: {
  assignment: Assignment;
  data: Bootstrap;
  back: () => void;
  refresh: () => Promise<void>;
  notify: (v: string) => void;
}) {
  const p = a.period;
  const parsedForm = useMemo(() => formOfPeriod(p), [p]);
  const form = parsedForm ?? defaultForm;
  const formVersion = p.formVersion;
  const key = `${data.me.id}:${a.unitId}:${p.id}:v${formVersion}`;
  function initial(): Draft {
    return {
      values: initialValues(form, a.report?.values || {}),
      notes: {
        highlights: "",
        difficulties: "",
        progress: "",
        ...a.report?.notes,
      },
      reporterName: a.report?.reporterName || "",
      version: a.report?.version || 0,
      formVersion,
      unitId: a.unitId,
      periodId: p.id,
    };
  }
  const [draft, setDraft] = useState<Draft>(initial),
    [ready, setReady] = useState(false),
    [saving, setSaving] = useState(""),
    [vehicle, setVehicle] = useState<VehicleId>("oto"),
    [review, setReview] = useState(false),
    [busy, setBusy] = useState(false),
    [receipt, setReceipt] = useState<{
      id: string;
      version: number;
      receivedAt: string;
      status: string;
    } | null>(null),
    [showHistory, setShowHistory] = useState(false),
    [history, setHistory] = useState<Record<string, unknown>[]>([]),
    [historyForm, setHistoryForm] = useState<FormDef | null>(null),
    [conflict, setConflict] = useState(false);
  const latest = useRef(draft),
    importer = useRef<HTMLInputElement>(null),
    focusNext = useRef<{ vehicle: VehicleId; id: string } | null>(null);
  useEffect(() => {
    let alive = true;
    loadDraft<Draft>(key)
      .then((saved) => {
        if (!alive) return;
        if (
          saved &&
          saved.formVersion === formVersion &&
          saved.unitId === a.unitId &&
          saved.periodId === p.id
        ) {
          // Bản nháp cũ trên máy có thể còn số điện thoại: bỏ đi.
          const { reporterPhone: _phone, ...rest } = saved as Draft & {
            reporterPhone?: string;
          };
          void _phone;
          setDraft({ ...rest, values: initialValues(form, rest.values) });
          if (saved.version !== (a.report?.version || 0)) setConflict(true);
        }
        setReady(true);
      })
      .catch(() => {
        if (alive) {
          setReady(true);
          notify(
            "Trình duyệt không cho lưu nháp. Hãy tải bản nháp ra file để dự phòng.",
          );
        }
      });
    return () => {
      alive = false;
    };
  }, [key, a.unitId, p.id, a.report?.version, notify, form, formVersion]);
  useEffect(() => {
    latest.current = draft;
    if (!ready) return;
    setSaving("Đang lưu nháp…");
    const timer = setTimeout(() => {
      saveDraft(key, { ...draft, updatedAt: new Date().toISOString() })
        .then(() => setSaving("Đã lưu trên thiết bị"))
        .catch(() => setSaving("Chưa lưu được · hãy tải nháp"));
    }, 600);
    return () => clearTimeout(timer);
  }, [draft, ready, key]);
  useEffect(() => {
    if (!ready) return;
    const flush = () => {
      void saveDraft(key, latest.current);
    };
    const warn = (e: BeforeUnloadEvent) => {
      if (saving === "Đang lưu nháp…") {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    document.addEventListener("visibilitychange", flush);
    window.addEventListener("beforeunload", warn);
    return () => {
      document.removeEventListener("visibilitychange", flush);
      window.removeEventListener("beforeunload", warn);
      void saveDraft(key, latest.current);
    };
  }, [key, ready, saving]);
  useEffect(() => {
    // Trên điện thoại, sau khi chuyển loại xe thì đặt con trỏ vào ô đích.
    if (focusNext.current?.vehicle === vehicle) {
      const target = document.getElementById(focusNext.current.id);
      focusNext.current = null;
      target?.focus();
      target?.scrollIntoView({ block: "center", behavior: "smooth" });
    }
  }, [vehicle]);
  const check = inspectValues(form, canonicalValues(form, draft.values));
  const problems = { ...check.warnings, ...check.ruleErrors, ...check.errors };
  const issues = Object.entries(problems).map(([k, message]) => {
    const where = describeKey(form, k);
    return {
      key: k,
      vehicle: where.vehicle,
      label: where.label,
      message,
      error: !!(check.errors[k] || check.ruleErrors[k]),
    };
  });
  const ruleErrorCount = Object.keys(check.ruleErrors).length;
  const change = (patch: Partial<Draft>) => {
    setDraft((d) => ({ ...d, ...patch, pending: undefined }));
    setReceipt(null);
  };
  const setValue = (k: string, value: number | null) => {
    setReceipt(null);
    setDraft((d) => ({
      ...d,
      values: { ...d.values, [k]: value },
      pending: undefined,
    }));
  };
  /**
   * Di chuyển bằng Enter/Tab theo thứ tự nhập: hết các chỉ tiêu của một loại
   * xe rồi mới sang loại xe kế tiếp. Trả về false khi không còn ô để đi (Tab
   * khi đó giữ hành vi mặc định của trình duyệt).
   */
  const onEnter = (input: HTMLInputElement, back = false) => {
    const inputs = Array.from(
      document.querySelectorAll<HTMLInputElement>(
        ".ent-table [data-entry-input]",
      ),
    ).sort((x, y) => Number(x.dataset.order) - Number(y.dataset.order));
    const next = inputs[inputs.indexOf(input) + (back ? -1 : 1)];
    if (!next) return false;
    const nextVehicle = next.dataset.vehicle as VehicleId | "unit";
    if (nextVehicle === "unit") {
      next.focus();
      next.scrollIntoView({ block: "nearest", behavior: "smooth" });
      return true;
    }
    if (nextVehicle !== vehicle) setVehicle(nextVehicle);
    if (next.offsetParent === null) {
      // Trên điện thoại chỉ hiện một loại xe: chuyển loại xe rồi đặt con trỏ.
      focusNext.current = { vehicle: nextVehicle, id: next.id };
      return true;
    }
    next.focus();
    next.scrollIntoView({ block: "nearest", behavior: "smooth" });
    return true;
  };
  const vehicleStatus = (id: VehicleId) => stateOf(form, draft.values, check, id);
  // Kiểm tra trước thông tin người nhập để báo lỗi cụ thể thay vì lỗi chung.
  const contactProblems = [
    draft.reporterName.trim().length < 2 ? "Nhập họ tên người nhập." : "",
  ].filter(Boolean);
  async function importDraft(file?: File) {
    if (!file) return;
    if (file.size > 256 * 1024) return notify("File nháp quá lớn.");
    try {
      const value = JSON.parse(await file.text());
      if (
        value.unitId !== a.unitId ||
        value.periodId !== p.id ||
        value.formVersion !== formVersion
      )
        throw new Error("File không thuộc đơn vị, kỳ hoặc phiên bản biểu này.");
      const parsed = draftImportSchema.parse(value);
      change({
        ...parsed,
        values: initialValues(form, parsed.values),
        unitId: a.unitId,
        pending: undefined,
      });
      notify("Đã khôi phục bản nháp. Hãy rà soát trước khi gửi.");
    } catch (e) {
      notify((e as Error).message);
    }
  }
  async function submit(intent: "DRAFT" | "COMPLETE") {
    if (busy) return;
    setBusy(true);
    try {
      const payload = {
        periodId: p.id,
        formVersion,
        version: draft.version,
        intent,
        values: canonicalValues(form, draft.values),
        notes: draft.notes,
        reporterName: draft.reporterName,
      };
      const signature = JSON.stringify(payload);
      const idempotencyKey =
        draft.pending?.signature === signature
          ? draft.pending.key
          : crypto.randomUUID();
      const pendingDraft = {
        ...draft,
        pending: { signature, key: idempotencyKey },
      };
      await saveDraft(key, pendingDraft);
      setDraft(pendingDraft);
      reportSchema.parse({ ...payload, idempotencyKey });
      const result = await withRetry(() =>
        api("/api/reports", { ...payload, idempotencyKey }),
      );
      const saved = {
        ...pendingDraft,
        version: result.receipt.version,
        pending: undefined,
      };
      await saveDraft(key, saved);
      setDraft(saved);
      setReceipt(result.receipt);
      setConflict(false);
      setReview(false);
      notify(
        intent === "COMPLETE"
          ? "Máy chủ đã nhận báo cáo đầy đủ."
          : "Máy chủ đã nhận bản gửi tạm. Báo cáo chưa được tính là nộp đủ.",
      );
    } catch (e) {
      if ((e as { status?: number }).status === 409) setConflict(true);
      notify(submitError(e));
    } finally {
      setBusy(false);
    }
  }
  async function loadServer() {
    try {
      const fresh = await api("/api/bootstrap");
      const server = fresh.assignments.find(
        (x: Assignment) => x.id === a.id,
      )?.report;
      downloadJson(`nhap-truoc-doi-chieu-${p.id}.json`, draft);
      if (server) {
        const next = {
          ...initial(),
          values: initialValues(form, server.values),
          notes: { ...initial().notes, ...server.notes },
          reporterName: server.reporterName,
          version: server.version,
        };
        await saveDraft(key, next);
        setDraft(next);
      } else {
        setDraft(initial());
      }
      setConflict(false);
      notify(
        "Đã mở bản máy chủ. Bản nháp trước đó được tải xuống để bạn đối chiếu.",
      );
    } catch (e) {
      notify((e as Error).message);
    }
  }
  async function getHistory() {
    setShowHistory(true);
    if (!a.report?.id) return;
    try {
      const result = await api(`/api/admin/history?reportId=${a.report.id}`);
      setHistory(result.revisions);
      if (result.form) setHistoryForm(result.form);
    } catch (e) {
      notify((e as Error).message);
    }
  }
  if (!parsedForm)
    return (
      <div className="empty">
        Kỳ này dùng biểu cũ không còn nhập được. Hãy liên hệ quản trị viên.
      </div>
    );
  if (!ready) return <div className="empty">Đang khôi phục bản nháp…</div>;
  const warningCount = Object.keys(check.warnings).length;
  return (
    <>
      <button
        className="back-link"
        onClick={async () => {
          await saveDraft(key, draft);
          await refresh();
          back();
        }}
      >
        <ArrowLeft size={16} />
        Các kỳ báo cáo
      </button>
      <div className="page-heading">
        <div>
          <div className="eyebrow">
            BÁO CÁO {kinds[p.kind].toUpperCase()} · ĐĂNG KÝ XE
          </div>
          <h1>{p.title}</h1>
          <p>
            {data.me.unit?.name}{" "}
            <span className="muted">
              · Số liệu {formatDay(p.startAt)} — {formatDay(p.endAt)} · Hạn nộp{" "}
              {formatDate(a.dueAt || p.dueAt)}
            </span>
          </p>
        </div>
        <div className="actions">
          <button
            className="button secondary"
            onClick={() => downloadJson(`ban-nhap-${p.id}.json`, draft)}
          >
            <ArrowDownToLine size={16} />
            Tải nháp
          </button>
          <button
            className="button secondary"
            onClick={() => importer.current?.click()}
          >
            Khôi phục nháp
          </button>
          <input
            ref={importer}
            type="file"
            accept=".json"
            hidden
            onChange={(e) => {
              void importDraft(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </div>
      </div>
      {conflict && (
        <div className="alert warning">
          <AlertCircle size={18} />
          <span>
            Bản nháp có phiên bản khác máy chủ. Cần đối chiếu trước khi gửi.
          </span>
          <button className="button secondary small" onClick={loadServer}>
            Tải bản máy chủ
          </button>
        </div>
      )}
      {receipt && (
        <div className="alert success">
          <CheckCircle2 size={20} />
          <div>
            <strong>
              Máy chủ đã nhận{" "}
              {receipt.status === "COMPLETE" ? "báo cáo đầy đủ" : "bản gửi tạm"}
            </strong>
            <p>
              Biên nhận {receipt.id} · v{receipt.version} ·{" "}
              {formatDate(receipt.receivedAt)}
            </p>
          </div>
        </div>
      )}
      <div className="stats five ent-kpis">
        {[
          ...(roleRow(form, "total")
            ? [
                {
                  label: "Tổng hồ sơ",
                  value: formatNumber(roleValue(form, draft.values, "total", "all")),
                  text: `${vehicles.length} loại xe`,
                },
              ]
            : []),
          ...(roleRow(form, "fee")
            ? [
                {
                  label: "Lệ phí",
                  value: formatMoneyShort(roleValue(form, draft.values, "fee", "all") ?? 0),
                  text: roleRow(form, "fee")!.label,
                },
              ]
            : []),
          ...(roleRow(form, "dvcRate")
            ? [
                {
                  label: "Tỷ lệ dịch vụ công",
                  value: formatRate(roleValue(form, draft.values, "dvcRate", "all")),
                  text: `${formatNumber(roleValue(form, draft.values, "dvcTotal", "all"))} hồ sơ qua DVC`,
                  over: (roleValue(form, draft.values, "dvcRate", "all") ?? 0) > 1,
                },
              ]
            : []),
          ...(roleRow(form, "vneidRate")
            ? [
                {
                  label: "Tỷ lệ đánh giá VNeID",
                  value: formatRate(roleValue(form, draft.values, "vneidRate", "all")),
                  text: "Trên tổng hồ sơ qua DVC",
                  over: (roleValue(form, draft.values, "vneidRate", "all") ?? 0) > 1,
                },
              ]
            : []),
          {
            label: "Đã nhập",
            value: `${check.completed}/${check.required}`,
            text: ruleErrorCount
              ? `${ruleErrorCount} ô sai ràng buộc`
              : warningCount
                ? `${warningCount} ô cần kiểm tra`
                : check.complete
                  ? "Đủ số liệu"
                  : `Còn ${check.missing.length} ô trống`,
            pill: ruleErrorCount || warningCount ? "down" : check.complete ? "up" : "",
          } as { label: string; value: string; text: string; over?: boolean; pill?: string },
        ].map((k) => (
          <div className="card stat-card" key={k.label}>
            <span>{k.label}</span>
            <strong className={k.over ? "text-amber" : ""}>{k.value}</strong>
            <small>
              {k.pill ? (
                <em className={`delta ${k.pill}`}>{k.text}</em>
              ) : (
                k.text
              )}
            </small>
          </div>
        ))}
      </div>
      <section className="card ent-card">
        <header className="ent-head">
          <div>
            <h2>Số liệu theo loại xe</h2>
            <p>
              Nhập số phát sinh trong kỳ. Bấm Enter để xuống ô kế tiếp; hết một
              loại xe sẽ chuyển sang loại tiếp theo.
            </p>
          </div>
          <span className="ent-saving">
            <Save size={13} />
            {saving}
          </span>
        </header>
        <nav className="ent-switch" aria-label="Chọn loại xe">
          {vehicles.map((v) => {
            const st = vehicleStatus(v.id);
            return (
              <button
                key={v.id}
                className={vehicle === v.id ? "active" : ""}
                onClick={() => setVehicle(v.id)}
                aria-current={vehicle === v.id ? "true" : undefined}
              >
                <VehicleIcon id={v.id} size={16} />
                <span>{v.short}</span>
                <i className={statusClass(st)} />
              </button>
            );
          })}
        </nav>
        <div className="ent-scroll">
          <table className={`ent-table show-${vehicle}`}>
            <thead>
              <tr>
                <th>Chỉ tiêu</th>
                {vehicles.map((v) => {
                  const st = vehicleStatus(v.id);
                  return (
                    <th key={v.id} className={`col-${v.id}`}>
                      <button
                        type="button"
                        className="ent-col-head"
                        onClick={() => setVehicle(v.id)}
                      >
                        <VehicleIcon id={v.id} size={15} />
                        {v.short}
                        <i className={statusClass(st)} title={statusTitle(st)} />
                      </button>
                    </th>
                  );
                })}
                <th className="col-sum">Cộng</th>
              </tr>
            </thead>
            <tbody>
              {form.sections.map((sec, si) => (
                <SectionRows
                  key={sec.id}
                  index={si + 1}
                  form={form}
                  section={sec}
                  values={draft.values}
                  check={check}
                  setValue={setValue}
                  onEnter={onEnter}
                />
              ))}
            </tbody>
          </table>
        </div>
        {!!issues.length && (
          <ul className="ent-issues">
            {issues.map((i) => (
              <li key={i.key} className={i.error ? "error" : "warn"}>
                <AlertTriangle size={13} />
                <strong>{i.vehicle}</strong> · {i.label}: {i.message}
              </li>
            ))}
          </ul>
        )}
      </section>
      <div className="ent-bottom">
        <div className="card notes-card">
          <h2>Ghi chú</h2>
          {(
            [
              { key: "highlights", label: "Giải trình số liệu (nếu có)" },
              { key: "difficulties", label: "Khó khăn, kiến nghị" },
            ] as { key: keyof Draft["notes"]; label: string }[]
          ).map((n) => (
            <label key={n.key}>
              {n.label}
              <textarea
                rows={2}
                maxLength={5000}
                value={draft.notes[n.key]}
                onChange={(e) =>
                  change({
                    notes: { ...draft.notes, [n.key]: e.target.value },
                  })
                }
                placeholder="Nhập nội dung nếu có…"
              />
            </label>
          ))}
        </div>
        <div className="card contact-card">
          <h2>Thông tin người nhập</h2>
          <p>Bắt buộc xác nhận mỗi lần gửi báo cáo.</p>
          <div className="form-grid">
            <label>
              Họ và tên
              <input
                autoComplete="name"
                value={draft.reporterName}
                maxLength={120}
                onChange={(e) => change({ reporterName: e.target.value })}
                placeholder="Họ tên người nhập"
              />
            </label>
          </div>
          <p className="privacy-note">
            Họ tên người nhập được lưu kèm báo cáo để quản trị viên đối chiếu số
            liệu khi cần. Hệ thống không thu thập thông tin cá nhân nào khác.
          </p>
        </div>
      </div>
      <div className="submit-bar">
        <div>
          <strong>
            {check.completed}/{check.required} ô đã nhập
            {warningCount ? ` · ${warningCount} ô cần kiểm tra` : ""}
          </strong>
          <small>
            <Save size={13} />
            {saving}
          </small>
        </div>
        <div className="actions">
          <button
            className="icon-button"
            title="Lịch sử gửi"
            aria-label="Lịch sử gửi"
            onClick={getHistory}
          >
            <History size={19} />
          </button>
          <button
            className="button secondary"
            disabled={busy || conflict}
            onClick={() => submit("DRAFT")}
          >
            <CloudUpload size={17} />
            Gửi tạm
          </button>
          <button
            className="button"
            onClick={() => setReview(true)}
            disabled={busy || conflict}
          >
            Rà soát và gửi
            <ChevronRight size={17} />
          </button>
        </div>
      </div>
      {review && (
        <Modal
          title="Rà soát báo cáo trước khi gửi"
          close={() => setReview(false)}
          wide
        >
          <p>
            {p.title} · {draft.reporterName || "Chưa có tên người nhập"}
          </p>
          {!!contactProblems.length && (
            <div className="alert danger">
              <AlertCircle size={18} />
              <div>
                <strong>Chưa gửi được: cần sửa thông tin người nhập</strong>
                {contactProblems.map((m) => (
                  <p key={m}>{m}</p>
                ))}
              </div>
            </div>
          )}
          {!!ruleErrorCount && (
            <div className="alert danger">
              <AlertCircle size={18} />
              <div>
                <strong>Chưa nộp đủ được: số liệu sai ràng buộc</strong>
                {Object.entries(check.ruleErrors).map(([k, m]) => {
                  const w = describeKey(form, k);
                  return (
                    <p key={k}>
                      {w.vehicle} · {w.label}: {m}
                    </p>
                  );
                })}
              </div>
            </div>
          )}
          {!check.complete && !ruleErrorCount && (
            <div className="alert warning">
              <AlertCircle size={18} />
              <span>
                Còn {check.missing.length} ô chưa nhập
                {Object.keys(check.errors).length ? "; có số liệu cần sửa" : ""}
                .
              </span>
            </div>
          )}
          {!!warningCount && (
            <div className="alert warning">
              <AlertTriangle size={18} />
              <div>
                <strong>Có {warningCount} ô nên kiểm tra lại</strong>
                {Object.entries(check.warnings).map(([k, m]) => {
                  const w = describeKey(form, k);
                  return (
                    <p key={k}>
                      {w.vehicle} · {w.label}: {m}
                    </p>
                  );
                })}
              </div>
            </div>
          )}
          <ValuesMatrix form={form} values={draft.values} highlight={problems} />
          <p className="muted">
            Hệ thống ghi nhận thời gian máy chủ nhận được báo cáo. Soạn trước
            hạn nhưng gửi sau hạn vẫn có thể được ghi nhận muộn.
          </p>
          <div className="actions end">
            <button
              className="button secondary"
              onClick={() => setReview(false)}
            >
              Quay lại chỉnh sửa
            </button>
            <button
              className="button"
              disabled={busy || !check.complete || !!contactProblems.length || !!ruleErrorCount}
              onClick={() => submit("COMPLETE")}
            >
              <Send size={17} />
              {busy ? "Đang gửi…" : "Xác nhận gửi báo cáo"}
            </button>
          </div>
        </Modal>
      )}
      {showHistory && (
        <Modal
          title="Lịch sử gửi báo cáo"
          close={() => setShowHistory(false)}
          wide
        >
          {!history.length ? (
            <p>
              Chưa có phiên bản được tải. Lịch sử mới hiển thị sau khi tải lại
              dữ liệu kỳ.
            </p>
          ) : (
            history.map((r) => (
              <details className="history-row" key={String(r.id)}>
                <summary>
                  Phiên bản {String(r.version)} ·{" "}
                  {r.status === "COMPLETE" ? "Nộp đủ" : "Gửi tạm"} ·{" "}
                  {formatDate(String(r.receivedAt))} · {String(r.reporterName)}
                </summary>
                <p>Hạn lúc nhận: {formatDate(String(r.dueAt))}</p>
                <ValuesMatrix form={historyForm ?? form} values={r.values as Values} />
              </details>
            ))
          )}
        </Modal>
      )}
    </>
  );
}

/** Khóa ô (vd "oto_tt_dkm", "unit_pakn") → tên loại xe và chỉ tiêu để báo lỗi. */
function describeKey(form: FormDef, key: string) {
  if (key.startsWith("unit_"))
    return { vehicle: "Chung", label: rowById(form, key.slice(5))?.label || key };
  const i = key.indexOf("_");
  const v = vehicles.find((x) => x.id === key.slice(0, i));
  return {
    vehicle: v?.short || "",
    label: rowById(form, key.slice(i + 1))?.label || key,
  };
}

type VehicleState = ReturnType<typeof stateOf>;
function stateOf(
  form: FormDef,
  values: Values,
  check: ReturnType<typeof inspectValues>,
  id: VehicleId,
) {
  const keys = inputCells(form)
    .filter((c) => c.vehicle === id)
    .map((c) => c.key);
  const prefix = `${id}_`;
  const count = (m: Record<string, string>) =>
    Object.keys(m).filter((k) => k.startsWith(prefix)).length;
  return {
    missing: keys.filter((k) => values[k] == null).length,
    errors: count(check.errors) + count(check.ruleErrors),
    warnings: count(check.warnings),
  };
}
const statusClass = (st: VehicleState) =>
  `ent-state ${st.errors ? "error" : st.warnings ? "warn" : st.missing ? "" : "done"}`;
const statusTitle = (st: VehicleState) =>
  st.errors
    ? "Có số liệu cần sửa"
    : st.warnings
      ? "Có số liệu cần kiểm tra"
      : st.missing
        ? `Còn ${st.missing} ô trống`
        : "Đã nhập đủ";

function SectionRows({
  index,
  form,
  section,
  values,
  check,
  setValue,
  onEnter,
}: {
  index: number;
  form: FormDef;
  section: FormSection;
  values: Values;
  check: ReturnType<typeof inspectValues>;
  setValue: (key: string, value: number | null) => void;
  onEnter: (input: HTMLInputElement, back?: boolean) => boolean;
}) {
  const rows = form.rows.filter((r) => r.section === section.id);
  const vehicleInputs = form.rows.filter((r) => !r.calc && r.scope === "vehicle");
  const unitInputs = form.rows.filter((r) => !r.calc && r.scope === "unit");
  const problem = (k: string) =>
    check.errors[k] || check.ruleErrors[k] || check.warnings[k];
  const isError = (k: string) => !!(check.errors[k] || check.ruleErrors[k]);
  const hint = (row: FormRow) => row.hint && <small>{row.hint}</small>;
  const input = (row: FormRow, vehicle: VehicleId | null, order: number) => {
    const k = cellKey(row, vehicle);
    const money = row.unit === "money";
    return (
      <>
        <NumberInput
          field={{
            key: k,
            label: `${vehicle ? vehicles.find((v) => v.id === vehicle)!.name : "Chung đơn vị"} · ${row.label}`,
            money,
            vehicle: vehicle ?? "unit",
          }}
          value={values[k]}
          invalid={isError(k)}
          onChange={(value) => setValue(k, value)}
          onEnter={onEnter}
          order={order}
          compact
        />
        {money && !!values[k] && <span className="ent-words">{moneyWords(values[k])}</span>}
      </>
    );
  };
  return (
    <>
      <tr className="ent-section">
        <th colSpan={6} scope="rowgroup">
          <span>{index}</span>
          {section.name}
          {section.description && <em>{section.description}</em>}
        </th>
      </tr>
      {rows.map((row) => {
        if (row.scope === "unit") {
          const k = cellKey(row, null);
          const m = problem(k);
          return (
            <tr key={row.id} className={row.calc ? "ent-derived ent-unit" : "ent-unit"}>
              <th scope="row">
                {row.label}
                {hint(row)}
              </th>
              <td
                colSpan={4}
                className={`col-unit ${isError(k) ? "error" : m ? "warn" : ""}`}
                title={m || undefined}
              >
                {row.calc ? (
                  formatRowValue(form, row, valueOf(form, values, row.id, "all"))
                ) : (
                  <div className="ent-unit-input">
                    {input(row, null, 400 + unitInputs.indexOf(row))}
                    <span>Chung cho cả đơn vị</span>
                  </div>
                )}
              </td>
              <td className="col-sum">
                {formatRowValue(form, row, valueOf(form, values, row.id, "all"))}
              </td>
            </tr>
          );
        }
        if (row.calc)
          return (
            <tr key={row.id} className="ent-derived">
              <th scope="row">
                {row.label}
                {hint(row)}
              </th>
              {vehicles.map((v) => {
                const k = cellKey(row, v.id);
                const value = valueOf(form, values, row.id, v.id);
                const m = problem(k);
                return (
                  <td
                    key={v.id}
                    className={`col-${v.id} ${isError(k) ? "error" : m || (isRatio(row) && (value ?? 0) > 1) ? "over" : ""}`}
                    title={m || undefined}
                  >
                    {formatRowValue(form, row, value)}
                  </td>
                );
              })}
              <td className="col-sum">
                {formatRowValue(form, row, valueOf(form, values, row.id, "all"))}
              </td>
            </tr>
          );
        return (
          <tr key={row.id}>
            <th scope="row">
              {row.label}
              {hint(row)}
            </th>
            {vehicles.map((v, vi) => {
              const k = cellKey(row, v.id);
              const m = problem(k);
              return (
                <td
                  key={v.id}
                  className={`col-${v.id} ${isError(k) ? "error" : m ? "warn" : ""}`}
                  title={m || undefined}
                >
                  {input(row, v.id, vi * 100 + vehicleInputs.indexOf(row))}
                </td>
              );
            })}
            <td className="col-sum">
              {isMoneyRow(form, row)
                ? formatNumber(valueOf(form, values, row.id, "all"))
                : formatNumber(valueOf(form, values, row.id, "all"))}
            </td>
          </tr>
        );
      })}
    </>
  );
}

/** Lỗi gửi dễ hiểu: lỗi kiểm tra dữ liệu (zod) hiện đúng thông điệp của ô sai. */
function submitError(e: unknown) {
  const issues = (e as { issues?: { path: PropertyKey[]; message: string }[] })
    .issues;
  if (issues?.length) {
    const first = issues[0];
    const field = String(first.path[0] ?? "");
    const label =
      field === "reporterName"
        ? "Họ tên người nhập"
        : field === "values"
          ? "Số liệu"
          : "";
    return `Chưa gửi được. ${label ? `${label}: ` : ""}${first.message}`;
  }
  return (e as Error).message || "Chưa gửi được báo cáo, hãy thử lại.";
}
