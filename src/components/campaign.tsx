"use client";

import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { CalendarDays, CheckCircle2, MapPin, Send, Users } from "lucide-react";
import { z } from "zod";
import { api } from "@/lib/client";
import { campaignInput, campaignTeams, MAX_COUNT, MAX_REPORTER, vietnamDay } from "@/lib/campaign";
import styles from "./campaign.module.css";

type Receipt = { id: string; received: number };

const format = new Intl.NumberFormat("vi-VN");
const personnelGroups = [
  "Tổ tăng cường CA tỉnh",
  "Đoàn viên, hội viên CA phường",
  "ANTT cơ sở, tổ dân phố",
  "SV Cao đẳng Y tế",
  "SV Đại học Quy Nhơn",
  "Đoàn viên, hội viên tổ dân phố",
];
const preferencesKey = "campaign-report-preferences-v1";
const preferences = z.object({
  team: z.enum(["", "other", ...campaignTeams]).catch(""),
  other: z.string().max(120).catch(""),
  reporter: z.string().max(MAX_REPORTER).catch(""),
  personnelCounts: z.array(z.string().refine((value) => {
    const count = Number(value);
    return Number.isInteger(count) && count >= 0 && count <= MAX_COUNT;
  }).catch("0")).length(personnelGroups.length).catch(() => personnelGroups.map(() => "0")),
});
type Preferences = z.infer<typeof preferences>;
const defaultPreferences = preferences.parse({});

export default function Campaign() {
  const [day, setDay] = useState("");
  const [received, setReceived] = useState("");
  const [profile, setProfile] = useState<Preferences | null>(null);
  const { team, other, reporter, personnelCounts } = profile ?? defaultPreferences;
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const attempt = useRef<{ fingerprint: string; id: string } | null>(null);
  useEffect(() => {
    setDay(vietnamDay());
    try {
      const stored = JSON.parse(localStorage.getItem(preferencesKey) ?? "{}");
      setProfile(preferences.safeParse(stored).data ?? defaultPreferences);
    } catch {
      setProfile(defaultPreferences);
    }
  }, []);
  useEffect(() => {
    if (!profile) return;
    try {
      localStorage.setItem(preferencesKey, JSON.stringify(profile));
    } catch {
      // People can still report when browser storage is unavailable.
    }
  }, [profile]);

  const personnel = personnelCounts.reduce((sum, count) => sum + Number(count), 0);

  function updateProfile(updates: Partial<Preferences>) {
    setProfile((current) => ({ ...current ?? defaultPreferences, ...updates }));
  }

  function updatePersonnel(index: number, value: string) {
    setProfile((current) => {
      const previous = current ?? defaultPreferences;
      return { ...previous, personnelCounts: previous.personnelCounts.map((count, i) => i === index ? value : count) };
    });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending || receipt) return;
    setError("");
    if (received === "") {
      setError("Hãy nhập tổng số thu nhận trong ngày của tổ.");
      return;
    }
    const payload = {
      day,
      team: team === "other" ? other : team,
      target: null,
      personnel,
      personnelDetails: personnelGroups.map((group, index) => `${group}: ${Number(personnelCounts[index])}`).join("\n"),
      reporter: reporter.trim() || undefined,
      // Store one aggregate row in the existing Sheets payload format.
      points: [{ name: "Tổng số của tổ công tác", received: Number(received) }],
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
    setReceived("");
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
            <p>Gửi tổng số trường hợp thu nhận trong ngày của tổ công tác.</p>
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
                  <select value={team} onChange={(event) => updateProfile({ team: preferences.shape.team.parse(event.target.value) })} required>
                    <option value="">Chọn địa bàn</option>
                    {campaignTeams.map((option) => <option key={option}>{option}</option>)}
                    <option value="other">Địa bàn khác</option>
                  </select>
                </label>
                {team === "other" && (
                  <label className={styles.other}>
                    Tên tổ hoặc địa bàn
                    <input value={other} maxLength={120} onChange={(event) => updateProfile({ other: event.target.value })} required />
                  </label>
                )}
                <label className={styles.other}>
                  Người nhập
                  <input value={reporter} maxLength={MAX_REPORTER} aria-describedby="campaign-reporter-help"
                    placeholder="Ví dụ: Nguyễn Văn A, Công an phường Quy Nhơn"
                    onChange={(event) => updateProfile({ reporter: event.target.value })} />
                  <small id="campaign-reporter-help">Ghi họ và tên người nhập, đơn vị công tác.</small>
                </label>
              </section>

              <div className={styles.grid}>
                <section className={styles.panel} aria-labelledby="campaign-received">
                  <div className={styles.sectionTitle}>
                    <span className={styles.sectionIcon}><MapPin size={21} /></span>
                    <div>
                      <h2 id="campaign-received">Kết quả thu nhận của tổ</h2>
                      <p>Nhập tổng số của đơn vị đã chọn cho ngày báo cáo.</p>
                    </div>
                  </div>
                  <label className={styles.received}>
                    Tổng số thu nhận
                    <input type="number" inputMode="numeric" min={0} max={MAX_COUNT} step={1}
                      value={received} placeholder="0" onChange={(event) => setReceived(event.target.value)} required />
                  </label>
                </section>
                <section className={styles.panel} aria-labelledby="campaign-totals">
                  <div className={styles.sectionTitle}>
                    <span className={styles.sectionIcon}><Users size={21} /></span>
                    <h2 id="campaign-totals">Quân số tham gia</h2>
                  </div>
                  <fieldset className={styles.personnel}>
                    {personnelGroups.map((group, index) => (
                      <label key={group}>
                        {group}
                        <input type="number" inputMode="numeric" min={0} max={MAX_COUNT} step={1}
                          value={personnelCounts[index]} placeholder="0"
                          onFocus={(event) => event.currentTarget.select()}
                          onBlur={(event) => { if (event.currentTarget.value === "") updatePersonnel(index, "0"); }}
                          onChange={(event) => updatePersonnel(index, event.target.value)} />
                      </label>
                    ))}
                    <div className={styles.personnelTotal}>
                      <span>Tổng quân số</span>
                      <output aria-label="Tổng quân số">{format.format(personnel)}</output>
                    </div>
                  </fieldset>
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
