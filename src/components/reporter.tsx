"use client";
import { useEffect, useRef, useState } from "react";
import {
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  CloudUpload,
  FileClock,
  Save,
  Send,
  AlertCircle,
  AlertTriangle,
  History,
  RotateCw,
  Table2,
} from "lucide-react";
import {
  canonicalValues,
  derived,
  draftImportSchema,
  fieldKey,
  fields,
  FORM_VERSION,
  formatDate,
  formatDay,
  formatNumber,
  inspectValues,
  initialValues,
  kinds,
  reportSchema,
  sections,
  vehicles,
  type Values,
  type VehicleId,
} from "@/lib/forms";
import {
  NumberInput,
  RateBar,
  ValuesMatrix,
  VehicleIcon,
  moneyWords,
} from "./vehicle-report";
import { api, downloadJson, loadDraft, saveDraft } from "@/lib/client";
import { withRetry } from "@/lib/retry";
import type { Assignment, Bootstrap } from "@/lib/types";
import { Modal } from "./portal";
type Draft = {
  values: Values;
  notes: { highlights: string; difficulties: string; progress: string };
  reporterName: string;
  reporterPhone: string;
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
  const [selected, setSelected] = useState<string | null>(null);
  const assignments = data.assignments || [];
  const active = assignments.find((a) => a.id === selected);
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
  const completed = assignments.filter(
    (a) => a.report?.status === "COMPLETE",
  ).length;
  return (
    <>
      <div className="page-heading">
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
        <button className="button secondary" onClick={() => refresh()}>
          <RotateCw size={16} />
          Làm mới
        </button>
      </div>
      <div className="stats three">
        <Stat
          label="Kỳ được giao"
          value={assignments.length}
          text="Theo danh sách phân công"
        />
        <Stat
          label="Đã nộp đủ"
          value={completed}
          text="Đã được máy chủ tiếp nhận"
          green
        />
        <Stat
          label="Cần hoàn thành"
          value={assignments.length - completed}
          text="Bao gồm chưa gửi và gửi tạm"
        />
      </div>
      <div className="section-title">
        <h2>Các kỳ báo cáo</h2>
        <span>{assignments.length} kỳ gần nhất</span>
      </div>
      {!assignments.length && (
        <div className="empty card">
          <ClipboardList size={34} />
          <h3>Chưa có kỳ được giao</h3>
          <p>Quản trị viên sẽ mở kỳ và phân công đơn vị báo cáo.</p>
        </div>
      )}
      <div className="period-grid">
        {assignments.map((a) => {
          const p = a.period,
            due = a.dueAt || p.dueAt;
          const open =
            new Date() >= new Date(p.opensAt) &&
            new Date() <= new Date(a.closesAt || p.closesAt);
          return (
            <article className="card period-card" key={a.id}>
              <div className="row-between">
                <span className="kind-badge">
                  BÁO CÁO {kinds[p.kind].toUpperCase()}
                </span>
                <span
                  className={`badge ${a.report?.status === "COMPLETE" ? "green" : open ? "blue" : "neutral"}`}
                >
                  {a.report?.status === "COMPLETE"
                    ? "Đã nộp đủ"
                    : a.report
                      ? "Đã gửi tạm"
                      : open
                        ? "Đang mở"
                        : "Chưa mở / Đã khóa"}
                </span>
              </div>
              <h3>{p.title}</h3>
              <p className="muted">
                Số liệu: {formatDay(p.startAt)} — {formatDay(p.endAt)}
              </p>
              <div className="period-deadline">
                <FileClock size={16} />
                <span>
                  Hạn nộp <strong>{formatDate(due)}</strong>
                </span>
              </div>
              {a.report && (
                <div className="mini-progress">
                  <div>
                    <span>
                      Máy chủ đã nhận {a.report.completed}/{a.report.required} ô
                    </span>
                    <strong>v{a.report.version}</strong>
                  </div>
                  <div className="progress-track">
                    <span
                      style={{
                        width: `${(a.report.completed / a.report.required) * 100}%`,
                      }}
                    />
                  </div>
                </div>
              )}
              <button
                className="button secondary full"
                onClick={() => {
                  setSelected(a.id);
                  setTab("reports");
                }}
              >
                {a.report ? "Xem và cập nhật báo cáo" : "Mở biểu nhập liệu"}
                <ArrowRight size={16} />
              </button>
            </article>
          );
        })}
      </div>
      <div className="info-strip">
        <Save size={20} />
        <div>
          <strong>Bản nháp được lưu trên thiết bị</strong>
          <p>
            Chỉ khi nhận biên nhận sau khi gửi, báo cáo mới được ghi nhận trên
            hệ thống.
          </p>
        </div>
      </div>
    </>
  );
}
function Stat({
  label,
  value,
  text,
  green = false,
}: {
  label: string;
  value: number;
  text: string;
  green?: boolean;
}) {
  return (
    <div className="card stat-card">
      <span>{label}</span>
      <strong className={green ? "text-green" : ""}>
        {value.toString().padStart(2, "0")}
      </strong>
      <small>{text}</small>
    </div>
  );
}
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
  const key = `${data.me.id}:${a.unitId}:${p.id}:v${FORM_VERSION}`;
  function initial(): Draft {
    return {
      values: initialValues(a.report?.values || {}),
      notes: {
        highlights: "",
        difficulties: "",
        progress: "",
        ...a.report?.notes,
      },
      reporterName: a.report?.reporterName || "",
      reporterPhone: a.report?.reporterPhone || "",
      version: a.report?.version || 0,
      formVersion: FORM_VERSION,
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
    [conflict, setConflict] = useState(false);
  const latest = useRef(draft),
    importer = useRef<HTMLInputElement>(null),
    focusNext = useRef<VehicleId | null>(null);
  useEffect(() => {
    let alive = true;
    loadDraft<Draft>(key)
      .then((saved) => {
        if (!alive) return;
        if (
          saved &&
          saved.formVersion === FORM_VERSION &&
          saved.unitId === a.unitId &&
          saved.periodId === p.id
        ) {
          setDraft({ ...saved, values: initialValues(saved.values) });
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
  }, [key, a.unitId, p.id, a.report?.version, notify]);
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
  }, [key, saving]);
  useEffect(() => {
    // Sau khi Enter ở ô cuối chuyển sang loại xe kế tiếp, đặt con trỏ vào ô đầu.
    if (focusNext.current === vehicle) {
      focusNext.current = null;
      const first = document.querySelector<HTMLInputElement>(
        ".vr-sections [data-entry-input]",
      );
      first?.focus();
      first?.scrollIntoView({ block: "center", behavior: "smooth" });
    }
  }, [vehicle]);
  const check = inspectValues(canonicalValues(draft.values));
  const current = vehicles.find((v) => v.id === vehicle)!;
  const vehicleIndex = vehicles.findIndex((v) => v.id === vehicle);
  const d = derived(draft.values, vehicle);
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
  const onEnter = (input: HTMLInputElement) => {
    const inputs = Array.from(
      document.querySelectorAll<HTMLInputElement>(
        ".vr-sections [data-entry-input]",
      ),
    );
    const next = inputs[inputs.indexOf(input) + 1];
    if (next) {
      next.focus();
      next.scrollIntoView({ block: "center", behavior: "smooth" });
    }
    else if (vehicleIndex < vehicles.length - 1) {
      focusNext.current = vehicles[vehicleIndex + 1].id;
      setVehicle(vehicles[vehicleIndex + 1].id);
    } else input.blur();
  };
  const vehicleStatus = (id: VehicleId) => {
    const keys = fields.filter((f) => f.vehicle === id).map((f) => f.key);
    return {
      missing: keys.filter((k) => draft.values[k] == null).length,
      errors: keys.filter((k) => check.errors[k]).length,
      warnings: keys.filter((k) => check.warnings[k]).length,
      total: derived(draft.values, id).total,
    };
  };
  async function importDraft(file?: File) {
    if (!file) return;
    if (file.size > 256 * 1024) return notify("File nháp quá lớn.");
    try {
      const value = JSON.parse(await file.text());
      if (
        value.unitId !== a.unitId ||
        value.periodId !== p.id ||
        value.formVersion !== FORM_VERSION
      )
        throw new Error("File không thuộc đơn vị, kỳ hoặc phiên bản biểu này.");
      const parsed = draftImportSchema.parse(value);
      change({
        ...parsed,
        values: initialValues(parsed.values),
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
        formVersion: FORM_VERSION,
        version: draft.version,
        intent,
        values: canonicalValues(draft.values),
        notes: draft.notes,
        reporterName: draft.reporterName,
        reporterPhone: draft.reporterPhone,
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
      notify(
        (e as Error).message.startsWith("[")
          ? "Hãy kiểm tra tên, số điện thoại và dữ liệu trước khi gửi."
          : (e as Error).message,
      );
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
          values: initialValues(server.values),
          notes: { ...initial().notes, ...server.notes },
          reporterName: server.reporterName,
          reporterPhone: server.reporterPhone,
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
    } catch (e) {
      notify((e as Error).message);
    }
  }
  if (!ready) return <div className="empty">Đang khôi phục bản nháp…</div>;
  const warningCount = Object.keys(check.warnings).length;
  const sectionFields = (section: string) =>
    fields.filter((f) => f.vehicle === vehicle && f.section === section);
  const tile = (metric: Parameters<typeof fieldKey>[1], wide = false) => {
    const f = fields.find((x) => x.key === fieldKey(vehicle, metric))!;
    const message = check.errors[f.key] || check.warnings[f.key];
    return (
      <div className={`vr-tile ${wide ? "wide" : ""}`} key={f.key}>
        <label htmlFor={`f-${f.key}`}>{f.label}</label>
        {f.hint && <small>{f.hint}</small>}
        <NumberInput
          field={f}
          value={draft.values[f.key]}
          invalid={!!check.errors[f.key]}
          onChange={(v) => setValue(f.key, v)}
          onEnter={onEnter}
        />
        {f.money && (
          <span className="vr-money-words">
            {moneyWords(draft.values[f.key])}
          </span>
        )}
        {message && (
          <span
            className={`vr-message ${check.errors[f.key] ? "error" : "warn"}`}
          >
            <AlertTriangle size={12} />
            {message}
          </span>
        )}
      </div>
    );
  };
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
      <nav className="vr-tabs" aria-label="Chọn loại xe">
        {vehicles.map((v, i) => {
          const st = vehicleStatus(v.id);
          return (
            <button
              key={v.id}
              className={`vr-tab ${vehicle === v.id ? "active" : ""}`}
              onClick={() => setVehicle(v.id)}
              aria-current={vehicle === v.id ? "page" : undefined}
            >
              <span className="vr-tab-icon">
                <VehicleIcon id={v.id} size={20} />
              </span>
              <span className="vr-tab-text">
                <small>Bước {i + 1}</small>
                <strong>{v.name}</strong>
                <em>{formatNumber(st.total)} hồ sơ</em>
              </span>
              <span
                className={`vr-tab-state ${st.errors ? "error" : st.warnings ? "warn" : st.missing ? "" : "done"}`}
                title={
                  st.errors
                    ? "Có số liệu cần sửa"
                    : st.warnings
                      ? "Có số liệu cần kiểm tra"
                      : st.missing
                        ? `Còn ${st.missing} ô trống`
                        : "Đã nhập đủ"
                }
              >
                {st.errors || st.warnings ? (
                  <AlertTriangle size={13} />
                ) : st.missing ? (
                  st.missing
                ) : (
                  <Check size={13} />
                )}
              </span>
            </button>
          );
        })}
      </nav>
      <div className="vr-layout">
        <section className="vr-main">
          <div className="vr-vehicle-head">
            <div>
              <h2>
                <VehicleIcon id={vehicle} size={22} />
                {current.name}
              </h2>
              <p>
                Nhập số phát sinh trong kỳ. Ô trống được hiểu là chưa nhập; bấm
                Enter để chuyển sang ô tiếp theo.
              </p>
            </div>
          </div>
          <div className="vr-sections">
            <article className="card vr-section">
              <header>
                <span className="vr-step">1</span>
                <div>
                  <h3>{sections[0].name}</h3>
                  <p>{sections[0].description}</p>
                </div>
              </header>
              <div className="vr-grid four">
                {sectionFields("records").map((f) => tile(f.metric))}
              </div>
              <div className="vr-total">
                <span>
                  Tổng hồ sơ <small>= ĐKM + Sang tên + Cấp đổi, cấp lại + Thu hồi</small>
                </span>
                <strong>{formatNumber(d.total)}</strong>
              </div>
            </article>
            <article className="card vr-section">
              <header>
                <span className="vr-step">2</span>
                <div>
                  <h3>{sections[1].name}</h3>
                  <p>{sections[1].description}</p>
                </div>
              </header>
              <div className="vr-grid two">
                {tile("toantrinh")}
                {tile("sohoa")}
              </div>
            </article>
            <article className="card vr-section">
              <header>
                <span className="vr-step">3</span>
                <div>
                  <h3>{sections[2].name}</h3>
                  <p>{sections[2].description}</p>
                </div>
              </header>
              <div className="vr-grid one">{tile("lephi", true)}</div>
            </article>
            <article className="card vr-section">
              <header>
                <span className="vr-step">4</span>
                <div>
                  <h3>{sections[3].name}</h3>
                  <p>{sections[3].description}</p>
                </div>
              </header>
              <div className="vr-grid two">
                <div className="vr-pair">
                  {tile("dvc")}
                  <RateBar value={d.dvcRate} label="Tỷ lệ DVC / Tổng hồ sơ" />
                </div>
                <div className="vr-pair">
                  {tile("vneid")}
                  <RateBar
                    value={d.vneidRate}
                    label="Tỷ lệ đánh giá VNeID / DVC"
                  />
                </div>
              </div>
            </article>
            <article className="card vr-section">
              <header>
                <span className="vr-step">5</span>
                <div>
                  <h3>{sections[4].name}</h3>
                  <p>{sections[4].description}</p>
                </div>
              </header>
              <div className="vr-grid two">
                {tile("xp_th")}
                {tile("xp_tien")}
              </div>
            </article>
          </div>
          <div className="vr-pager">
            <button
              className="button secondary"
              disabled={vehicleIndex === 0}
              onClick={() => setVehicle(vehicles[vehicleIndex - 1].id)}
            >
              <ArrowLeft size={15} />
              {vehicleIndex > 0 ? vehicles[vehicleIndex - 1].name : "Trước"}
            </button>
            <span>
              Loại xe {vehicleIndex + 1}/{vehicles.length}
            </span>
            {vehicleIndex < vehicles.length - 1 ? (
              <button
                className="button"
                onClick={() => {
                  setVehicle(vehicles[vehicleIndex + 1].id);
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
              >
                Tiếp: {vehicles[vehicleIndex + 1].name}
                <ArrowRight size={15} />
              </button>
            ) : (
              <button className="button" onClick={() => setReview(true)}>
                Rà soát và gửi
                <ChevronRight size={15} />
              </button>
            )}
          </div>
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
            {!!data.contacts?.length && (
              <label>
                Chọn người đã lưu
                <select
                  value=""
                  onChange={(e) => {
                    const contact = data.contacts?.find(
                      (c) => c.phone === e.target.value,
                    );
                    if (contact)
                      change({
                        reporterName: contact.name,
                        reporterPhone: contact.phone,
                      });
                  }}
                >
                  <option value="">Chọn nhanh thông tin…</option>
                  {data.contacts.map((c) => (
                    <option key={c.phone} value={c.phone}>
                      {c.name} · {c.phone}
                    </option>
                  ))}
                </select>
              </label>
            )}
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
              <label>
                Số điện thoại
                <input
                  type="tel"
                  autoComplete="tel"
                  value={draft.reporterPhone}
                  onChange={(e) => change({ reporterPhone: e.target.value })}
                  placeholder="09xxxxxxxx"
                />
              </label>
            </div>
          </div>
        </section>
        <aside className="vr-side">
          <div className="card vr-overview">
            <div className="vr-overview-head">
              <Table2 size={16} />
              <div>
                <strong>Bảng tổng hợp của đơn vị</strong>
                <small>Bấm tên loại xe để chuyển nhanh</small>
              </div>
            </div>
            <ValuesMatrix
              values={draft.values}
              active={vehicle}
              onSelect={setVehicle}
              compact
              highlight={{ ...check.warnings, ...check.errors }}
            />
            <div className="vr-overview-foot">
              <span>
                <Save size={13} />
                {saving}
              </span>
              <span>
                {check.completed}/{check.required} ô
              </span>
            </div>
          </div>
        </aside>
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
            {p.title} · {draft.reporterName || "Chưa có tên người nhập"} ·{" "}
            {draft.reporterPhone || "Chưa có số điện thoại"}
          </p>
          {!check.complete && (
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
                {Object.entries(check.warnings).map(([k, m]) => (
                  <p key={k}>
                    {fields.find((f) => f.key === k)?.code}: {m}
                  </p>
                ))}
              </div>
            </div>
          )}
          <ValuesMatrix
            values={draft.values}
            highlight={{ ...check.warnings, ...check.errors }}
          />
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
              disabled={busy || !check.complete}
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
                <p>
                  {String(r.reporterPhone)} · Hạn lúc nhận:{" "}
                  {formatDate(String(r.dueAt))}
                </p>
                <ValuesMatrix values={r.values as Values} />
              </details>
            ))
          )}
        </Modal>
      )}
    </>
  );
}
