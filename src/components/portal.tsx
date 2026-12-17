"use client";

import { APP_NAME } from "@/lib/branding";
import { useCallback, useEffect, useState } from "react";
import Script from "next/script";
import {
  BarChart3,
  LayoutDashboard,
  Table2,
  ClipboardList,
  Building2,
  CalendarDays,
  History,
  Settings,
  LogOut,
  ArrowRight,
  ShieldCheck,
  WifiOff,
  Menu,
  X,
  Bell,
  Eye,
  EyeOff,
  LockKeyhole,
  RefreshCw,
} from "lucide-react";
import { api, loadBootstrap, saveBootstrap, clearOffline } from "@/lib/client";
import type { Bootstrap } from "@/lib/types";
import Admin from "./admin";
import Reporter from "./reporter";
import Analytics from "./analytics";
import FormEditor from "./form-editor";
import ResetData from "./reset-data";

declare global {
  interface Window {
    turnstile?: {
      render: (
        el: string | HTMLElement,
        options: Record<string, unknown>,
      ) => string;
      reset: (id?: string) => void;
      remove: (id: string) => void;
    };
  }
}
export default function Portal() {
  const [data, setData] = useState<Bootstrap | null>(null),
    [loading, setLoading] = useState(true),
    [offline, setOffline] = useState(false);
  const [tab, setTab] = useState("dashboard"),
    [notice, setNotice] = useState(""),
    [menu, setMenu] = useState(false);
  const [logout, setLogout] = useState(false),
    [clear, setClear] = useState(true),
    [expired, setExpired] = useState(false);
  const notify = useCallback((message: string) => {
    setNotice(message);
  }, []);
  const [, tickClock] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tickClock((v) => v + 1), 30000);
    return () => clearInterval(timer);
  }, []);
  const refresh = useCallback(
    async (periodId?: string) => {
      try {
        const value = await api(
          `/api/bootstrap${periodId ? `?periodId=${encodeURIComponent(periodId)}` : ""}`,
        );
        setData(value);
        setExpired(false);
        if (value.me.role === "UNIT") await saveBootstrap(value);
        else localStorage.removeItem("report-last-user");
      } catch (e) {
        if ((e as { status?: number }).status === 401) {
          setExpired(localStorage.getItem("report-last-user") !== null);
          setData(null);
        } else if (!navigator.onLine || !(e as { status?: number }).status) {
          const cached = await loadBootstrap();
          if (cached?.me.role === "UNIT") {
            setData(cached);
            setOffline(true);
          } else notify("Cần có mạng để đăng nhập lần đầu trên thiết bị này.");
        } else notify((e as Error).message);
      } finally {
        setLoading(false);
      }
    },
    [notify],
  );
  useEffect(() => {
    const expired = () => {
      setExpired(true);
      setData(null);
    };
    const connected = () => setOffline(false);
    window.addEventListener("auth-expired", expired);
    window.addEventListener("server-connected", connected);
    return () => {
      window.removeEventListener("auth-expired", expired);
      window.removeEventListener("server-connected", connected);
    };
  }, []);
  useEffect(() => {
    setOffline(!navigator.onLine);
    void refresh();
    const on = () => setOffline(false),
      off = () => setOffline(true);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production")
      void navigator.serviceWorker
        .register("/sw.js")
        .then(() => navigator.serviceWorker.ready)
        .then((reg) => {
          const urls = [
            ...Array.from(document.scripts).map((s) => s.src),
            ...Array.from(
              document.querySelectorAll<HTMLLinkElement>(
                'link[rel="stylesheet"]',
              ),
            ).map((l) => l.href),
            ...performance.getEntriesByType("resource").map((r) => r.name),
          ];
          reg.active?.postMessage({ type: "CACHE_ASSETS", urls });
        })
        .catch(() => {});
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, [refresh]);
  useEffect(() => {
    if (notice) {
      const timer = setTimeout(() => setNotice(""), 10000);
      return () => clearTimeout(timer);
    }
  }, [notice]);
  async function signout() {
    try {
      await api("/api/auth/logout", {});
      if (clear) await clearOffline();
      else {
        localStorage.removeItem("report-last-user");
      }
      setData(null);
      setLogout(false);
      setExpired(false);
    } catch (e) {
      notify((e as Error).message);
    }
  }
  if (loading)
    return (
      <div className="loading">
        <Brand />
        <span className="spinner" />
        <p>Đang mở cổng báo cáo…</p>
      </div>
    );
  if (!data)
    return (
      <>
        <Login expired={expired} onSuccess={() => refresh()} notify={notify} />
        {notice && <Toast text={notice} close={() => setNotice("")} />}
      </>
    );
  const admin = data.me.role === "ADMIN";
  const items = admin
    ? ([
        ["dashboard", "Tổng quan", LayoutDashboard],
        ["analytics", "Số liệu tổng hợp", BarChart3],
        ["reports", "Theo dõi báo cáo", ClipboardList],
        ["units", "Đơn vị & tài khoản", Building2],
        ["periods", "Kỳ báo cáo", CalendarDays],
        ["forms", "Biểu mẫu", Table2],
        ["audit", "Nhật ký hệ thống", History],
      ] as const)
    : ([
        ["dashboard", "Tổng quan", LayoutDashboard],
        ["reports", "Nhập báo cáo", ClipboardList],
        ["stats", "Số liệu đơn vị", BarChart3],
      ] as const);
  const titles: Record<string, string> = {
    dashboard: "Tổng quan",
    analytics: "Số liệu tổng hợp",
    reports: admin ? "Theo dõi báo cáo" : "Nhập báo cáo",
    stats: "Số liệu đơn vị",
    units: "Đơn vị & tài khoản",
    periods: "Quản lý kỳ báo cáo",
    forms: "Biểu mẫu báo cáo",
    audit: "Nhật ký hệ thống",
    settings: "Tài khoản của bạn",
  };
  return (
    <div className="app-shell">
      {menu && (
        <button
          className="scrim"
          aria-label="Đóng menu"
          onClick={() => setMenu(false)}
        />
      )}
      <div className="app-frame">
        <header className="topbar">
          <div className="top-left">
            <button
              className="icon-button round mobile-only"
              aria-label="Mở menu"
              onClick={() => setMenu(!menu)}
            >
              <Menu size={20} />
            </button>
            <Brand />
          </div>
          <div className="top-pills" aria-label="Phạm vi">
            <span className="pill active">
              {admin ? "Quản trị" : data.me.unit?.code || "Đơn vị"}
            </span>
            <span className="pill">{titles[tab]}</span>
          </div>
          <div className="topbar-right">
            <span
              className={`connection ${offline ? "is-offline" : ""}`}
              title={offline ? "Đang offline" : "Đã kết nối"}
            >
              {offline ? (
                <WifiOff size={14} />
              ) : (
                <span className="status-dot" />
              )}
              <span className="connection-text">
                {offline ? "Đang offline" : "Đã kết nối"}
              </span>
            </span>
            <button
              className="icon-button round"
              aria-label="Tải lại dữ liệu"
              title="Tải lại dữ liệu"
              onClick={() => refresh()}
            >
              <RefreshCw size={18} />
            </button>
            <button
              className="profile"
              onClick={() => setTab("settings")}
              title={`${admin ? "Quản trị viên" : data.me.unit?.name || ""} · ${data.me.username}`}
            >
              <span className="avatar">
                {admin ? "QT" : data.me.unit?.code.slice(0, 2)}
              </span>
            </button>
            <button
              className="icon-button round"
              aria-label="Đăng xuất"
              title="Đăng xuất"
              onClick={() => setLogout(true)}
            >
              <LogOut size={18} />
            </button>
          </div>
        </header>
        <div className="frame-body">
          <aside className={`sidebar rail ${menu ? "open" : ""}`}>
            <div className="rail-brand mobile-only">
              <Brand />
            </div>
            <nav>
              {items.map(([id, label, Icon]) => (
                <button
                  key={id}
                  className={`nav-item ${tab === id ? "active" : ""}`}
                  aria-label={label}
                  aria-current={tab === id ? "page" : undefined}
                  onClick={() => {
                    setTab(id);
                    setMenu(false);
                  }}
                >
                  <Icon size={20} />
                  <span className="rail-label">{label}</span>
                </button>
              ))}
            </nav>
            <div className="sidebar-bottom">
              <button
                className={`nav-item ${tab === "settings" ? "active" : ""}`}
                aria-label="Cài đặt tài khoản"
                onClick={() => {
                  setTab("settings");
                  setMenu(false);
                }}
              >
                <Settings size={20} />
                <span className="rail-label">Cài đặt tài khoản</span>
              </button>
              <button
                className="nav-item rail-logout"
                aria-label="Đăng xuất"
                onClick={() => setLogout(true)}
              >
                <LogOut size={20} />
                <span className="rail-label">Đăng xuất</span>
              </button>
            </div>
          </aside>
          <div className="main-shell">
            <main>
              {offline && (
                <div className="alert warning">
                  <WifiOff size={18} />
                  Đang dùng dữ liệu đã tải trên thiết bị. Bạn có thể nhập nháp
                  và gửi khi có mạng.
                </div>
              )}
              {data.me.mustChangePassword ? (
                <PasswordForm forced onDone={() => refresh()} notify={notify} />
              ) : tab === "settings" ? (
                <>
                  <div className="page-heading">
                    <div>
                      <div className="eyebrow">TÀI KHOẢN</div>
                      <h1>
                        {admin ? "Cài đặt quản trị" : "Thiết lập bảo mật"}
                      </h1>
                      <p>
                        {data.me.unit?.name || "Tài khoản quản trị hệ thống"}
                      </p>
                    </div>
                  </div>
                  {admin && (
                    <ResetData notify={notify} done={() => refresh()} />
                  )}
                  <PasswordForm
                    onDone={() =>
                      notify("Đã đổi mật khẩu và thu hồi các phiên cũ.")
                    }
                    notify={notify}
                  />
                </>
              ) : admin ? (
                tab === "analytics" ? (
                  <Analytics data={data} notify={notify} />
                ) : tab === "forms" ? (
                  <FormEditor notify={notify} />
                ) : (
                  <Admin
                    data={data}
                    tab={tab}
                    refresh={refresh}
                    notify={notify}
                  />
                )
              ) : (
                <Reporter
                  data={data}
                  tab={tab}
                  setTab={setTab}
                  refresh={refresh}
                  notify={notify}
                />
              )}
            </main>
            <footer className="main-footer">
              <span>{APP_NAME}</span>
              <span>Thời gian theo múi giờ Việt Nam (UTC+7)</span>
            </footer>
          </div>
        </div>
      </div>
      {notice && <Toast text={notice} close={() => setNotice("")} />}
      {logout && (
        <Modal title="Đăng xuất tài khoản" close={() => setLogout(false)}>
          <p>Bản nháp chưa gửi chỉ được lưu trên thiết bị này.</p>
          <label className="check-row">
            <input
              type="checkbox"
              checked={clear}
              onChange={(e) => setClear(e.target.checked)}
            />
            Xóa bản nháp và dữ liệu offline trên thiết bị
          </label>
          <div className="actions">
            <button
              className="button secondary"
              onClick={() => setLogout(false)}
            >
              Ở lại
            </button>
            <button className="button" onClick={signout}>
              Đăng xuất
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
export function Brand() {
  return (
    <div className="brand">
      <span className="brand-mark">
        <BarChart3 size={25} />
      </span>
      <span>
        <strong>
          <span className="brand-period" aria-hidden="true">•</span>
          {APP_NAME}
          <span className="brand-period" aria-hidden="true">•</span>
        </strong>
        <small>QUẢN LÝ SỐ LIỆU ĐƠN VỊ</small>
      </span>
    </div>
  );
}
function Login({
  onSuccess,
  notify,
  expired,
}: {
  onSuccess: () => void;
  notify: (s: string) => void;
  expired: boolean;
}) {
  const [username, setUsername] = useState(""),
    [password, setPassword] = useState(""),
    [showPassword, setShowPassword] = useState(false),
    [busy, setBusy] = useState(false),
    [token, setToken] = useState("");
  const [scriptReady, setScriptReady] = useState(false);
  const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  useEffect(() => {
    if (!siteKey || !scriptReady || !window.turnstile) return;
    const id = window.turnstile.render("#turnstile", {
      sitekey: siteKey,
      action: "login",
      language: "vi",
      size: window.innerWidth < 360 ? "compact" : "normal",
      callback: (t: string) => setToken(t),
      "expired-callback": () => setToken(""),
      "error-callback": () => setToken(""),
    });
    return () => window.turnstile?.remove(id);
  }, [scriptReady, siteKey]);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api("/api/auth/login", {
        username,
        password,
        turnstileToken: token,
      });
      onSuccess();
    } catch (e) {
      notify((e as Error).message);
      setToken("");
      window.turnstile?.reset();
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="login-layout">
      <section className="login-story">
        <Brand />
        <div className="login-story-main">
          <div className="login-tag">
            <span className="status-dot" /> HỆ THỐNG BÁO CÁO TẬP TRUNG
          </div>
          <h1>
            Số liệu đầy đủ.
            <br />
            Tổng hợp kịp thời.
          </h1>
          <p>
            Một không gian thống nhất để các đơn vị báo cáo, theo dõi tiến độ và
            tổng hợp kết quả thực hiện.
          </p>
          <div className="story-steps">
            <div>
              <span>01</span>
              <p>
                Chọn kỳ báo cáo<strong>Đúng biểu, đúng thời gian</strong>
              </p>
            </div>
            <div>
              <span>02</span>
              <p>
                Nhập số liệu thuận tiện
                <strong>Tự lưu nháp trên thiết bị</strong>
              </p>
            </div>
            <div>
              <span>03</span>
              <p>
                Rà soát và gửi<strong>Nhận xác nhận từ hệ thống</strong>
              </p>
            </div>
          </div>
        </div>
        <div className="login-story-foot">
          Hệ thống báo cáo nội bộ · Chỉ dành cho tài khoản được cấp
        </div>
      </section>
      <section className="login-form-side">
        <div className="login-card">
          <div className="login-lock">
            <LockKeyhole size={26} />
          </div>
          <div className="eyebrow">CHÀO MỪNG BẠN TRỞ LẠI</div>
          <h2>Đăng nhập hệ thống</h2>
          <p>Sử dụng tài khoản được cấp cho đơn vị của bạn.</p>
          {expired && (
            <div className="alert">
              Đăng nhập để mở dữ liệu và tiếp tục bản nháp.
            </div>
          )}
          <form onSubmit={submit}>
            <label>
              Tên đăng nhập
              <input
                name="username"
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Tên tài khoản đơn vị"
                required
              />
            </label>
            <div className="login-password">
              <label htmlFor="login-password">Mật khẩu</label>
              <div className="login-password-input">
                <input
                  id="login-password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Nhập mật khẩu của bạn"
                  required
                />
                <button
                  type="button"
                  className="icon-button"
                  aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                  aria-controls="login-password"
                  onClick={() => setShowPassword((visible) => !visible)}
                >
                  {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
                </button>
              </div>
            </div>
            {siteKey ? (
              <>
                <Script
                  src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
                  onReady={() => setScriptReady(true)}
                />
                <div id="turnstile" />
              </>
            ) : (
              <div className="login-verify">
                <ShieldCheck size={17} />
                {process.env.NODE_ENV === "development"
                  ? "Môi trường kiểm tra local"
                  : "Cần cấu hình Turnstile để đăng nhập"}
              </div>
            )}
            <button
              className="button full"
              disabled={busy || (!!siteKey && !token)}
            >
              {busy ? "Đang xác minh…" : "Đăng nhập"}
              <ArrowRight size={18} />
            </button>
          </form>
          <p className="login-help">
            Chưa có tài khoản hoặc quên mật khẩu?
            <br />
            Liên hệ quản trị viên để được cấp lại.
          </p>
        </div>
        <div className="login-bottom">
          <ShieldCheck size={14} /> Truy cập được xác thực · Dữ liệu theo từng
          đơn vị
        </div>
      </section>
    </div>
  );
}
export function PasswordForm({
  forced = false,
  onDone,
  notify,
}: {
  forced?: boolean;
  onDone: () => void;
  notify: (s: string) => void;
}) {
  const [oldPassword, setOld] = useState(""),
    [newPassword, setNew] = useState(""),
    [confirm, setConfirm] = useState(""),
    [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (newPassword !== confirm)
      return notify("Hai lần nhập mật khẩu mới chưa khớp.");
    setBusy(true);
    try {
      await api("/api/auth/password", { oldPassword, newPassword });
      setOld("");
      setNew("");
      setConfirm("");
      onDone();
    } catch (e) {
      notify((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="card password-card">
      <div className="section-heading">
        <span className="section-icon">
          <LockKeyhole size={21} />
        </span>
        <div>
          <h2>{forced ? "Đổi mật khẩu lần đầu" : "Đổi mật khẩu"}</h2>
          <p>
            {forced
              ? "Hãy đặt mật khẩu riêng trước khi sử dụng hệ thống."
              : "Các phiên đăng nhập khác sẽ được thu hồi."}
          </p>
        </div>
      </div>
      <form onSubmit={submit}>
        <label>
          Mật khẩu hiện tại
          <input
            type="password"
            value={oldPassword}
            autoComplete="current-password"
            onChange={(e) => setOld(e.target.value)}
            required
          />
        </label>
        <label>
          Mật khẩu mới
          <input
            type="password"
            minLength={12}
            maxLength={72}
            value={newPassword}
            autoComplete="new-password"
            onChange={(e) => setNew(e.target.value)}
            required
          />
          <small>Ít nhất 12 ký tự, tối đa 72 byte.</small>
        </label>
        <label>
          Nhập lại mật khẩu mới
          <input
            type="password"
            value={confirm}
            autoComplete="new-password"
            onChange={(e) => setConfirm(e.target.value)}
            required
          />
        </label>
        <button className="button" disabled={busy}>
          {busy ? "Đang cập nhật…" : "Lưu mật khẩu mới"}
        </button>
      </form>
    </section>
  );
}
export function Modal({
  title,
  close,
  children,
  wide = false,
}: {
  title: string;
  close: () => void;
  children: React.ReactNode;
  wide?: boolean;
}) {
  return (
    <div
      className="modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`modal ${wide ? "wide" : ""}`}
      >
        <div className="modal-heading">
          <h2>{title}</h2>
          <button className="icon-button" onClick={close} aria-label="Đóng">
            <X size={20} />
          </button>
        </div>
        {children}
      </section>
    </div>
  );
}
export function Toast({ text, close }: { text: string; close: () => void }) {
  return (
    <div className="toast" role="status">
      <Bell size={18} />
      <span>{text}</span>
      <button aria-label="Đóng thông báo" onClick={close}>
        <X size={16} />
      </button>
    </div>
  );
}
