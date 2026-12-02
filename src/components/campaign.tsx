"use client";

import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { CalendarDays, CheckCircle2, MapPin, Plus, Send, Target, Trash2 } from "lucide-react";
import { api } from "@/lib/client";
import { campaignInput, campaignTeams, MAX_COUNT, MAX_PERSONNEL_DETAILS, MAX_POINTS, MAX_REPORTER, vietnamDay } from "@/lib/campaign";
import styles from "./campaign.module.css";

type Point = { id: number; name: string; received: string };
type Receipt = { id: string; received: number };

const format = new Intl.NumberFormat("vi-VN");
const percent = new Intl.NumberFormat("vi-VN", { style: "percent", maximumFractionDigits: 2 });
const numeric = (value: string) => value === "" ? null : Number(value);
const blank = (id: number) => ({ id, name: "", received: "" });

export default function Campaign() {
  const [day, setDay] = useState("");
  const [team, setTeam] = useState("");
  const [other, setOther] = useState("");
  const [points, setPoints] = useState<Point[]>([blank(1)]);
  const [target, setTarget] = useState("");
  const [personnel, setPersonnel] = useState("");
  const [personnelDetails, setPersonnelDetails] = useState("");
  const [reporter, setReporter] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const nextPoint = useRef(2);
  const attempt = useRef<{ fingerprint: string; id: string } | null>(null);
  useEffect(() => setDay(vietnamDay()), []);

  const received = points.reduce((sum, point) => sum + (Number(point.received) || 0), 0);
  const goal = numeric(target);

  function updatePoint(id: number, field: "name" | "received", value: string) {
    setPoints((list) => list.map((point) => point.id === id ? { ...point, [field]: value } : point));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending || receipt) return;
    setError("");
    const payload = {
      day,
      team: team === "other" ? other : team,
      target: goal,
      personnel: numeric(personnel),
      personnelDetails: personnelDetails.trim() || undefined,
      reporter: reporter.trim() || undefined,
      points: points.map(({ name, received }) => ({ name, received: numeric(received) })),
    };
    const fingerprint = JSON.stringify(payload);
    if (attempt.current?.fingerprint !== fingerprint)
      attempt.current = { fingerprint, id: crypto.randomUUID() };
    const parsed = campaignInput.safeParse({ ...payload, requestId: attempt.current.id });
    if (!parsed.success) {
      setError(parsed.error.issues[0].message);
      return;
    }
    setSending(true);
    try {
      const saved: Receipt = await api("/api/campaign", parsed.data);
      setReceipt(saved);
    } catch (cause) {
      setError((cause as { status?: number }).status === 0
        ? "Chưa kết nối được. Dữ liệu vẫn còn trên biểu mẫu, hãy thử gửi lại."
        : (cause as Error).message);
    } finally {
      setSending(false);
    }
  }

  function reset() {
    setPoints([blank(nextPoint.current++)]);
    setTarget("");
    setPersonnel("");
    setPersonnelDetails("");
    setReporter("");
    setReceipt(null);
    attempt.current = null;
  }

  return (
    <main className={styles.page}>
      <div className={styles.workspace}>
        <header className={styles.hero}>
          <div>
            <div className={styles.kicker}><MapPin size={17} /> VNeID · Gia Lai</div>
            <h1>Báo cáo chiến dịch 15 ngày đêm</h1>
            <p>Gửi số trường hợp thu nhận trong ngày tại từng điểm.</p>
          </div>
        </header>

        {receipt ? (
          <section className={`${styles.panel} ${styles.receipt}`} aria-live="polite">
            <CheckCircle2 size={32} />
            <h2>Đã lưu báo cáo</h2>
            <p><strong>{format.format(receipt.received)}</strong> trường hợp · {team === "other" ? other : team}</p>
            <button type="button" className="button secondary" onClick={reset}>Nhập báo cáo khác</button>
          </section>
        ) : (
          <form className={styles.form} onSubmit={submit}>
            <fieldset disabled={sending}>
              <section className={`${styles.panel} ${styles.context}`} aria-label="Thông tin báo cáo">
                <label>
                  <span><CalendarDays size={17} /> Ngày báo cáo</span>
                  <input type="date" value={day} onChange={(event) => setDay(event.target.value)} required />
                </label>
                <label>
                  <span><MapPin size={17} /> Tổ công tác</span>
                  <select value={team} onChange={(event) => setTeam(event.target.value)} required>
                    <option value="">Chọn địa bàn</option>
                    {campaignTeams.map((option) => <option key={option}>{option}</option>)}
                    <option value="other">Địa bàn khác</option>
                  </select>
                </label>
                {team === "other" && (
                  <label className={styles.other}>
                    Tên tổ hoặc địa bàn
                    <input value={other} maxLength={120} onChange={(event) => setOther(event.target.value)} required />
                  </label>
                )}
                <label className={styles.other}>
                  Người nhập
                  <input value={reporter} maxLength={MAX_REPORTER} aria-describedby="campaign-reporter-help"
                    placeholder="Ví dụ: Nguyễn Văn A, Công an phường Quy Nhơn"
                    onChange={(event) => setReporter(event.target.value)} />
                  <small id="campaign-reporter-help">Ghi họ và tên người nhập, đơn vị công tác.</small>
                </label>
              </section>

              <div className={styles.grid}>
                <section className={styles.panel} aria-labelledby="campaign-points">
                  <div className={styles.sectionTitle}>
                    <span className={styles.sectionIcon}><MapPin size={21} /></span>
                    <div>
                      <h2 id="campaign-points">Số liệu từng điểm</h2>
                      <p>Mỗi điểm một dòng.</p>
                    </div>
                  </div>
                  <div className={styles.points}>
                    {points.map((point, index) => (
                      <div className={styles.point} key={point.id}>
                        <label>
                          Tên điểm {index + 1}
                          <input value={point.name} placeholder="Ví dụ: Nhà văn hóa khu phố 1" maxLength={120}
                            onChange={(event) => updatePoint(point.id, "name", event.target.value)} required />
                        </label>
                        <label>
                          Số thu nhận
                          <input type="number" inputMode="numeric" min={0} max={MAX_COUNT} step={1}
                            value={point.received} placeholder="0"
                            onChange={(event) => updatePoint(point.id, "received", event.target.value)} required />
                        </label>
                        <button type="button" className={styles.remove} disabled={points.length === 1}
                          aria-label={`Xóa điểm ${index + 1}`} onClick={() => setPoints((list) => list.filter(({ id }) => id !== point.id))}>
                          <Trash2 size={18} />
                        </button>
                      </div>
                    ))}
                  </div>
                  <button type="button" className="button secondary" disabled={points.length >= MAX_POINTS}
                    onClick={() => {
                      const point = blank(nextPoint.current++);
                      setPoints((list) => [...list, point]);
                    }}>
                    <Plus size={18} /> Thêm điểm
                  </button>
                </section>
                <section className={styles.panel} aria-labelledby="campaign-totals">
                  <div className={styles.sectionTitle}>
                    <span className={styles.sectionIcon}><Target size={21} /></span>
                    <div><h2 id="campaign-totals">Tổng của tổ</h2><p>Chỉ tiêu và quân số có thể để trống.</p></div>
                  </div>
                  <div className={styles.count} aria-live="polite">
                    <strong>{format.format(received)}</strong>
                    <span>Trường hợp thu nhận</span>
                  </div>
                  <div className={styles.targets}>
                    <label>Chỉ tiêu ngày
                      <input type="number" inputMode="numeric" min={0} max={MAX_COUNT} step={1}
                        value={target} placeholder="Chưa nhập" onChange={(event) => setTarget(event.target.value)} />
                    </label>
                    <label>Quân số tham gia
                      <input type="number" inputMode="numeric" min={0} max={MAX_COUNT} step={1}
                        value={personnel} placeholder="Chưa nhập" onChange={(event) => setPersonnel(event.target.value)} />
                    </label>
                    <label className={styles.personnelDetails}>
                      Thành phần quân số
                      <textarea rows={2} maxLength={MAX_PERSONNEL_DETAILS} value={personnelDetails}
                        aria-describedby="campaign-personnel-help"
                        placeholder="Ví dụ: 5 sinh viên, 2 thực tập sinh, 3 cán bộ Công an phường"
                        onChange={(event) => setPersonnelDetails(event.target.value)} />
                      <small id="campaign-personnel-help">
                        Ghi cụ thể thành phần và số lượng từng nhóm, như sinh viên, thực tập sinh, cán bộ phường, Công an xã hoặc phường.
                      </small>
                    </label>
                  </div>
                  {goal !== null && (
                    <span className={received < goal ? styles.shortfall : styles.achievement}>
                      {received > goal ? `Vượt ${format.format(received - goal)}`
                        : received < goal ? `Thiếu ${format.format(goal - received)}` : "Đạt chỉ tiêu"}
                      {goal > 0 && ` · ${percent.format(received / goal)}`}
                    </span>
                  )}
                </section>
              </div>
              <div className={styles.submit}>
                {error && <p className={styles.error} role="alert">{error}</p>}
                <button type="submit" className="button" disabled={sending}>
                  <Send size={17} /> {sending ? "Đang lưu…" : "Gửi báo cáo"}
                </button>
              </div>
            </fieldset>
          </form>
        )}
      </div>
    </main>
  );
}
