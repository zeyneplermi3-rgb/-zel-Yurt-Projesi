import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { createServiceSupabaseClient, dispatchPushNotification } from "../../../../lib/pushServer";
import { getServerSession } from "../../../../lib/serverAuth";
import { cleanMachineName, normalizeDateStr, parseSlotMinutes } from "../../../../lib/laundryUtils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface DbLaundryRow {
  id: string;
  yurt_id: string | null;
  ogrenci_ad: string | null;
  oda_no: string | null;
  makine_no: string | null;
  tarih: string | null;
  saat_araligi: string | null;
  durum: string | null;
  not_bilgisi: string | null;
}

function getIstanbulNow(): { dateStr: string; minutes: number; timeStr: string } {
  const now = new Date();
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Istanbul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(now);

  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== "literal") map[p.type] = p.value;
  }

  const hourNum = Number(map.hour || "0") % 24;
  const minNum = Number(map.minute || "0");
  return {
    dateStr: `${map.year}-${map.month}-${map.day}`,
    minutes: hourNum * 60 + minNum,
    timeStr: `${String(hourNum).padStart(2, "0")}:${String(minNum).padStart(2, "0")}`,
  };
}

function safeSecretMatch(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length || a.length === 0) return false;
  return crypto.timingSafeEqual(a, b);
}

async function runLaundryScheduleCheck(req: NextRequest) {
  const session = await getServerSession(req);
  const isSuperAdminSession = session?.role === "superadmin";

  const cronSecret = process.env.CRON_SECRET?.trim() || "";
  if (!isSuperAdminSession) {
    if (!cronSecret) {
      return NextResponse.json(
        { ok: false, error: "Yetkisiz istek. Cron güvenlik anahtarı (CRON_SECRET) yapılandırılmamış." },
        { status: 401 }
      );
    }
    const authHeader = req.headers.get("authorization") || "";
    const bearerToken = authHeader.startsWith("Bearer ")
      ? authHeader.slice(7).trim()
      : "";
    const querySecret = req.nextUrl.searchParams.get("secret")?.trim() || "";

    const isAuthorizedSecret =
      safeSecretMatch(bearerToken, cronSecret) ||
      safeSecretMatch(querySecret, cronSecret);

    if (!isAuthorizedSecret) {
      return NextResponse.json({ ok: false, error: "Yetkisiz istek." }, { status: 401 });
    }
  }

  try {
    const supabase = createServiceSupabaseClient();
    const istanbul = getIstanbulNow();

    const { data, error } = await supabase
      .from("camasirhane_randevular")
      .select("id, yurt_id, ogrenci_ad, oda_no, makine_no, tarih, saat_araligi, durum, not_bilgisi")
      .in("durum", ["Sırada", "Yıkanıyor"]);

    if (error) {
      return NextResponse.json(
        { ok: false, error: `Randevu sorgu hatası: ${error.message}` },
        { status: 500 }
      );
    }

    const rows = (data || []) as DbLaundryRow[];
    let checked = 0;
    let startedCount = 0;
    let finishedCount = 0;
    let remindedCount = 0;
    let pushSentTotal = 0;

    for (const row of rows) {
      checked++;
      if (!row.ogrenci_ad || row.not_bilgisi?.includes("Yedek")) {
        continue;
      }

      const slotDate = row.tarih ? normalizeDateStr(row.tarih) : istanbul.dateStr;
      const { startMinutes, endMinutes, formattedRange } = parseSlotMinutes(row.saat_araligi || "");
      const machineLabel = cleanMachineName(row.makine_no || "");

      const isPastDate = slotDate < istanbul.dateStr;
      const isToday = slotDate === istanbul.dateStr;
      const isOvernightWrap =
        isPastDate && endMinutes >= 24 * 60 && istanbul.minutes >= endMinutes - 24 * 60;
      const isOverdueOvernight = isOvernightWrap && row.durum === "Yıkanıyor";

      if (isPastDate || (isToday && istanbul.minutes >= endMinutes)) {
        const { data: updatedRows, error: updateErr } = await supabase
          .from("camasirhane_randevular")
          .update({ durum: "Tamamlandı" })
          .eq("id", row.id)
          .in("durum", ["Sırada", "Yıkanıyor"])
          .select("id");

        if (!updateErr && updatedRows && updatedRows.length > 0) {
          finishedCount++;
          if (isToday || isOverdueOvernight) {
            const pushRes = await dispatchPushNotification({
              yurtId: row.yurt_id || undefined,
              targetRole: "ogrenci",
              targetName: row.ogrenci_ad,
              category: "laundry_finished",
              title: "Çamaşırınız Tamamlandı",
              body: `${machineLabel} (${formattedRange}) yıkamayı tamamladı. Çamaşırlarınızı alabilirsiniz.`,
              url: "/",
              tag: `laundry-finished-${row.id}`,
            });
            pushSentTotal += pushRes.sentCount || 0;
          }
        }
        continue;
      }

      if (!isToday) {
        continue;
      }

      if (row.durum === "Sırada" && istanbul.minutes >= startMinutes && istanbul.minutes < endMinutes) {
        const { data: updatedRows, error: updateErr } = await supabase
          .from("camasirhane_randevular")
          .update({ durum: "Yıkanıyor" })
          .eq("id", row.id)
          .eq("durum", "Sırada")
          .select("id");

        if (!updateErr && updatedRows && updatedRows.length > 0) {
          startedCount++;
          const pushRes = await dispatchPushNotification({
            yurtId: row.yurt_id || undefined,
            targetRole: "ogrenci",
            targetName: row.ogrenci_ad,
            category: "laundry_reminder",
            title: "Çamaşırhane Sıranız Başladı",
            body: `${machineLabel} (${formattedRange}) kullanım sıranız başladı.`,
            url: "/",
            tag: `laundry-started-${row.id}`,
          });
          pushSentTotal += pushRes.sentCount || 0;
        }
        continue;
      }

      const minutesUntilStart = startMinutes - istanbul.minutes;
      if (
        row.durum === "Sırada" &&
        minutesUntilStart > 0 &&
        minutesUntilStart <= 15 &&
        !row.not_bilgisi?.includes("Hatırlatıldı")
      ) {
        const updatedNote = row.not_bilgisi
          ? `${row.not_bilgisi} • Hatırlatıldı`
          : "Asil Randevu • Hatırlatıldı";

        const { data: updatedRows, error: noteErr } = await supabase
          .from("camasirhane_randevular")
          .update({ not_bilgisi: updatedNote })
          .eq("id", row.id)
          .eq("durum", "Sırada")
          .select("id");

        if (!noteErr && updatedRows && updatedRows.length > 0) {
          remindedCount++;
          const pushRes = await dispatchPushNotification({
            yurtId: row.yurt_id || undefined,
            targetRole: "ogrenci",
            targetName: row.ogrenci_ad,
            category: "laundry_reminder",
            title: "Çamaşırhane Sıranıza Az Kaldı",
            body: `${machineLabel} (${formattedRange}) kullanım sıranız ${minutesUntilStart} dakika sonra başlayacaktır.`,
            url: "/",
            tag: `laundry-reminder-${row.id}`,
          });
          pushSentTotal += pushRes.sentCount || 0;
        }
      }
    }

    return NextResponse.json({
      ok: true,
      istanbulTime: `${istanbul.dateStr} ${istanbul.timeStr}`,
      checked,
      remindedCount,
      startedCount,
      finishedCount,
      pushSentTotal,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Bilinmeyen sunucu hatası";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  return runLaundryScheduleCheck(req);
}

export async function POST(req: NextRequest) {
  return runLaundryScheduleCheck(req);
}
