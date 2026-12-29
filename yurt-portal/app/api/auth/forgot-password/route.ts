import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { isMailerConfigured, sendEmail } from "../../../../lib/mailer";
import { getClientIp, hashPassword } from "../../../../lib/serverAuth";

export const runtime = "nodejs";

type ForgotPasswordRole = "ogrenci" | "yonetici";

interface ForgotPasswordBody {
  email?: string;
  role?: ForgotPasswordRole;
}

interface StudentDbRow {
  id: string;
  ad_soyad: string;
  eposta: string | null;
  sifre: string | null;
  gecici_sifre_mi: boolean | null;
  gecici_sifre_son_kullanma: string | null;
}

interface YurtDbRow {
  id: string;
  ad: string;
  yetkili_ad: string | null;
  yetkili_eposta: string | null;
  admin_sifre: string | null;
  gecici_sifre_mi: boolean | null;
  gecici_sifre_son_kullanma: string | null;
}

const EMAIL_COOLDOWN_MS = 60 * 1000;
const IP_WINDOW_MS = 5 * 60 * 1000;
const IP_MAX_ATTEMPTS = 12;
const TEMP_PASSWORD_TTL_MINUTES = 30;

const emailCooldownMap = new Map<string, number>();
const ipAttemptMap = new Map<string, { count: number; resetAt: number }>();

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function generateTemporaryPassword(length = 8): string {
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const lower = "abcdefghjkmnpqrstuvwxyz";
  const digits = "23456789";
  const all = upper + lower + digits;

  const chars: string[] = [
    upper[crypto.randomInt(upper.length)],
    lower[crypto.randomInt(lower.length)],
    digits[crypto.randomInt(digits.length)],
  ];

  for (let i = chars.length; i < length; i++) {
    chars.push(all[crypto.randomInt(all.length)]);
  }

  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }

  return chars.join("");
}

function buildResetEmail(params: {
  recipientName: string;
  roleLabel: string;
  tempPassword: string;
  ttlMinutes: number;
  yurtName?: string;
}) {
  const safeName = escapeHtml(params.recipientName);
  const safeRole = escapeHtml(params.roleLabel);
  const safePass = escapeHtml(params.tempPassword);
  const safeYurt = params.yurtName ? escapeHtml(params.yurtName) : "";

  const text = [
    `Merhaba ${params.recipientName},`,
    "",
    `Yurtify (${params.roleLabel}) hesabiniz icin gecici giris sifreniz olusturuldu.`,
    params.yurtName ? `Yurt: ${params.yurtName}` : "",
    "",
    `Gecici Sifreniz: ${params.tempPassword}`,
    "",
    `Bu gecici sifre ${params.ttlMinutes} dakika boyunca gecerlidir.`,
    "Giris yaptiktan sonra guvenliginiz icin yeni bir kalici sifre belirlemeniz istenecektir.",
    "",
    "Eger bu talebi siz olusturmadiysaniz lutfen yurt yonetiminizle iletisime geciniz.",
  ]
    .filter(Boolean)
    .join("\n");

  const html = `
<!DOCTYPE html>
<html lang="tr">
<head><meta charset="utf-8" /></head>
<body style="margin:0;padding:0;background-color:#F8FAFC;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0F172A;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:480px;background-color:#FFFFFF;border:1px solid #E2E8F0;border-radius:16px;overflow:hidden;">
          <tr>
            <td style="background-color:#0284C7;padding:20px 24px;color:#FFFFFF;">
              <div style="font-size:18px;font-weight:800;letter-spacing:-0.02em;">Yurtify</div>
              <div style="font-size:12px;opacity:0.9;margin-top:2px;">Şifre Sıfırlama Doğrulaması</div>
            </td>
          </tr>
          <tr>
            <td style="padding:24px;">
              <p style="margin:0 0 12px;font-size:14px;line-height:1.5;color:#0F172A;">
                Merhaba <strong>${safeName}</strong>,
              </p>
              <p style="margin:0 0 16px;font-size:13px;line-height:1.6;color:#475569;">
                <strong>${safeRole}</strong> hesabınız için geçici giriş şifreniz oluşturuldu.${safeYurt ? ` (${safeYurt})` : ""}
              </p>
              <div style="background-color:#F0F9FF;border:1px solid #BAE6FD;border-radius:12px;padding:16px;text-align:center;margin:0 0 18px;">
                <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#0369A1;margin-bottom:6px;">
                  Geçici Şifreniz
                </div>
                <div style="font-size:24px;font-weight:800;letter-spacing:0.12em;color:#0F172A;font-family:monospace;">
                  ${safePass}
                </div>
              </div>
              <p style="margin:0 0 10px;font-size:12.5px;line-height:1.6;color:#475569;">
                Bu geçici şifre <strong>${params.ttlMinutes} dakika</strong> boyunca geçerlidir. Giriş yaptıktan sonra güvenliğiniz için yeni ve kalıcı bir şifre belirlemeniz zorunludur.
              </p>
              <p style="margin:16px 0 0;font-size:11.5px;line-height:1.5;color:#64748B;border-top:1px solid #E2E8F0;padding-top:14px;">
                Bu talebi siz oluşturmadıysanız lütfen bu e-postayı dikkate almayınız ve yöneticinize bilgi veriniz.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`.trim();

  return { text, html };
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as ForgotPasswordBody;
    const cleanEmail = (body?.email || "").trim().toLowerCase();
    const role: ForgotPasswordRole =
      body?.role === "yonetici" ? "yonetici" : "ogrenci";

    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return NextResponse.json(
        { ok: false, error: "Lütfen geçerli bir e-posta adresi giriniz." },
        { status: 400 }
      );
    }

    if (!isMailerConfigured()) {
      return NextResponse.json(
        {
          ok: false,
          configured: false,
          error:
            "E-posta gönderim servisi henüz yapılandırılmamış. Lütfen sistem yöneticisi ile iletişime geçiniz.",
        },
        { status: 503 }
      );
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!supabaseUrl || !serviceRoleKey) {
      return NextResponse.json(
        { ok: false, error: "Sunucu veritabanı yapılandırması eksik." },
        { status: 500 }
      );
    }

    const now = Date.now();
    const clientIp = getClientIp(req);
    const ipEntry = ipAttemptMap.get(clientIp);
    if (ipEntry && now < ipEntry.resetAt) {
      if (ipEntry.count >= IP_MAX_ATTEMPTS) {
        return NextResponse.json(
          {
            ok: false,
            error:
              "Çok fazla şifre sıfırlama denemesi yapıldı. Lütfen birkaç dakika sonra tekrar deneyiniz.",
          },
          { status: 429 }
        );
      }
      ipEntry.count += 1;
    } else {
      ipAttemptMap.set(clientIp, { count: 1, resetAt: now + IP_WINDOW_MS });
    }

    const cooldownKey = `${role}:${cleanEmail}`;
    const lastSentAt = emailCooldownMap.get(cooldownKey);
    if (lastSentAt && now - lastSentAt < EMAIL_COOLDOWN_MS) {
      const waitSec = Math.ceil((EMAIL_COOLDOWN_MS - (now - lastSentAt)) / 1000);
      return NextResponse.json(
        {
          ok: false,
          retryAfter: waitSec,
          error: `Yeni bir geçici şifre istemeden önce lütfen ${waitSec} saniye bekleyiniz.`,
        },
        { status: 429 }
      );
    }

    const supabase = createClient(supabaseUrl, serviceRoleKey);
    const tempPassword = generateTemporaryPassword(8);
    const hashedTempPassword = hashPassword(tempPassword);
    const expiresAt = new Date(
      now + TEMP_PASSWORD_TTL_MINUTES * 60 * 1000
    ).toISOString();

    if (role === "ogrenci") {
      const { data: rows, error: queryError } = await supabase
        .from("ogrenciler")
        .select("id, ad_soyad, eposta, sifre, gecici_sifre_mi, gecici_sifre_son_kullanma")
        .ilike("eposta", escapeLike(cleanEmail));

      if (queryError) {
        console.error("forgot-password student query error:", queryError);
        return NextResponse.json(
          { ok: false, error: "Hesap sorgulama sırasında bir hata oluştu." },
          { status: 500 }
        );
      }

      const matched = ((rows || []) as StudentDbRow[]).filter(
        (r) => (r.eposta || "").trim().toLowerCase() === cleanEmail
      );

      if (matched.length === 0) {
        emailCooldownMap.set(cooldownKey, now);
        return NextResponse.json({
          ok: true,
          message:
            "Eğer bu e-posta adresi sistemimizde kayıtlıysa geçici giriş şifreniz gönderilmiştir.",
        });
      }

      const targetIds = matched.map((m) => m.id);
      const { error: updateError } = await supabase
        .from("ogrenciler")
        .update({
          sifre: hashedTempPassword,
          gecici_sifre_mi: true,
          gecici_sifre_son_kullanma: expiresAt,
        })
        .in("id", targetIds);

      if (updateError) {
        console.error("forgot-password student update error:", updateError);
        return NextResponse.json(
          { ok: false, error: "Şifre güncellenemedi. Lütfen tekrar deneyiniz." },
          { status: 500 }
        );
      }

      try {
        const primary = matched[0];
        const emailContent = buildResetEmail({
          recipientName: primary.ad_soyad || "Öğrenci",
          roleLabel: "Öğrenci Portalı",
          tempPassword,
          ttlMinutes: TEMP_PASSWORD_TTL_MINUTES,
        });

        await sendEmail({
          to: cleanEmail,
          subject: "Yurtify - Geçici Giriş Şifreniz",
          html: emailContent.html,
          text: emailContent.text,
        });
      } catch (mailErr) {
        for (const prev of matched) {
          await supabase
            .from("ogrenciler")
            .update({
              sifre: prev.sifre,
              gecici_sifre_mi: prev.gecici_sifre_mi ?? false,
              gecici_sifre_son_kullanma: prev.gecici_sifre_son_kullanma ?? null,
            })
            .eq("id", prev.id);
        }
        console.error("E-posta gönderim hatası (ogrenci):", mailErr);
        return NextResponse.json(
          {
            ok: false,
            error:
              "E-posta gönderilemedi. Lütfen daha sonra tekrar deneyiniz veya yöneticinize bilgi veriniz.",
          },
          { status: 500 }
        );
      }

      emailCooldownMap.set(cooldownKey, now);
      return NextResponse.json({
        ok: true,
        message:
          "Eğer bu e-posta adresi sistemimizde kayıtlıysa geçici giriş şifreniz gönderilmiştir.",
      });
    }

    // Yurt Müdürü (yonetici) akışı
    const { data: yurtRows, error: yurtQueryErr } = await supabase
      .from("yurtlar")
      .select(
        "id, ad, yetkili_ad, yetkili_eposta, admin_sifre, gecici_sifre_mi, gecici_sifre_son_kullanma"
      )
      .ilike("yetkili_eposta", escapeLike(cleanEmail));

    if (yurtQueryErr) {
      console.error("forgot-password yurt query error:", yurtQueryErr);
      return NextResponse.json(
        { ok: false, error: "Hesap sorgulama sırasında bir hata oluştu." },
        { status: 500 }
      );
    }

    const matchedYurtlar = ((yurtRows || []) as YurtDbRow[]).filter(
      (y) => (y.yetkili_eposta || "").trim().toLowerCase() === cleanEmail
    );

    if (matchedYurtlar.length === 0) {
      emailCooldownMap.set(cooldownKey, now);
      return NextResponse.json({
        ok: true,
        message:
          "Eğer bu e-posta adresi sistemimizde kayıtlıysa geçici giriş şifreniz gönderilmiştir.",
      });
    }

    const yurtIds = matchedYurtlar.map((y) => y.id);
    const { error: yurtUpdateErr } = await supabase
      .from("yurtlar")
      .update({
        admin_sifre: hashedTempPassword,
        gecici_sifre_mi: true,
        gecici_sifre_son_kullanma: expiresAt,
      })
      .in("id", yurtIds);

    if (yurtUpdateErr) {
      console.error("forgot-password yurt update error:", yurtUpdateErr);
      return NextResponse.json(
        { ok: false, error: "Şifre güncellenemedi. Lütfen tekrar deneyiniz." },
        { status: 500 }
      );
    }

    try {
      const primaryYurt = matchedYurtlar[0];
      const emailContent = buildResetEmail({
        recipientName: primaryYurt.yetkili_ad || "Yurt Müdürü",
        roleLabel: "Yurt Müdürü Paneli",
        tempPassword,
        ttlMinutes: TEMP_PASSWORD_TTL_MINUTES,
        yurtName: primaryYurt.ad,
      });

      await sendEmail({
        to: cleanEmail,
        subject: "Yurtify - Yönetici Geçici Giriş Şifreniz",
        html: emailContent.html,
        text: emailContent.text,
      });
    } catch (mailErr) {
      for (const prev of matchedYurtlar) {
        await supabase
          .from("yurtlar")
          .update({
            admin_sifre: prev.admin_sifre,
            gecici_sifre_mi: prev.gecici_sifre_mi ?? false,
            gecici_sifre_son_kullanma: prev.gecici_sifre_son_kullanma ?? null,
          })
          .eq("id", prev.id);
      }
      console.error("E-posta gönderim hatası (yonetici):", mailErr);
      return NextResponse.json(
        {
          ok: false,
          error:
            "E-posta gönderilemedi. Lütfen daha sonra tekrar deneyiniz veya sistem yöneticisine bilgi veriniz.",
        },
        { status: 500 }
      );
    }

    emailCooldownMap.set(cooldownKey, now);
    return NextResponse.json({
      ok: true,
      message:
        "Eğer bu e-posta adresi sistemimizde kayıtlıysa geçici giriş şifreniz gönderilmiştir.",
    });
  } catch (err) {
    console.error("forgot-password route error:", err);
    return NextResponse.json(
      { ok: false, error: "Beklenmeyen bir sunucu hatası oluştu." },
      { status: 500 }
    );
  }
}
