"use client";

import { isIosNonStandalone, requestNotificationPermissionAndGetToken } from "./firebaseClient";
import { getTabAuthHeaders } from "./portalClient";
import { Role } from "../types";

const FCM_TOKEN_STORAGE_KEY = "yurtify_fcm_token";
const NOTIFICATION_PREFS_STORAGE_KEY = "yurtify_notification_prefs";
const PUSH_OPTED_OUT_STORAGE_KEY = "yurtify_push_opted_out";

export function isPushOptedOut(): boolean {
  if (typeof window === "undefined") return false;
  return localStorage.getItem(PUSH_OPTED_OUT_STORAGE_KEY) === "1";
}

export type NotificationCategory =
  | "menu"
  | "announcements"
  | "laundry_reminder"
  | "laundry_finished"
  | "laundry_booking"
  | "maintenance";

export interface NotificationPreferences {
  menu: boolean;
  announcements: boolean;
  laundry_reminder: boolean;
  laundry_finished: boolean;
  laundry_booking: boolean;
  maintenance: boolean;
}

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  menu: true,
  announcements: true,
  laundry_reminder: true,
  laundry_finished: true,
  laundry_booking: true,
  maintenance: true,
};

export function getNotificationPreferences(): NotificationPreferences {
  if (typeof window === "undefined") {
    return { ...DEFAULT_NOTIFICATION_PREFERENCES };
  }
  try {
    const raw = localStorage.getItem(NOTIFICATION_PREFS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_NOTIFICATION_PREFERENCES };
    const parsed = JSON.parse(raw);
    return {
      menu: parsed?.menu !== false,
      announcements: parsed?.announcements !== false,
      laundry_reminder: parsed?.laundry_reminder !== false && parsed?.laundry !== false,
      laundry_finished: parsed?.laundry_finished !== false && parsed?.laundry !== false,
      laundry_booking: parsed?.laundry_booking !== false && parsed?.laundry !== false,
      maintenance: parsed?.maintenance !== false,
    };
  } catch {
    return { ...DEFAULT_NOTIFICATION_PREFERENCES };
  }
}

export async function saveNotificationPreferences(
  prefs: NotificationPreferences
): Promise<{ ok: boolean; syncedToDb: boolean }> {
  if (typeof window !== "undefined") {
    localStorage.setItem(NOTIFICATION_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  }

  if (typeof window === "undefined") {
    return { ok: true, syncedToDb: false };
  }

  const savedToken = localStorage.getItem(FCM_TOKEN_STORAGE_KEY);
  if (!savedToken) {
    return { ok: true, syncedToDb: false };
  }

  try {
    const res = await fetch("/api/notifications/token", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...getTabAuthHeaders() },
      credentials: "include",
      body: JSON.stringify({
        action: "save_prefs",
        fcmToken: savedToken,
        preferences: prefs,
      }),
    });
    return { ok: true, syncedToDb: res.ok };
  } catch {
    return { ok: true, syncedToDb: false };
  }
}

export interface RegisterTokenInput {
  yurtId?: string;
  userRole: Role;
  userIdentifier: string;
  userName?: string;
}

export async function registerDevicePushToken(input: RegisterTokenInput): Promise<{
  ok: boolean;
  message: string;
  token?: string;
}> {
  const result = await requestNotificationPermissionAndGetToken();
  if (!result.ok) {
    return { ok: false, message: result.message };
  }

  const prefs = getNotificationPreferences();

  try {
    const registerWithTimeout = async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12000);
      try {
        return await fetch("/api/notifications/token", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...getTabAuthHeaders() },
          credentials: "include",
          signal: controller.signal,
          body: JSON.stringify({
            action: "register",
            fcmToken: result.token,
            platform: result.platform,
            preferences: prefs,
          }),
        });
      } finally {
        clearTimeout(timer);
      }
    };

    const res = await registerWithTimeout();
    if (!res.ok) {
      const errJson = (await res.json().catch(() => ({}))) as { error?: string };
      return {
        ok: false,
        message: `Cihaz anahtarı veritabanına kaydedilemedi: ${errJson?.error || res.status}`,
      };
    }

    if (typeof window !== "undefined") {
      localStorage.setItem(FCM_TOKEN_STORAGE_KEY, result.token);
      localStorage.removeItem(PUSH_OPTED_OUT_STORAGE_KEY);
      window.dispatchEvent(new Event("yurtify-push-token-updated"));
    }

    return {
      ok: true,
      message: "Bildirimler bu cihaz için başarıyla etkinleştirildi.",
      token: result.token,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Bilinmeyen hata";
    return { ok: false, message: `Bildirim kaydı başarısız: ${msg}` };
  }
}

export async function syncPushTokenIfPermitted(input: RegisterTokenInput): Promise<boolean> {
  if (typeof window === "undefined") return false;
  if (isIosNonStandalone()) return false;
  if (!("Notification" in window) || Notification.permission !== "granted") return false;
  if (localStorage.getItem(PUSH_OPTED_OUT_STORAGE_KEY) === "1") return false;

  const res = await registerDevicePushToken(input);
  return res.ok;
}

export async function deactivateCurrentPushToken(options?: { explicitOptOut?: boolean }): Promise<void> {
  if (typeof window === "undefined") return;
  if (options?.explicitOptOut) {
    localStorage.setItem(PUSH_OPTED_OUT_STORAGE_KEY, "1");
  }
  const savedToken = localStorage.getItem(FCM_TOKEN_STORAGE_KEY);
  if (!savedToken) {
    window.dispatchEvent(new Event("yurtify-push-token-updated"));
    return;
  }

  try {
    await fetch("/api/notifications/token", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...getTabAuthHeaders() },
      credentials: "include",
      body: JSON.stringify({
        action: "deactivate",
        fcmToken: savedToken,
      }),
    });
  } catch {
    // Çıkış işlemini engelleme
  } finally {
    localStorage.removeItem(FCM_TOKEN_STORAGE_KEY);
    window.dispatchEvent(new Event("yurtify-push-token-updated"));
  }
}

export async function sendPushNotification(params: {
  yurtId?: string;
  targetRole?: "ogrenci" | "yonetici" | "superadmin" | "all";
  targetIdentifier?: string;
  targetName?: string;
  category?: NotificationCategory;
  title: string;
  body: string;
  url?: string;
  tag?: string;
  data?: Record<string, string>;
}): Promise<void> {
  try {
    await fetch("/api/notifications/send", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...getTabAuthHeaders() },
      credentials: "include",
      body: JSON.stringify(params),
    });
  } catch {
    // Bildirim hatası ana akışı durdurmaz
  }
}
