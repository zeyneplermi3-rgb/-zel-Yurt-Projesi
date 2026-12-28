import { NextRequest, NextResponse } from "next/server";
import { createServiceSupabaseClient } from "../../../../lib/pushServer";
import {
  AuthRole,
  createSignedSessionToken,
  getClientIp,
  setSessionCookie,
} from "../../../../lib/serverAuth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface LoginRequestBody {
  role?: AuthRole;
  identifier?: string;
  password?: string;
  rememberMe?: boolean;
}

interface YurtLoginRow {
  id: string;
  ad: string;
  yetkili_ad: string | null;
  yetkili_eposta: string | null;
  admin_kullanici_adi?: string | null;
  admin_sifre?: string | null;
  gecici_sifre_mi?: boolean | null;
  gecici_sifre_son_kullanma?: string | null;
}

interface StudentLoginRow {
  id: string;
  yurt_id: string;
  ad_soyad: string;
  eposta: string | null;
  kullanici_adi?: string | null;
  sifre?: string | null;
  oda_no?: string | null;
  gecici_sifre_mi?: boolean | null;
  gecici_sifre_son_kullanma?: string | null;
}

const LOGIN_WINDOW_MS = 5 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 25;
const loginAttemptsByIp = new Map<string, { count: number; resetAt: number }>();

function normalizeIdentifier(str: string): string {
  return str
    .toLowerCase()
    .trim()
    .replace(/ğ/g, "g")
    .replace(/ü/g, "u")
    .replace(/ş/g, "s")
    .replace(/ı/g, "i")
    .replace(/ö/g, "o")
    .replace(/ç/g, "c")
    .replace(/[^a-z0-9]/g, "");
}

export async function POST(req: NextRequest) {
  try {
    const now = Date.now();
    const clientIp = getClientIp(req);
    const ipEntry = loginAttemptsByIp.get(clientIp);
    if (ipEntry && now < ipEntry.resetAt) {
      if (ipEntry.count >= LOGIN_MAX_ATTEMPTS) {
        return NextResponse.json(
          {
            ok: false,
            error:
              "Çok fazla hatalı giriş denemesi yapıldı. Lütfen birkaç dakika sonra tekrar deneyiniz.",
          },
          { status: 429 }
        );
      }
      ipEntry.count += 1;
    } else {
      loginAttemptsByIp.set(clientIp, {
        count: 1,
        resetAt: now + LOGIN_WINDOW_MS,
      });
    }

    const body = (await req.json()) as LoginRequestBody;
    const role: AuthRole =
      body?.role === "superadmin" || body?.role === "yonetici"
        ? body.role
        : "ogrenci";
    const enteredIdentifier = (body?.identifier || "").trim().toLowerCase();
    const enteredPassword = (body?.password || "").trim();
    const rememberMe = Boolean(body?.rememberMe);

    if (!enteredIdentifier || !enteredPassword) {
      return NextResponse.json(
        { ok: false, error: "Lütfen tüm alanları doldurunuz." },
        { status: 400 }
      );
    }

    const supabase = createServiceSupabaseClient();

    // A. SUPER ADMIN GIRISI (Sunucu tarafında doğrulanır)
    if (role === "superadmin") {
      if (
        enteredIdentifier.includes(" ") ||
        enteredIdentifier.split(/\s+/).length > 1
      ) {
        return NextResponse.json(
          {
            ok: false,
            error:
              "Giriş için ad soyad kullanılamaz. Lütfen süper admin e-posta adresinizi veya kullanıcı adınızı giriniz.",
          },
          { status: 401 }
        );
      }

      const configuredSuperUser = (
        process.env.SUPERADMIN_USERNAME || "superadmin"
      )
        .trim()
        .toLowerCase();
      const configuredSuperEmail = (
        process.env.SUPERADMIN_EMAIL || "superadmin@yurtify.com"
      )
        .trim()
        .toLowerCase();
      const configuredSuperPass =
        process.env.SUPERADMIN_PASSWORD || "Admin*2026!";

      const isSuperIdValid =
        enteredIdentifier === configuredSuperUser ||
        enteredIdentifier === configuredSuperEmail;

      if (!isSuperIdValid || enteredPassword !== configuredSuperPass) {
        return NextResponse.json(
          { ok: false, error: "Hatalı Süper Admin kullanıcı adı veya şifresi." },
          { status: 401 }
        );
      }

      const { data: yurtRows } = await supabase
        .from("yurtlar")
        .select("id, ad")
        .order("created_at", { ascending: true })
        .limit(1);

      const firstYurt = (yurtRows?.[0] as { id?: string; ad?: string } | undefined) || {};
      const selectedYurtId =
        firstYurt.id || "af81f031-1988-401e-84af-42ac75b4d409";
      const selectedYurtName =
        firstYurt.ad || "Karahan Yükseköğrenim Kız Öğrenci Yurdu";

      const userPayload = {
        role: "superadmin" as const,
        name: "Süper Admin (Sistem Yöneticisi)",
        details: configuredSuperEmail,
        identifier: configuredSuperEmail,
        selectedYurtId,
        selectedYurtName,
        rememberMe,
      };

      const tabToken = createSignedSessionToken(userPayload);
      const res = NextResponse.json({ ok: true, user: userPayload, tabToken });
      setSessionCookie(res, userPayload, tabToken);
      return res;
    }

    // B. YURT MUDURU / YONETICI GIRISI
    if (role === "yonetici") {
      if (
        enteredIdentifier.includes(" ") ||
        enteredIdentifier.split(/\s+/).length > 1
      ) {
        return NextResponse.json(
          {
            ok: false,
            error:
              "Giriş için ad soyad kullanılamaz. Lütfen yönetici e-posta adresinizi veya kullanıcı adınızı giriniz.",
          },
          { status: 401 }
        );
      }

      const { data: yurtRows, error: yurtErr } = await supabase
        .from("yurtlar")
        .select(
          "id, ad, yetkili_ad, yetkili_eposta, admin_kullanici_adi, admin_sifre, gecici_sifre_mi, gecici_sifre_son_kullanma"
        );

      if (yurtErr) {
        return NextResponse.json(
          { ok: false, error: "Yönetici hesabı doğrulanamadı." },
          { status: 500 }
        );
      }

      const matchedYurt = ((yurtRows || []) as YurtLoginRow[]).find((y) => {
        const dbUser = (y.admin_kullanici_adi || "").toLowerCase().trim();
        const dbEmail = (y.yetkili_eposta || "").toLowerCase().trim();
        return (
          (dbUser && enteredIdentifier === dbUser) ||
          (dbEmail && enteredIdentifier === dbEmail)
        );
      });

      if (!matchedYurt) {
        return NextResponse.json(
          {
            ok: false,
            error:
              "Bu kullanıcı adı veya e-posta ile kayıtlı yurt yöneticisi bulunamadı.",
          },
          { status: 401 }
        );
      }

      if (!matchedYurt.admin_sifre || enteredPassword !== matchedYurt.admin_sifre) {
        return NextResponse.json(
          { ok: false, error: "Hatalı yönetici şifresi." },
          { status: 401 }
        );
      }

      if (
        matchedYurt.gecici_sifre_mi &&
        matchedYurt.gecici_sifre_son_kullanma &&
        now > new Date(matchedYurt.gecici_sifre_son_kullanma).getTime()
      ) {
        return NextResponse.json(
          {
            ok: false,
            error:
              "Geçici şifrenizin süresi dolmuştur. Lütfen 'Şifremi Unuttum' üzerinden yeni bir geçici şifre isteyiniz.",
          },
          { status: 401 }
        );
      }

      const userPayload = {
        role: "yonetici" as const,
        name: matchedYurt.yetkili_ad || "Yurt Müdürü",
        details: matchedYurt.yetkili_eposta || "mudur@yurt.com",
        identifier:
          (matchedYurt.yetkili_eposta || matchedYurt.admin_kullanici_adi || "").trim().toLowerCase(),
        selectedYurtId: matchedYurt.id,
        selectedYurtName: matchedYurt.ad,
        rememberMe,
      };

      const tabToken = createSignedSessionToken(userPayload);
      const res = NextResponse.json({ ok: true, user: userPayload, tabToken });
      setSessionCookie(res, userPayload, tabToken);
      return res;
    }

    // C. OGRENCI GIRISI
    const { data: studentRows, error: stdErr } = await supabase
      .from("ogrenciler")
      .select(
        "id, yurt_id, ad_soyad, eposta, kullanici_adi, sifre, oda_no, gecici_sifre_mi, gecici_sifre_son_kullanma"
      );

    if (stdErr) {
      return NextResponse.json(
        { ok: false, error: "Öğrenci hesabı doğrulanamadı." },
        { status: 500 }
      );
    }

    const identifierPrefix = enteredIdentifier.includes("@")
      ? enteredIdentifier.split("@")[0].trim()
      : enteredIdentifier;
    const normalizedIdentifier = normalizeIdentifier(enteredIdentifier);
    const normalizedPrefix = normalizeIdentifier(identifierPrefix);

    const matchedStudent = ((studentRows || []) as StudentLoginRow[]).find(
      (s) => {
        const sEmail = (s.eposta || "").trim().toLowerCase();
        const sUsername = (
          s.kullanici_adi || (sEmail ? sEmail.split("@")[0] : "")
        )
          .trim()
          .toLowerCase();
        const sFullName = (s.ad_soyad || "").trim().toLowerCase();
        const sEmailPrefix = sEmail.includes("@")
          ? sEmail.split("@")[0].trim()
          : sEmail;

        if (
          (sEmail && sEmail === enteredIdentifier) ||
          (sUsername && sUsername === enteredIdentifier) ||
          (sFullName && sFullName === enteredIdentifier)
        ) {
          return true;
        }

        if (
          sEmailPrefix &&
          (sEmailPrefix === identifierPrefix ||
            sEmailPrefix === enteredIdentifier ||
            sEmail === identifierPrefix ||
            sUsername === identifierPrefix)
        ) {
          return true;
        }

        const normEmail = normalizeIdentifier(sEmail);
        const normUsername = normalizeIdentifier(sUsername);
        const normFullName = normalizeIdentifier(sFullName);
        const normEmailPrefix = normalizeIdentifier(sEmailPrefix);

        if (
          (normEmail && normEmail === normalizedIdentifier) ||
          (normUsername && normUsername === normalizedIdentifier) ||
          (normFullName && normFullName === normalizedIdentifier) ||
          (normEmailPrefix &&
            (normEmailPrefix === normalizedPrefix ||
              normEmailPrefix === normalizedIdentifier))
        ) {
          return true;
        }

        return false;
      }
    );

    if (!matchedStudent) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Bu kullanıcı adı, e-posta veya isimle kayıtlı öğrenci bulunamadı.",
        },
        { status: 401 }
      );
    }

    if (!matchedStudent.sifre || enteredPassword !== matchedStudent.sifre) {
      return NextResponse.json(
        { ok: false, error: "Hatalı öğrenci şifresi." },
        { status: 401 }
      );
    }

    if (
      matchedStudent.gecici_sifre_mi &&
      matchedStudent.gecici_sifre_son_kullanma &&
      now > new Date(matchedStudent.gecici_sifre_son_kullanma).getTime()
    ) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Geçici şifrenizin süresi dolmuştur. Lütfen 'Şifremi Unuttum' üzerinden yeni bir geçici şifre isteyiniz.",
        },
        { status: 401 }
      );
    }

    let yurtName = "Öğrenci Yurdu";
    if (matchedStudent.yurt_id) {
      const { data: yRow } = await supabase
        .from("yurtlar")
        .select("ad")
        .eq("id", matchedStudent.yurt_id)
        .maybeSingle();
      if (yRow && typeof (yRow as { ad?: string }).ad === "string") {
        yurtName = (yRow as { ad: string }).ad;
      }
    }

    const userPayload = {
      role: "ogrenci" as const,
      name: matchedStudent.ad_soyad,
      details: `Oda ${matchedStudent.oda_no || ""} • ${matchedStudent.eposta || ""}`,
      identifier: (matchedStudent.eposta || matchedStudent.kullanici_adi || matchedStudent.ad_soyad)
        .trim()
        .toLowerCase(),
      selectedYurtId: matchedStudent.yurt_id,
      selectedYurtName: yurtName,
      rememberMe,
    };

    const res = NextResponse.json({ ok: true, user: userPayload });
    setSessionCookie(res, userPayload);
    return res;
  } catch (err) {
    console.error("login route error:", err);
    return NextResponse.json(
      {
        ok: false,
        error:
          "Giriş işlemi gerçekleştirilemedi. Lütfen bilgilerinizi kontrol ederek tekrar deneyiniz.",
      },
      { status: 500 }
    );
  }
}
