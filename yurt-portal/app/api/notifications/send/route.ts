import { NextRequest, NextResponse } from "next/server";
import { dispatchPushNotification, SendNotificationBody } from "../../../../lib/pushServer";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const payload = (await req.json()) as SendNotificationBody;
    if (!(payload?.title || "").trim() || !(payload?.body || "").trim()) {
      return NextResponse.json(
        { ok: false, error: "Bildirim başlığı ve içeriği zorunludur." },
        { status: 400 }
      );
    }

    const result = await dispatchPushNotification(payload);
    if (!result.ok && result.error) {
      return NextResponse.json(result, { status: 500 });
    }
    return NextResponse.json(result);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Bilinmeyen sunucu hatası";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
