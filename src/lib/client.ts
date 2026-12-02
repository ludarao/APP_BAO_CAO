"use client";
export async function api(path: string, data?: unknown, method = "POST") {
  let res: Response;
  try {
    res = await fetch(path, {
      ...(data === undefined
        ? {}
        : {
            method,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(data),
          }),
      cache: "no-store",
    });
  } catch {
    throw Object.assign(
      new Error(
        "Chưa kết nối được máy chủ. Hãy thử lại khi có mạng.",
      ),
      { status: 0 },
    );
  }
  const result = await res.json().catch(() => ({
    error: "Máy chủ chưa phản hồi dữ liệu hợp lệ. Hãy thử lại.",
  }));
  if (!res.ok) {
    if (res.status === 401 && !path.includes("/auth/login"))
      window.dispatchEvent(new Event("auth-expired"));
    throw Object.assign(new Error(result.error || "Chưa xử lý được yêu cầu."), {
      status: res.status,
      detail: result.detail,
    });
  }
  return result;
}
