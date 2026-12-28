"use client";

export const TAB_AUTH_STORAGE_KEY = "yurtify_tab_token";
export const TAB_AUTH_HEADER_NAME = "x-yurtify-tab-token";

export interface PortalMutateResult<T = unknown> {
  ok: boolean;
  data?: T;
  error?: string;
  status?: number;
}

export function getTabAuthHeaders(): Record<string, string> {
  if (typeof window === "undefined") return {};
  try {
    const token = sessionStorage.getItem(TAB_AUTH_STORAGE_KEY);
    if (token) {
      return { [TAB_AUTH_HEADER_NAME]: token };
    }
  } catch {
    // sessionStorage erişilemezse cookie ile devam et
  }
  return {};
}

export function setTabAuthToken(token?: string | null): void {
  if (typeof window === "undefined") return;
  try {
    if (token) {
      sessionStorage.setItem(TAB_AUTH_STORAGE_KEY, token);
    } else {
      sessionStorage.removeItem(TAB_AUTH_STORAGE_KEY);
    }
  } catch {
    // Yoksay
  }
}

export async function portalMutate<T = unknown>(
  action: string,
  payload: Record<string, unknown>
): Promise<PortalMutateResult<T>> {
  try {
    const res = await fetch("/api/portal/mutate", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...getTabAuthHeaders(),
      },
      credentials: "include",
      body: JSON.stringify({ action, payload }),
    });
    const json = (await res.json().catch(() => ({}))) as PortalMutateResult<T>;
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        error: json?.error || `Sunucu hatası (${res.status})`,
      };
    }
    return {
      ok: json?.ok !== false,
      status: res.status,
      data: json?.data,
      error: json?.error,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Sunucuya bağlanılamadı.",
    };
  }
}
