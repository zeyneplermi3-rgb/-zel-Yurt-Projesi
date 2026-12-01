"use client";

import { createClient } from "./supabaseClient";
import { requestNotificationPermissionAndGetToken } from "./firebaseClient";
import { Role } from "../types";

const FCM_TOKEN_STORAGE_KEY = "yurtify_fcm_token";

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

  try {
    const supabase = createClient();
    const { error } = await supabase.from("push_tokens").upsert(
      {
        yurt_id: input.yurtId || null,
        user_role: input.userRole,
        user_identifier: input.userIdentifier.trim().toLowerCase(),
        user_name: (input.userName || input.userIdentifier).trim(),
        fcm_token: result.token,
        platform: result.platform,
        is_active: true,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "fcm_token" }
    );

    if (error) {
      return {
        ok: false,
        message: `Cihaz anahtarı veritabanına kaydedilemedi: ${error.message}`,
      };
    }

    if (typeof window !== "undefined") {
      localStorage.setItem(FCM_TOKEN_STORAGE_KEY, result.token);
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

export async function deactivateCurrentPushToken(): Promise<void> {
  if (typeof window === "undefined") return;
  const savedToken = localStorage.getItem(FCM_TOKEN_STORAGE_KEY);
  if (!savedToken) return;

  try {
    const supabase = createClient();
    await supabase
      .from("push_tokens")
      .update({ is_active: false, updated_at: new Date().toISOString() })
      .eq("fcm_token", savedToken);
  } catch {
    // Çıkış işlemini engelleme
  } finally {
    localStorage.removeItem(FCM_TOKEN_STORAGE_KEY);
  }
}

export async function sendPushNotification(params: {
  yurtId?: string;
  targetRole?: "ogrenci" | "yonetici" | "superadmin" | "all";
  targetIdentifier?: string;
  targetName?: string;
  title: string;
  body: string;
  url?: string;
  data?: Record<string, string>;
}): Promise<void> {
  try {
    await fetch("/api/notifications/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(params),
    });
  } catch {
    // Bildirim hatası ana akışı durdurmaz
  }
}
