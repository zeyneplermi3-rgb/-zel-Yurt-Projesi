"use client";

export interface PortalMutateResult<T = unknown> {
  ok: boolean;
  data?: T;
  error?: string;
}

export async function portalMutate<T = unknown>(
  action: string,
  payload: Record<string, unknown>
): Promise<PortalMutateResult<T>> {
  try {
    const res = await fetch("/api/portal/mutate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ action, payload }),
    });
    const json = (await res.json().catch(() => ({}))) as PortalMutateResult<T>;
    if (!res.ok) {
      return {
        ok: false,
        error: json?.error || `Sunucu hatası (${res.status})`,
      };
    }
    return {
      ok: json?.ok !== false,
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
