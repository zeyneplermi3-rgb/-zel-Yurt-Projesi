import { NextRequest, NextResponse } from "next/server";
import { dispatchPushNotification, SendNotificationBody } from "../../../../lib/pushServer";
import { requireAuth } from "../../../../lib/serverAuth";

export const runtime = "nodejs";

const STUDENT_ALLOWED_CATEGORIES = new Set([
  "maintenance",
  "laundry_booking",
  "laundry_reminder",
  "laundry_finished",
]);

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuth(req, ["ogrenci", "yonetici", "superadmin"]);
    if (!auth.ok) {
      return auth.response;
    }

    const { session } = auth;
    const rawPayload = (await req.json()) as SendNotificationBody;
    if (!(rawPayload?.title || "").trim() || !(rawPayload?.body || "").trim()) {
      return NextResponse.json(
        { ok: false, error: "Bildirim başlığı ve içeriği zorunludur." },
        { status: 400 }
      );
    }

    const safePayload: SendNotificationBody = {
      ...rawPayload,
      title: String(rawPayload.title).trim().slice(0, 160),
      body: String(rawPayload.body).trim().slice(0, 500),
    };

    if (session.role === "ogrenci") {
      if (!safePayload.category || !STUDENT_ALLOWED_CATEGORIES.has(safePayload.category)) {
        return NextResponse.json(
          { ok: false, error: "Öğrenciler yalnızca arıza ve çamaşırhane bildirimlerini tetikleyebilir." },
          { status: 403 }
        );
      }

      // Öğrenciler yalnızca kendi yurduna bildirim tetikleyebilir
      safePayload.yurtId = session.selectedYurtId;

      if (safePayload.category === "maintenance" || safePayload.category === "laundry_booking") {
        safePayload.targetRole = "yonetici";
        safePayload.targetIdentifier = undefined;
        safePayload.targetName = undefined;
      } else {
        // Kendi çamaşırhane başlangıç/bitiş hatırlatması
        safePayload.targetRole = "ogrenci";
        safePayload.targetName = session.name;
        safePayload.targetIdentifier = undefined;
      }
    } else if (session.role === "yonetici") {
      if (safePayload.targetRole === "superadmin") {
        return NextResponse.json(
          { ok: false, error: "Bu hedef role bildirim gönderme yetkiniz bulunmuyor." },
          { status: 403 }
        );
      }
      // Yöneticiler yalnızca kendi yurtlarına bildirim gönderebilir (multi-tenant izolasyon)
      safePayload.yurtId = session.selectedYurtId;
    }

    const result = await dispatchPushNotification(safePayload);
    if (!result.ok && result.error) {
      return NextResponse.json(result, { status: 500 });
    }
    return NextResponse.json(result);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Bilinmeyen sunucu hatası";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
