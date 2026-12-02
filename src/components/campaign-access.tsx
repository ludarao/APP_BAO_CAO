"use client";

import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { LockKeyhole, LogOut } from "lucide-react";
import Script from "next/script";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client";

declare global {
  interface Window {
    turnstile?: {
      render: (container: HTMLElement, options: Record<string, unknown>) => string;
      reset: (id: string) => void;
      remove: (id: string) => void;
    };
  }
}

export default function CampaignAccess({ mode }: { mode: "login" | "password" | "dashboard" }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [scriptReady, setScriptReady] = useState(false);
  const [token, setToken] = useState("");
  const widget = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string>(null);
  const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;

  useEffect(() => {
    if (mode !== "login" || !siteKey || !scriptReady || !widget.current || !window.turnstile) return;
    const id = window.turnstile.render(widget.current, {
      sitekey: siteKey,
      action: "login",
      language: "vi",
      size: window.innerWidth < 420 ? "compact" : "normal",
      callback: (value: string) => setToken(value),
      "expired-callback": () => setToken(""),
      "error-callback": () => setToken(""),
    });
    widgetId.current = id;
    return () => {
      window.turnstile?.remove(id);
      widgetId.current = null;
    };
  }, [mode, scriptReady, siteKey]);

  useEffect(() => {
    if (mode !== "dashboard") return;
    function refresh() { router.refresh(); }
    window.addEventListener("auth-expired", refresh);
    return () => window.removeEventListener("auth-expired", refresh);
  }, [mode, router]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      if (mode === "login") {
        await api("/api/auth/login", {
          username: fields.get("username"),
          password: fields.get("password"),
          turnstileToken: token,
        });
      } else {
        await api("/api/auth/password", {
          oldPassword: fields.get("password"),
          newPassword: fields.get("newPassword"),
        });
      }
      router.refresh();
    } catch (cause) {
      setError((cause as Error).message);
      if (widgetId.current) {
        setToken("");
        window.turnstile?.reset(widgetId.current);
      }
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    setBusy(true);
    setError("");
    try {
      await api("/api/auth/logout", {});
      setToken("");
      router.refresh();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (mode === "dashboard") {
    return (
      <div className="dashboard-actions">
        {error && <p className="alert warning" role="alert">{error}</p>}
        <button className="button secondary" type="button" onClick={logout} disabled={busy}>
          <LogOut aria-hidden size={16} /> Đăng xuất
        </button>
      </div>
    );
  }

  const login = mode === "login";
  return (
    <section className="campaign-access" aria-labelledby="campaign-access-title">
      <LockKeyhole aria-hidden size={24} />
      <h1 id="campaign-access-title">Dashboard chiến dịch 15 ngày đêm</h1>
      <p>{login ? "Đăng nhập quản trị để xem số liệu và nhập chỉ tiêu." : "Đổi mật khẩu để mở bảng tổng hợp."}</p>
      {error && <p className="alert warning" role="alert">{error}</p>}
      <form key={mode} onSubmit={submit}>
        {login && <label>Tên đăng nhập<input name="username" autoComplete="username" required maxLength={100} /></label>}
        <label>
          {login ? "Mật khẩu" : "Mật khẩu hiện tại"}
          <input name="password" type="password" autoComplete="current-password" required maxLength={200} />
        </label>
        {!login && <label>Mật khẩu mới<input name="newPassword" type="password" autoComplete="new-password" required minLength={12} maxLength={72} /></label>}
        {login && siteKey && (
          <>
            <Script src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit" onReady={() => setScriptReady(true)} />
            <div ref={widget} />
          </>
        )}
        <button className="button" disabled={busy || (login && !!siteKey && !token)}>
          {busy ? "Đang xử lý…" : login ? "Đăng nhập" : "Đổi mật khẩu"}
        </button>
      </form>
    </section>
  );
}
