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
  Lock,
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
  formatRate,
  inspectValues,
  initialValues,
  phoneSchema,
  kinds,
  reportSchema,
  sections,
  vehicles,
  type Values,
  type VehicleId,
} from "@/lib/forms";
import {
  NumberInput,
  ValuesMatrix,
  VehicleIcon,
  allVehicleValues,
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
  const [selected, setSelected] = useState<string | null>(null),
    [viewId, setViewId] = useState<string | null>(null);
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
          const closes = a.closesAt || p.closesAt;
          const notYet = new Date() < new Date(p.opensAt),
            closed = new Date() > new Date(closes);
          const open = !notYet && !closed;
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
                        : notYet
                          ? "Chưa mở"
                          : "Đã khóa"}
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
              {open ? (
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
              ) : closed && a.report ? (
                <button
                  className="button secondary full"
                  onClick={() => {
                    setViewId(a.id);
                    setTab("stats");
                    window.scrollTo({ top: 0 });
                  }}
                >
                  <Lock size={15} />
                  Kỳ đã khóa · Xem số liệu đã gửi
                </button>
              ) : (
                <button
                  className="button secondary full locked"
                  aria-disabled="true"
                  onClick={() =>
                    notify(
                      notYet
                        ? `Kỳ "${p.title}" chưa mở. Cổng nhập mở lúc ${formatDate(p.opensAt)}.`
                        : `Kỳ "${p.title}" đã khóa nhận báo cáo từ ${formatDate(closes)}. Liên hệ quản trị viên nếu cần gia hạn.`,
                    )
                  }
                >
                  <Lock size={15} />
                  {notYet
                    ? `Chưa mở · mở lúc ${formatDate(p.opensAt)}`
                    : "Kỳ đã khóa, không nhận báo cáo"}
                </button>
              )}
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
    focusNext = useRef<{ vehicle: VehicleId; id: string } | null>(null);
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
    // Trên điện thoại, sau khi chuyển loại xe thì đặt con trỏ vào ô đích.
    if (focusNext.current?.vehicle === vehicle) {
      const target = document.getElementById(focusNext.current.id);
      focusNext.current = null;
      target?.focus();
      target?.scrollIntoView({ block: "center", behavior: "smooth" });
    }
  }, [vehicle]);
  const check = inspectValues(canonicalValues(draft.values));
  const all = allVehicleValues(draft.values);
  const overall = derived(all, "oto");
  const issues = fields
    .filter((f) => check.errors[f.key] || check.warnings[f.key])
    .map((f) => ({
      key: f.key,
      vehicle: vehicles.find((v) => v.id === f.vehicle)!.short,
      label: f.label,
      message: check.errors[f.key] || check.warnings[f.key],
      error: !!check.errors[f.key],
    }));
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
    const nextVehicle = next.dataset.vehicle as VehicleId;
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
  const vehicleStatus = (id: VehicleId) => stateOf(draft.values, check, id);
  // Kiểm tra trước thông tin người nhập để báo lỗi cụ thể thay vì lỗi chung.
  const phoneCheck = phoneSchema.safeParse(draft.reporterPhone);
  const phoneError =
    draft.reporterPhone && !phoneCheck.success
      ? phoneCheck.error.issues[0].message
      : "";
  const contactProblems = [
    draft.reporterName.trim().length < 2 ? "Nhập họ tên người nhập." : "",
    !draft.reporterPhone.trim()
      ? "Nhập số điện thoại người nhập."
      : phoneError
        ? `Số điện thoại "${draft.reporterPhone}" chưa đúng: ${phoneError}`
        : "",
  ].filter(Boolean);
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
          {
            label: "Tổng hồ sơ",
            value: formatNumber(overall.total),
            text: `${vehicles.length} loại xe`,
          },
          {
            label: "Lệ phí",
            value: moneyShort(all[fieldKey("oto", "lephi")]),
            text: "Toàn trình và trực tiếp",
          },
          {
            label: "Tỷ lệ dịch vụ công",
            value: formatRate(overall.dvcRate),
            text: `${formatNumber(all[fieldKey("oto", "dvc")])} trường hợp`,
            over: (overall.dvcRate ?? 0) > 1,
          },
          {
            label: "Tỷ lệ đánh giá VNeID",
            value: formatRate(overall.vneidRate),
            text: `${formatNumber(all[fieldKey("oto", "vneid")])} hồ sơ đánh giá`,
            over: (overall.vneidRate ?? 0) > 1,
          },
          {
            label: "Đã nhập",
            value: `${check.completed}/${check.required}`,
            text: warningCount
              ? `${warningCount} ô cần kiểm tra`
              : check.complete
                ? "Đủ số liệu"
                : `Còn ${check.missing.length} ô trống`,
            pill: warningCount ? "down" : check.complete ? "up" : "",
          },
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
              {sections.map((sec, si) => (
                <SectionRows
                  key={sec.id}
                  index={si + 1}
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
                aria-invalid={!!phoneError}
                className={phoneError ? "input-error" : ""}
              />
              {phoneError && <small className="field-error">{phoneError}</small>}
            </label>
          </div>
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
            {p.title} · {draft.reporterName || "Chưa có tên người nhập"} ·{" "}
            {draft.reporterPhone || "Chưa có số điện thoại"}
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
              disabled={busy || !check.complete || !!contactProblems.length}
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

type VehicleState = ReturnType<typeof stateOf>;
function stateOf(
  values: Values,
  check: ReturnType<typeof inspectValues>,
  id: VehicleId,
) {
  const keys = fields.filter((f) => f.vehicle === id).map((f) => f.key);
  return {
    missing: keys.filter((k) => values[k] == null).length,
    errors: keys.filter((k) => check.errors[k]).length,
    warnings: keys.filter((k) => check.warnings[k]).length,
    total: derived(values, id).total,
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
/** Tiền viết gọn cho thẻ chỉ số: 12.500.000 → "12,5 tr". */
function moneyShort(value: number | null | undefined) {
  if (!value) return "0";
  if (value >= 1e9)
    return `${(value / 1e9).toLocaleString("vi-VN", { maximumFractionDigits: 2 })} tỷ`;
  if (value >= 1e6)
    return `${(value / 1e6).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} tr`;
  return value.toLocaleString("vi-VN");
}
const metricOrder = fields
  .filter((f) => f.vehicle === "oto")
  .map((f) => f.metric);
function SectionRows({
  index,
  section,
  values,
  check,
  setValue,
  onEnter,
}: {
  index: number;
  section: (typeof sections)[number];
  values: Values;
  check: ReturnType<typeof inspectValues>;
  setValue: (key: string, value: number | null) => void;
  onEnter: (input: HTMLInputElement, back?: boolean) => boolean;
}) {
  const metrics = fields.filter(
    (f) => f.vehicle === "oto" && f.section === section.id,
  );
  const all = allVehicleValues(values);
  const derivedRow = (
    label: string,
    hint: string,
    pick: (d: ReturnType<typeof derived>) => string,
    over?: (d: ReturnType<typeof derived>) => boolean,
  ) => (
    <tr className="ent-derived">
      <th scope="row">
        {label}
        <small>{hint}</small>
      </th>
      {vehicles.map((v) => {
        const d = derived(values, v.id);
        return (
          <td key={v.id} className={`col-${v.id} ${over?.(d) ? "over" : ""}`}>
            {pick(d)}
          </td>
        );
      })}
      <td className="col-sum">{pick(derived(all, "oto"))}</td>
    </tr>
  );
  return (
    <>
      <tr className="ent-section">
        <th colSpan={6} scope="rowgroup">
          <span>{index}</span>
          {section.name}
        </th>
      </tr>
      {metrics.map((m) => (
        <tr key={m.metric}>
          <th scope="row">
            {m.metric === "lephi" ? "Lệ phí (đồng)" : m.label}
            {(m.metric === "lephi" ? "Toàn trình và trực tiếp" : m.hint) && (
              <small>
                {m.metric === "lephi" ? "Toàn trình và trực tiếp" : m.hint}
              </small>
            )}
          </th>
          {vehicles.map((v, vi) => {
            const f = fields.find((x) => x.key === fieldKey(v.id, m.metric))!;
            const message = check.errors[f.key] || check.warnings[f.key];
            const order = vi * 100 + metricOrder.indexOf(m.metric);
            return (
              <td
                key={v.id}
                className={`col-${v.id} ${check.errors[f.key] ? "error" : message ? "warn" : ""}`}
                title={message || undefined}
              >
                <NumberInput
                  field={f}
                  value={values[f.key]}
                  invalid={!!check.errors[f.key]}
                  onChange={(value) => setValue(f.key, value)}
                  onEnter={onEnter}
                  order={order}
                  compact
                />
                {f.money && !!values[f.key] && (
                  <span className="ent-words">{moneyWords(values[f.key])}</span>
                )}
              </td>
            );
          })}
          <td className="col-sum">
            {formatNumber(all[fieldKey("oto", m.metric)])}
          </td>
        </tr>
      ))}
      {section.id === "records" &&
        derivedRow(
          "Tổng hồ sơ",
          "ĐKM + Sang tên + Cấp đổi + Thu hồi",
          (d) => formatNumber(d.total),
        )}
      {section.id === "public" && (
        <>
          {derivedRow(
            "Tỷ lệ DVC",
            "Trường hợp DVC / Tổng hồ sơ",
            (d) => formatRate(d.dvcRate),
            (d) => (d.dvcRate ?? 0) > 1,
          )}
          {derivedRow(
            "Tỷ lệ đánh giá VNeID",
            "Hồ sơ đánh giá / Trường hợp DVC",
            (d) => formatRate(d.vneidRate),
            (d) => (d.vneidRate ?? 0) > 1,
          )}
        </>
      )}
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
      field === "reporterPhone"
        ? "Số điện thoại"
        : field === "reporterName"
          ? "Họ tên người nhập"
          : field === "values"
            ? "Số liệu"
            : "";
    return `Chưa gửi được. ${label ? `${label}: ` : ""}${first.message}`;
  }
  return (e as Error).message || "Chưa gửi được báo cáo, hãy thử lại.";
}
