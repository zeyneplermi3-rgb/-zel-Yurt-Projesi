import { createClient, SupabaseClient } from "@supabase/supabase-js";
import { getFirebaseAdminMessaging, isFirebaseAdminConfigured } from "./firebaseAdmin";

export type NotificationCategory =
  | "menu"
  | "announcements"
  | "laundry_reminder"
  | "laundry_finished"
  | "laundry_booking"
  | "maintenance";

export interface SendNotificationBody {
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
}

interface PushTokenRow {
  fcm_token: string;
  preferences?: Partial<Record<NotificationCategory, boolean>> | null;
}

export interface DispatchPushResult {
  ok: boolean;
  configured: boolean;
  totalTokens?: number;
  sentCount: number;
  failedCount?: number;
  cleanedTokens?: number;
  message?: string;
  error?: string;
}

export function createServiceSupabaseClient(): SupabaseClient {
  const supabaseUrl =
    process.env.NEXT_PUBLIC_SUPABASE_URL || "https://pbqiumuzvzlhkbfvlybq.supabase.co";
  const supabaseKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    "sb_publishable_2TIKq45frzizMAzH9t44qw_IymfzwEA";

  return createClient(supabaseUrl, supabaseKey);
}

export async function dispatchPushNotification(
  payload: SendNotificationBody
): Promise<DispatchPushResult> {
  const title = (payload?.title || "").trim();
  const body = (payload?.body || "").trim();

  if (!title || !body) {
    return {
      ok: false,
      configured: true,
      sentCount: 0,
      error: "Bildirim başlığı ve içeriği zorunludur.",
    };
  }

  if (!isFirebaseAdminConfigured()) {
    return {
      ok: false,
      configured: false,
      sentCount: 0,
      message:
        "Firebase Admin SDK yapılandırması (FIREBASE_CLIENT_EMAIL / FIREBASE_PRIVATE_KEY) henüz tanımlanmamış.",
    };
  }

  const messaging = getFirebaseAdminMessaging();
  if (!messaging) {
    return {
      ok: false,
      configured: false,
      sentCount: 0,
      message: "Firebase Admin Messaging başlatılamadı.",
    };
  }

  const supabase = createServiceSupabaseClient();

  const buildQuery = (selectCols: string) => {
    let q = supabase.from("push_tokens").select(selectCols).eq("is_active", true);
    if (payload.yurtId) {
      q = q.eq("yurt_id", payload.yurtId);
    }
    if (payload.targetRole && payload.targetRole !== "all") {
      q = q.eq("user_role", payload.targetRole);
    }
    if (payload.targetIdentifier) {
      q = q.ilike("user_identifier", payload.targetIdentifier.trim());
    }
    if (payload.targetName) {
      q = q.ilike("user_name", payload.targetName.trim());
    }
    return q;
  };

  let rows: PushTokenRow[] | null = null;
  let queryError: { message: string } | null = null;

  const firstTry = await buildQuery("fcm_token, preferences");
  if (firstTry.error && firstTry.error.message?.toLowerCase().includes("preferences")) {
    const fallbackTry = await buildQuery("fcm_token");
    rows = fallbackTry.data as PushTokenRow[] | null;
    queryError = fallbackTry.error;
  } else {
    rows = firstTry.data as PushTokenRow[] | null;
    queryError = firstTry.error;
  }

  if (queryError) {
    return {
      ok: false,
      configured: true,
      sentCount: 0,
      error: `Token sorgu hatası: ${queryError.message}`,
    };
  }

  const category = payload.category;
  const eligibleRows = (rows || []).filter((row) => {
    if (!category || !row.preferences) return true;
    return row.preferences[category] !== false;
  });

  const tokens = Array.from(
    new Set(eligibleRows.map((r) => r.fcm_token).filter(Boolean))
  );

  if (tokens.length === 0) {
    return {
      ok: true,
      configured: true,
      totalTokens: 0,
      sentCount: 0,
      failedCount: 0,
    };
  }

  let sentCount = 0;
  let failedCount = 0;
  const invalidTokens: string[] = [];

  const notificationTag = (payload.tag || payload.data?.tag || "").trim();

  const extraData: Record<string, string> = {
    ...(payload.data || {}),
    ...(category ? { category } : {}),
    ...(notificationTag ? { tag: notificationTag } : {}),
    title,
    body,
    url: payload.url || "/",
  };

  for (let i = 0; i < tokens.length; i += 500) {
    const batch = tokens.slice(i, i + 500);
    const response = await messaging.sendEachForMulticast({
      tokens: batch,
      notification: {
        title,
        body,
      },
      data: extraData,
      android: {
        priority: "high",
      },
      apns: {
        headers: {
          "apns-priority": "10",
        },
      },
      webpush: {
        headers: {
          Urgency: "high",
          TTL: "86400",
        },
        fcmOptions: {
          link: payload.url || "/",
        },
        notification: {
          icon: "/icon-192.png",
          badge: "/icon-192.png",
          ...(notificationTag ? { tag: notificationTag } : {}),
        },
      },
    });

    sentCount += response.successCount;
    failedCount += response.failureCount;

    response.responses.forEach((resp, idx) => {
      if (!resp.success && resp.error?.code) {
        const code = resp.error.code;
        if (
          code === "messaging/registration-token-not-registered" ||
          code === "messaging/invalid-registration-token"
        ) {
          invalidTokens.push(batch[idx]);
        }
      }
    });
  }

  if (invalidTokens.length > 0) {
    await supabase
      .from("push_tokens")
      .update({ is_active: false, updated_at: new Date().toISOString() })
      .in("fcm_token", invalidTokens);
  }

  return {
    ok: true,
    configured: true,
    totalTokens: tokens.length,
    sentCount,
    failedCount,
    cleanedTokens: invalidTokens.length,
  };
}
