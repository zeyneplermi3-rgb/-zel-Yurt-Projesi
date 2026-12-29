import { NextRequest, NextResponse } from "next/server";
import { createServiceSupabaseClient } from "../../../../lib/pushServer";
import { requireAuth } from "../../../../lib/serverAuth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface TokenBody {
  action?: "register" | "save_prefs" | "deactivate";
  fcmToken?: string;
  platform?: string;
  preferences?: Record<string, boolean>;
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, ["ogrenci", "yonetici", "superadmin"]);
  if (!auth.ok) {
    return auth.response;
  }

  const { session } = auth;

  try {
    const body = (await req.json()) as TokenBody;
    const action = body?.action;
    const fcmToken = (body?.fcmToken || "").trim();

    if (!fcmToken) {
      return NextResponse.json(
        { ok: false, error: "Geçersiz cihaz anahtarı." },
        { status: 400 }
      );
    }

    const supabase = createServiceSupabaseClient();

    if (action === "register") {
      const basePayload = {
        yurt_id: session.selectedYurtId || null,
        user_role: session.role,
        user_identifier: (session.identifier || session.details || session.name)
          .trim()
          .toLowerCase(),
        user_name: session.name.trim(),
        fcm_token: fcmToken,
        platform: body.platform || "web",
        is_active: true,
        updated_at: new Date().toISOString(),
      };

      let { error } = await supabase
        .from("push_tokens")
        .upsert(
          { ...basePayload, preferences: body.preferences || {} },
          { onConflict: "fcm_token" }
        );

      if (error && error.message?.toLowerCase().includes("preferences")) {
        const retry = await supabase
          .from("push_tokens")
          .upsert(basePayload, { onConflict: "fcm_token" });
        error = retry.error;
      }

      if (error) {
        console.error("notifications/token register error:", error);
        return NextResponse.json(
          { ok: false, error: "Bildirim anahtarı kaydedilemedi." },
          { status: 400 }
        );
      }

      return NextResponse.json({ ok: true });
    }

    const sessionIdent = (session.identifier || session.details || session.name)
      .trim()
      .toLowerCase();

    if (action === "save_prefs") {
      const { error } = await supabase
        .from("push_tokens")
        .update({
          preferences: body.preferences || {},
          updated_at: new Date().toISOString(),
        })
        .eq("fcm_token", fcmToken)
        .eq("user_identifier", sessionIdent);

      if (error) {
        console.error("notifications/token save_prefs error:", error);
        return NextResponse.json(
          { ok: false, error: "Bildirim tercihleri kaydedilemedi." },
          { status: 400 }
        );
      }
      return NextResponse.json({ ok: true });
    }

    if (action === "deactivate") {
      const { error } = await supabase
        .from("push_tokens")
        .update({ is_active: false, updated_at: new Date().toISOString() })
        .eq("fcm_token", fcmToken)
        .eq("user_identifier", sessionIdent);

      if (error) {
        console.error("notifications/token deactivate error:", error);
        return NextResponse.json(
          { ok: false, error: "Bildirim kaydı devre dışı bırakılamadı." },
          { status: 400 }
        );
      }
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json(
      { ok: false, error: "Geçersiz token işlemi." },
      { status: 400 }
    );
  } catch (err) {
    console.error("notifications/token error:", err);
    return NextResponse.json(
      { ok: false, error: "Sunucu hatası." },
      { status: 500 }
    );
  }
}
