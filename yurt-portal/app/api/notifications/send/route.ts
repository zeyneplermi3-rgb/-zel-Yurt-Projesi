import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getFirebaseAdminMessaging, isFirebaseAdminConfigured } from "../../../../lib/firebaseAdmin";

export const runtime = "nodejs";

type NotificationCategory =
  | "menu"
  | "announcements"
  | "laundry_reminder"
  | "laundry_finished"
  | "laundry_booking"
  | "maintenance";

interface SendNotificationBody {
  yurtId?: string;
  targetRole?: "ogrenci" | "yonetici" | "superadmin" | "all";
  targetIdentifier?: string;
  targetName?: string;
  category?: NotificationCategory;
  title: string;
  body: string;
  url?: string;
  data?: Record<string, string>;
}

interface PushTokenRow {
  fcm_token: string;
  preferences?: Partial<Record<NotificationCategory, boolean>> | null;
}

export async function POST(req: NextRequest) {
  try {
    const payload = (await req.json()) as SendNotificationBody;
    const title = (payload?.title || "").trim();
    const body = (payload?.body || "").trim();

    if (!title || !body) {
      return NextResponse.json(
        { ok: false, error: "Bildirim başlığı ve içeriği zorunludur." },
        { status: 400 }
      );
    }

    if (!isFirebaseAdminConfigured()) {
      return NextResponse.json({
        ok: false,
        configured: false,
        sentCount: 0,
        message: "Firebase Admin SDK yapılandırması (FIREBASE_CLIENT_EMAIL / FIREBASE_PRIVATE_KEY) henüz tanımlanmamış.",
      });
    }

    const messaging = getFirebaseAdminMessaging();
    if (!messaging) {
      return NextResponse.json({
        ok: false,
        configured: false,
        sentCount: 0,
        message: "Firebase Admin Messaging başlatılamadı.",
      });
    }

    const supabaseUrl =
      process.env.NEXT_PUBLIC_SUPABASE_URL || "https://pbqiumuzvzlhkbfvlybq.supabase.co";
    const supabaseKey =
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      "sb_publishable_2TIKq45frzizMAzH9t44qw_IymfzwEA";

    if (!supabaseUrl || !supabaseKey) {
      return NextResponse.json(
        { ok: false, error: "Supabase yapılandırması eksik." },
        { status: 500 }
      );
    }

    const supabase = createClient(supabaseUrl, supabaseKey);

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
      return NextResponse.json(
        { ok: false, error: `Token sorgu hatası: ${queryError.message}` },
        { status: 500 }
      );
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
      return NextResponse.json({
        ok: true,
        configured: true,
        totalTokens: 0,
        sentCount: 0,
        failedCount: 0,
      });
    }

    let sentCount = 0;
    let failedCount = 0;
    const invalidTokens: string[] = [];

    const extraData: Record<string, string> = {
      ...(payload.data || {}),
      ...(category ? { category } : {}),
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
        webpush: {
          fcmOptions: {
            link: payload.url || "/",
          },
          notification: {
            icon: "/icon-192.png",
            badge: "/icon-192.png",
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

    return NextResponse.json({
      ok: true,
      configured: true,
      totalTokens: tokens.length,
      sentCount,
      failedCount,
      cleanedTokens: invalidTokens.length,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Bilinmeyen sunucu hatası";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
