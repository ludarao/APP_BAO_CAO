"use client";
import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Plus,
  RotateCcw,
  Save,
  Trash2,
} from "lucide-react";
import { api } from "@/lib/client";
import { formatDate } from "@/lib/forms";
import {
  opText,
  roles,
  validateForm,
  type FormDef,
  type FormRow,
  type FormRule,
  type Role,
} from "@/lib/form-def";
import { ValuesMatrix } from "./vehicle-report";
import { Modal } from "./portal";

type Info = {
  active: { version: number; def: FormDef };
  builtinVersion: number;
  versions: { version: number; note: string; createdAt: string }[];
  usage: { version: number; periods: number }[];
  pending: number;
};
type Kind = "count" | "money" | "sum" | "ratio";
const kindLabel: Record<Kind, string> = {
  count: "Nhập số lượng",
  money: "Nhập tiền (đồng)",
  sum: "Tự tính: tổng",
  ratio: "Tự tính: tỷ lệ",
};
const kindOf = (r: FormRow): Kind =>
  r.calc ? r.calc.type : r.unit === "money" ? "money" : "count";
const newId = (prefix: string) =>
  `${prefix}_${Date.now().toString(36)}${Math.floor(Math.random() * 36).toString(36)}`;
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));

/** Hai biểu riêng: biểu tháng của xã phường và biểu tuần của cấp phòng. */
export default function FormEditors({ notify }: { notify: (m: string) => void }) {
  const [family, setFamily] = useState<"COMMUNE" | "DEPARTMENT">("COMMUNE");
  return (
    <>
      <div className="pf-tabs scope-tabs two" role="tablist" aria-label="Chọn biểu">
        {(
          [
            ["COMMUNE", "Biểu tháng · xã phường"],
            ["DEPARTMENT", "Biểu tuần · cấp phòng"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            role="tab"
            aria-selected={family === id}
            className={`pf-tab ${family === id ? "selected" : ""}`}
            onClick={() => setFamily(id)}
          >
            <span className="pf-label">{label}</span>
          </button>
        ))}
      </div>
      <FormEditor key={family} family={family} notify={notify} />
    </>
  );
}

function FormEditor({
  family,
  notify,
}: {
  family: "COMMUNE" | "DEPARTMENT";
  notify: (m: string) => void;
}) {
  const [info, setInfo] = useState<Info | null>(null),
    [def, setDef] = useState<FormDef | null>(null),
    [open, setOpen] = useState<string | null>(null),
    [confirm, setConfirm] = useState(false),
    [note, setNote] = useState(""),
    [busy, setBusy] = useState(false);
  const load = () =>
    api(`/api/admin/forms?family=${family}`)
      .then((r: Info) => {
        setInfo(r);
        setDef(clone(r.active.def));
      })
      .catch((e) => notify(e.message));
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const problems = useMemo(() => (def ? validateForm(def) : []), [def]);
  const dirty = useMemo(
    () => !!info && !!def && JSON.stringify(info.active.def) !== JSON.stringify(def),
    [info, def],
  );
  if (!info || !def) return <div className="empty">Đang tải biểu mẫu…</div>;

  const update = (fn: (d: FormDef) => void) =>
    setDef((d) => {
      const next = clone(d!);
      fn(next);
      return next;
    });
  const patchRow = (id: string, fn: (r: FormRow) => void) =>
    update((d) => fn(d.rows.find((r) => r.id === id)!));
  const moveRow = (id: string, dir: -1 | 1) =>
    update((d) => {
      const row = d.rows.find((r) => r.id === id)!;
      const same = d.rows.filter((r) => r.section === row.section);
      const i = same.indexOf(row),
        other = same[i + dir];
      if (!other) return;
      const a = d.rows.indexOf(row),
        b = d.rows.indexOf(other);
      [d.rows[a], d.rows[b]] = [d.rows[b], d.rows[a]];
    });
  const moveSection = (id: string, dir: -1 | 1) =>
    update((d) => {
      const i = d.sections.findIndex((s) => s.id === id),
        j = i + dir;
      if (j < 0 || j >= d.sections.length) return;
      [d.sections[i], d.sections[j]] = [d.sections[j], d.sections[i]];
      // Thứ tự dòng đi theo thứ tự nhóm.
      d.rows = d.sections.flatMap((s) => d.rows.filter((r) => r.section === s.id));
    });
  const usedBy = (id: string) => [
    ...def.rows
      .filter(
        (r) =>
          r.calc &&
          (r.calc.type === "sum" ? r.calc.of.includes(id) : [r.calc.num, r.calc.den].includes(id)),
      )
      .map((r) => `công thức "${r.label}"`),
    ...def.rules.filter((x) => x.left === id || x.right === id).map((x) => `ràng buộc "${x.message}"`),
  ];
  const removeRow = (row: FormRow) => {
    const deps = usedBy(row.id);
    if (deps.length)
      return notify(`Chưa xóa được "${row.label}": đang dùng trong ${deps.join(", ")}.`);
    update((d) => {
      d.rows = d.rows.filter((r) => r.id !== row.id);
    });
  };
  const addRow = (section: string) => {
    const id = newId("ct");
    update((d) => {
      const last = d.rows.map((r) => r.section).lastIndexOf(section);
      const row: FormRow = {
        id,
        section,
        label: "Chỉ tiêu mới",
        unit: "count",
        scope: "vehicle",
      };
      d.rows.splice(last + 1, 0, row);
    });
    setOpen(id);
  };
  const addSection = () =>
    update((d) => {
      const id = newId("nhom");
      d.sections.push({ id, name: "Nhóm mới" });
      d.rows.push({ id: newId("ct"), section: id, label: "Chỉ tiêu mới", unit: "count", scope: "vehicle" });
    });
  const setKind = (row: FormRow, kind: Kind) =>
    patchRow(row.id, (r) => {
      if (kind === "count" || kind === "money") {
        delete r.calc;
        r.unit = kind;
      } else if (kind === "sum") {
        r.calc = { type: "sum", of: [] };
        r.unit = "count";
      } else {
        const cand = def.rows.filter((x) => x.id !== r.id && x.scope === r.scope);
        r.calc = { type: "ratio", num: cand[0]?.id ?? r.id, den: cand[1]?.id ?? r.id };
        r.unit = "count";
      }
    });
  const setRole = (row: FormRow, role: Role | "") =>
    update((d) => {
      for (const r of d.rows)
        if (role && role !== "recordPart" && r.role === role && r.id !== row.id) delete r.role;
      const target = d.rows.find((r) => r.id === row.id)!;
      if (role) target.role = role;
      else delete target.role;
    });
  const patchRule = (i: number, fn: (r: FormRule) => void) => update((d) => fn(d.rules[i]));

  async function save() {
    setBusy(true);
    try {
      const r = await api("/api/admin/forms", { family, definition: def, note });
      notify(
        `Đã lưu biểu bản ${r.version}. ${r.upgraded} kỳ chuyển sang biểu mới.`,
      );
      setConfirm(false);
      setNote("");
      await load();
    } catch (e) {
      notify((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const sameScope = (row: FormRow) =>
    def.rows.filter((x) => x.id !== row.id && x.scope === row.scope);
  const usage = Object.fromEntries(info.usage.map((u) => [u.version, u.periods]));
  const upgradeNotice = family === "DEPARTMENT"
    ? "Kỳ cấp phòng đã giao giữ nguyên biểu để bảo toàn cả nháp trên thiết bị. Kỳ chưa giao sẽ dùng biểu mới."
    : "Kỳ chưa có báo cáo dùng biểu mới ngay. Kỳ đã có báo cáo (kể cả gửi tạm) giữ nguyên biểu cũ.";

  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">BIỂU MẪU BÁO CÁO</div>
          <h1>
            {family === "DEPARTMENT"
              ? "Biểu nhập tuần của cấp phòng"
              : "Biểu nhập tháng của xã phường"}
          </h1>
          <p>
            Đang dùng bản {info.active.version}
            {info.active.version === info.builtinVersion ? " (mặc định)" : ""} ·{" "}
            {usage[info.active.version] ?? 0} kỳ đang dùng. Mỗi chỉ tiêu vẫn chia
            theo 4 loại xe, hoặc nhập một số chung cho đơn vị.
          </p>
        </div>
      </div>
      <div className="alert">
        <AlertCircle size={18} />
        <span>
          Lưu biểu tạo một <strong>phiên bản mới</strong>. {upgradeNotice}
        </span>
      </div>
      <div className="fe-layout">
        <div className="fe-main">
          <section className="card fe-card">
            <label className="fe-title">
              Tên biểu
              <input
                value={def.title}
                maxLength={200}
                onChange={(e) => update((d) => void (d.title = e.target.value))}
              />
            </label>
          </section>
          {def.sections.map((sec, si) => {
            const rows = def.rows.filter((r) => r.section === sec.id);
            return (
              <section className="card fe-card" key={sec.id}>
                <header className="fe-section-head">
                  <span className="fe-index">{si + 1}</span>
                  <input
                    className="fe-section-name"
                    value={sec.name}
                    maxLength={120}
                    aria-label="Tên nhóm"
                    onChange={(e) =>
                      update((d) => void (d.sections[si].name = e.target.value))
                    }
                  />
                  <div className="fe-tools">
                    <button className="icon-button" title="Lên" aria-label="Chuyển nhóm lên" onClick={() => moveSection(sec.id, -1)} disabled={si === 0}>
                      <ArrowUp size={16} />
                    </button>
                    <button className="icon-button" title="Xuống" aria-label="Chuyển nhóm xuống" onClick={() => moveSection(sec.id, 1)} disabled={si === def.sections.length - 1}>
                      <ArrowDown size={16} />
                    </button>
                    <button
                      className="icon-button danger"
                      title="Xóa nhóm"
                      aria-label="Xóa nhóm"
                      onClick={() => {
                        const ids = new Set(rows.map((r) => r.id));
                        const outside = def.rows.filter(
                          (r) =>
                            !ids.has(r.id) &&
                            r.calc &&
                            (r.calc.type === "sum"
                              ? r.calc.of.some((x) => ids.has(x))
                              : ids.has(r.calc.num) || ids.has(r.calc.den)),
                        );
                        if (outside.length)
                          return notify(
                            `Chưa xóa được nhóm: công thức ${outside.map((r) => `"${r.label}"`).join(", ")} đang dùng chỉ tiêu trong nhóm.`,
                          );
                        update((d) => {
                          d.sections = d.sections.filter((s) => s.id !== sec.id);
                          d.rows = d.rows.filter((r) => r.section !== sec.id);
                          d.rules = d.rules.filter((x) => !ids.has(x.left) && !ids.has(x.right));
                        });
                      }}
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </header>
                <input
                  className="fe-section-desc"
                  placeholder="Mô tả ngắn của nhóm (không bắt buộc)"
                  value={sec.description ?? ""}
                  maxLength={300}
                  onChange={(e) =>
                    update((d) => {
                      d.sections[si].description = e.target.value || undefined;
                    })
                  }
                />
                <ul className="fe-rows">
                  {rows.map((row, ri) => {
                    const kind = kindOf(row);
                    const isOpen = open === row.id;
                    return (
                      <li key={row.id} className={`fe-row ${isOpen ? "open" : ""} ${row.calc ? "calc" : ""}`}>
                        <div className="fe-row-line">
                          <button className="fe-row-main" onClick={() => setOpen(isOpen ? null : row.id)}>
                            <strong>{row.label}</strong>
                            <span className="fe-badges">
                              <em className={`fe-badge k-${kind}`}>{kindLabel[kind]}</em>
                              <em className="fe-badge">
                                {row.scope === "unit" ? "Chung đơn vị" : "Theo loại xe"}
                              </em>
                              {row.role && <em className="fe-badge role">{roles[row.role]}</em>}
                            </span>
                          </button>
                          <div className="fe-tools">
                            <button className="icon-button" aria-label="Chuyển lên" title="Lên" onClick={() => moveRow(row.id, -1)} disabled={ri === 0}>
                              <ArrowUp size={15} />
                            </button>
                            <button className="icon-button" aria-label="Chuyển xuống" title="Xuống" onClick={() => moveRow(row.id, 1)} disabled={ri === rows.length - 1}>
                              <ArrowDown size={15} />
                            </button>
                            <button className="icon-button danger" aria-label="Xóa chỉ tiêu" title="Xóa" onClick={() => removeRow(row)}>
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </div>
                        {isOpen && (
                          <div className="fe-row-edit">
                            <div className="form-grid">
                              <label>
                                Tên chỉ tiêu
                                <input value={row.label} maxLength={200} onChange={(e) => patchRow(row.id, (r) => void (r.label = e.target.value))} />
                              </label>
                              <label>
                                Tên ngắn (bảng, biểu đồ)
                                <input value={row.short ?? ""} maxLength={40} placeholder="Không bắt buộc" onChange={(e) => patchRow(row.id, (r) => void (r.short = e.target.value || undefined))} />
                              </label>
                              <label className="wide">
                                Ghi chú cho người nhập
                                <input value={row.hint ?? ""} maxLength={300} placeholder="Không bắt buộc" onChange={(e) => patchRow(row.id, (r) => void (r.hint = e.target.value || undefined))} />
                              </label>
                              <label>
                                Kiểu
                                <select value={kind} onChange={(e) => setKind(row, e.target.value as Kind)}>
                                  {(Object.keys(kindLabel) as Kind[]).map((k) => (
                                    <option key={k} value={k}>
                                      {kindLabel[k]}
                                    </option>
                                  ))}
                                </select>
                              </label>
                              <label>
                                Phạm vi
                                <select
                                  value={row.scope}
                                  onChange={(e) => patchRow(row.id, (r) => void (r.scope = e.target.value as FormRow["scope"]))}
                                >
                                  <option value="vehicle">Theo 4 loại xe</option>
                                  <option value="unit">Một số chung cho đơn vị</option>
                                </select>
                              </label>
                              <label>
                                Nhóm
                                <select
                                  value={row.section}
                                  onChange={(e) =>
                                    update((d) => {
                                      const r = d.rows.find((x) => x.id === row.id)!;
                                      r.section = e.target.value;
                                      d.rows = d.sections.flatMap((s) => d.rows.filter((x) => x.section === s.id));
                                    })
                                  }
                                >
                                  {def.sections.map((s) => (
                                    <option key={s.id} value={s.id}>
                                      {s.name}
                                    </option>
                                  ))}
                                </select>
                              </label>
                              <label>
                                Dùng cho dashboard
                                <select value={row.role ?? ""} onChange={(e) => setRole(row, e.target.value as Role | "")}>
                                  <option value="">Không</option>
                                  {(Object.keys(roles) as Role[]).map((k) => (
                                    <option key={k} value={k}>
                                      {roles[k]}
                                    </option>
                                  ))}
                                </select>
                              </label>
                            </div>
                            {row.calc?.type === "sum" && (
                              <fieldset className="fe-sum">
                                <legend>Cộng các chỉ tiêu</legend>
                                {sameScope(row)
                                  .filter((x) => x.calc?.type !== "ratio")
                                  .map((x) => (
                                    <label key={x.id} className="check">
                                      <input
                                        type="checkbox"
                                        checked={row.calc?.type === "sum" && row.calc.of.includes(x.id)}
                                        onChange={(e) =>
                                          patchRow(row.id, (r) => {
                                            if (r.calc?.type !== "sum") return;
                                            r.calc.of = e.target.checked
                                              ? def.rows.filter((y) => y.id === x.id || (r.calc?.type === "sum" && r.calc.of.includes(y.id))).map((y) => y.id)
                                              : r.calc.of.filter((id) => id !== x.id);
                                          })
                                        }
                                      />
                                      {x.label}
                                    </label>
                                  ))}
                              </fieldset>
                            )}
                            {row.calc?.type === "ratio" && (
                              <div className="form-grid">
                                <label>
                                  Tử số
                                  <select value={row.calc.num} onChange={(e) => patchRow(row.id, (r) => void (r.calc?.type === "ratio" && (r.calc.num = e.target.value)))}>
                                    {sameScope(row).map((x) => (
                                      <option key={x.id} value={x.id}>
                                        {x.label}
                                      </option>
                                    ))}
                                  </select>
                                </label>
                                <label>
                                  Mẫu số
                                  <select value={row.calc.den} onChange={(e) => patchRow(row.id, (r) => void (r.calc?.type === "ratio" && (r.calc.den = e.target.value)))}>
                                    {sameScope(row).map((x) => (
                                      <option key={x.id} value={x.id}>
                                        {x.label}
                                      </option>
                                    ))}
                                  </select>
                                </label>
                              </div>
                            )}
                            <p className="muted small">Mã lưu dữ liệu: {row.id}</p>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
                <button className="button secondary small" onClick={() => addRow(sec.id)}>
                  <Plus size={15} />
                  Thêm chỉ tiêu
                </button>
              </section>
            );
          })}
          <button className="button secondary" onClick={addSection}>
            <Plus size={16} />
            Thêm nhóm chỉ tiêu
          </button>
          <section className="card fe-card">
            <header>
              <h2>Ràng buộc kiểm tra</h2>
              <p className="muted">
                &quot;Chặn nộp&quot; không cho nộp đủ khi sai (vẫn gửi tạm được); &quot;Cảnh báo&quot;
                chỉ tô vàng để người nhập kiểm tra lại.
              </p>
            </header>
            <ul className="fe-rules">
              {def.rules.map((rule, i) => (
                <li key={rule.id} className="fe-rule">
                  <select value={rule.left} aria-label="Vế trái" onChange={(e) => patchRule(i, (r) => void (r.left = e.target.value))}>
                    {def.rows.map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.label}
                      </option>
                    ))}
                  </select>
                  <select value={rule.op} aria-label="Phép so sánh" className="fe-op" onChange={(e) => patchRule(i, (r) => void (r.op = e.target.value as FormRule["op"]))}>
                    {(Object.keys(opText) as FormRule["op"][]).map((op) => (
                      <option key={op} value={op}>
                        {opText[op]}
                      </option>
                    ))}
                  </select>
                  <select value={rule.right} aria-label="Vế phải" onChange={(e) => patchRule(i, (r) => void (r.right = e.target.value))}>
                    {def.rows.map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.label}
                      </option>
                    ))}
                  </select>
                  <select value={rule.level} aria-label="Mức" onChange={(e) => patchRule(i, (r) => void (r.level = e.target.value as FormRule["level"]))}>
                    <option value="error">Chặn nộp</option>
                    <option value="warning">Cảnh báo</option>
                  </select>
                  <input value={rule.message} maxLength={300} aria-label="Thông báo" placeholder="Thông báo cho người nhập" onChange={(e) => patchRule(i, (r) => void (r.message = e.target.value))} />
                  <button className="icon-button danger" aria-label="Xóa ràng buộc" onClick={() => update((d) => void d.rules.splice(i, 1))}>
                    <Trash2 size={15} />
                  </button>
                </li>
              ))}
            </ul>
            <button
              className="button secondary small"
              onClick={() =>
                update((d) =>
                  void d.rules.push({
                    id: newId("rb"),
                    left: d.rows[0].id,
                    op: "lte",
                    right: d.rows[0].id,
                    level: "warning",
                    message: "Số liệu cần kiểm tra lại.",
                  }),
                )
              }
            >
              <Plus size={15} />
              Thêm ràng buộc
            </button>
          </section>
        </div>
        <aside className="fe-side">
          <section className="card fe-card">
            <header>
              <h2>Xem trước</h2>
              <p className="muted">Bảng tổng hợp theo biểu đang sửa.</p>
            </header>
            <ValuesMatrix form={def} values={{}} compact />
          </section>
          <section className="card fe-card">
            <header>
              <h2>Các phiên bản</h2>
            </header>
            <ul className="fe-versions">
              {info.versions.map((v) => (
                <li key={v.version}>
                  <strong>Bản {v.version}</strong> · {formatDate(v.createdAt)}
                  {v.note && <small>{v.note}</small>}
                  <em>{usage[v.version] ?? 0} kỳ</em>
                </li>
              ))}
              <li>
                <strong>Bản {info.builtinVersion} (mặc định)</strong>
                <small>Theo Google Sheet tháng 12/2026</small>
                <em>{usage[info.builtinVersion] ?? 0} kỳ</em>
              </li>
            </ul>
          </section>
        </aside>
      </div>
      <div className="submit-bar fe-bar">
        <div>
          {problems.length ? (
            <strong className="text-red">
              <AlertCircle size={15} /> {problems.length} lỗi cần sửa trước khi lưu
            </strong>
          ) : (
            <strong className="text-green">
              <CheckCircle2 size={15} /> Biểu hợp lệ
            </strong>
          )}
          <small>{dirty ? "Có thay đổi chưa lưu" : "Chưa có thay đổi"}</small>
        </div>
        <div className="actions">
          <button className="button secondary" disabled={!dirty} onClick={() => setDef(clone(info.active.def))}>
            <RotateCcw size={16} />
            Bỏ thay đổi
          </button>
          <button className="button" disabled={!dirty || !!problems.length} onClick={() => setConfirm(true)}>
            <Save size={16} />
            Lưu thành bản mới
          </button>
        </div>
      </div>
      {!!problems.length && (
        <div className="alert danger fe-problems">
          <AlertCircle size={18} />
          <div>
            {problems.map((p) => (
              <p key={p}>{p}</p>
            ))}
          </div>
        </div>
      )}
      {confirm && (
        <Modal title={`Lưu biểu bản ${info.active.version + 1}`} close={() => setConfirm(false)}>
          <p>{upgradeNotice} Đơn vị đang mở biểu cần tải lại trang.</p>
          <label>
            Ghi chú thay đổi
            <input value={note} maxLength={300} placeholder="Ví dụ: thêm chỉ tiêu tuyên truyền" onChange={(e) => setNote(e.target.value)} />
          </label>
          <div className="actions end">
            <button className="button secondary" onClick={() => setConfirm(false)}>
              Quay lại
            </button>
            <button className="button" disabled={busy} onClick={save}>
              <Save size={16} />
              {busy ? "Đang lưu…" : "Lưu biểu"}
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
