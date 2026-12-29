import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { createServiceSupabaseClient } from "../../../../lib/pushServer";
import {
  hashPassword,
  requireAuth,
  ServerSessionPayload,
  verifyPassword,
} from "../../../../lib/serverAuth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface MutateRequestBody {
  action?: string;
  payload?: Record<string, unknown>;
}

const MANAGER_OR_SUPERADMIN_ACTIONS = new Set([
  "yurt_update_limits",
  "yurt_update_capacity",
  "yurt_update_admin_security",
  "yurt_forced_password_change",
  "yurt_update",
  "student_add",
  "student_update",
  "student_delete",
  "room_add",
  "room_update",
  "room_delete",
  "machine_add",
  "machine_delete",
  "laundry_add",
  "laundry_update_status",
  "laundry_promote_waitlist",
  "menu_upsert",
  "menu_update_calories",
  "past_menu_update",
  "past_menu_delete",
  "stock_upsert",
  "stock_upsert_bulk",
  "stock_update_qty",
  "stock_delete",
  "stock_deduct_bulk",
  "maintenance_update_status",
  "announcement_add",
  "announcement_update",
  "announcement_delete",
]);

const SUPERADMIN_ONLY_ACTIONS = new Set(["yurt_create", "yurt_delete"]);

const STUDENT_ALLOWED_ACTIONS = new Set([
  "laundry_book",
  "laundry_cancel",
  "maintenance_create",
  "maintenance_delete",
  "maintenance_rate",
  "meal_attendance_upsert",
  "meal_rating_upsert",
  "student_update_password",
  "student_update_profile",
]);

const YURT_UPDATE_ALLOWED_FIELDS = new Set([
  "ad",
  "sehir",
  "ilce",
  "adres",
  "yurt_turu",
  "yetkili_ad",
  "yetkili_eposta",
  "admin_kullanici_adi",
  "yemek_katilim_aktif",
  "yemek_degerlendirme_aktif",
]);

const STUDENT_UPDATE_ALLOWED_FIELDS = new Set([
  "ad_soyad",
  "kullanici_adi",
  "eposta",
  "oda_no",
  "yatak_no",
  "kayit_tarihi",
]);

const ROOM_UPDATE_ALLOWED_FIELDS = new Set([
  "oda_no",
  "blok",
  "kat",
  "kapasite",
  "dolu_yatak",
  "oda_tipi",
  "durum",
]);

const PAST_MENU_UPDATE_ALLOWED_FIELDS = new Set([
  "kahvalti_menu",
  "aksam_menu",
  "kahvalti_saat",
  "aksam_saat",
  "gorunum_modu",
  "aktif_ogun",
  "tarih",
  "saatler",
]);

const ANNOUNCEMENT_UPDATE_ALLOWED_FIELDS = new Set([
  "baslik",
  "icerik",
  "tarih",
]);

function pickAllowedFields(
  source: Record<string, unknown>,
  allowed: Set<string>
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(source)) {
    if (allowed.has(key) && val !== undefined) {
      out[key] = val;
    }
  }
  return out;
}

function normalizeUsernameKey(str: string): string {
  return str
    .trim()
    .toLocaleLowerCase("tr-TR")
    .normalize("NFKD")
    .replace(/\u0307/g, "")
    .replace(/ğ/g, "g")
    .replace(/ü/g, "u")
    .replace(/ş/g, "s")
    .replace(/ı/g, "i")
    .replace(/ö/g, "o")
    .replace(/ç/g, "c")
    .replace(/[\u0300-\u036f]/g, "");
}

function dbErrorResponse(
  action: string,
  error: { message?: string } | unknown,
  fallbackMessage = "İşlem gerçekleştirilemedi. Lütfen bilgileri kontrol edip tekrar deneyiniz."
): NextResponse {
  console.error(`portal/mutate [${action}] db error:`, error);
  return NextResponse.json({ ok: false, error: fallbackMessage }, { status: 400 });
}

function resolveScopedYurtId(
  sessionRole: "ogrenci" | "yonetici" | "superadmin",
  sessionYurtId: string,
  payloadYurtId?: unknown
): string {
  if (sessionRole === "superadmin" && typeof payloadYurtId === "string" && payloadYurtId.trim()) {
    return payloadYurtId.trim();
  }
  return sessionYurtId || "af81f031-1988-401e-84af-42ac75b4d409";
}

interface ResolvedStudentRow {
  id: string;
  ad_soyad: string;
  oda_no: string | null;
  kullanici_adi: string | null;
  eposta: string | null;
}

async function resolveAuthenticatedStudent(
  supabase: ReturnType<typeof createServiceSupabaseClient>,
  yurtId: string,
  session: ServerSessionPayload
): Promise<ResolvedStudentRow | null> {
  if (session.userId) {
    const { data } = await supabase
      .from("ogrenciler")
      .select("id, ad_soyad, oda_no, kullanici_adi, eposta")
      .eq("id", session.userId)
      .eq("yurt_id", yurtId)
      .maybeSingle();
    if (data) return data as ResolvedStudentRow;
  }

  const { data: rows } = await supabase
    .from("ogrenciler")
    .select("id, ad_soyad, oda_no, kullanici_adi, eposta")
    .eq("yurt_id", yurtId);

  const list = (rows || []) as ResolvedStudentRow[];
  const identLower = (session.identifier || "").trim().toLowerCase();
  const identNorm = normalizeUsernameKey(identLower);
  if (identLower) {
    const byIdent = list.find((r) => {
      const email = (r.eposta || "").trim().toLowerCase();
      const uname = (r.kullanici_adi || "").trim();
      return (
        (email && email === identLower) ||
        (uname && normalizeUsernameKey(uname) === identNorm)
      );
    });
    if (byIdent) return byIdent;
  }

  const nameLower = session.name.trim().toLocaleLowerCase("tr-TR");
  return (
    list.find(
      (r) => (r.ad_soyad || "").trim().toLocaleLowerCase("tr-TR") === nameLower
    ) || null
  );
}

async function checkStudentCredentialConflict(
  supabase: ReturnType<typeof createServiceSupabaseClient>,
  excludeStudentId: string | null,
  nextUsername?: string | null,
  nextEmail?: string | null
): Promise<string | null> {
  const cleanUser = (nextUsername || "").trim();
  const cleanEmail = (nextEmail || "").trim().toLowerCase();

  if (cleanUser) {
    if (/\s/.test(cleanUser) || cleanUser.includes("@")) {
      return "Kullanıcı adı boşluk veya '@' karakteri içeremez.";
    }
  }

  if (!cleanUser && !cleanEmail) return null;

  const { data: allStudents } = await supabase
    .from("ogrenciler")
    .select("id, kullanici_adi, eposta");

  const normNextUser = cleanUser ? normalizeUsernameKey(cleanUser) : "";

  for (const row of (allStudents || []) as Array<{
    id: string;
    kullanici_adi: string | null;
    eposta: string | null;
  }>) {
    if (excludeStudentId && row.id === excludeStudentId) continue;

    if (normNextUser && row.kullanici_adi) {
      if (normalizeUsernameKey(row.kullanici_adi) === normNextUser) {
        return "Bu kullanıcı adı başka bir öğrenci tarafından kullanılıyor.";
      }
    }

    if (cleanEmail && row.eposta) {
      if (row.eposta.trim().toLowerCase() === cleanEmail) {
        return "Bu e-posta adresi başka bir öğrenci tarafından kullanılıyor.";
      }
    }
  }

  return null;
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, ["ogrenci", "yonetici", "superadmin"]);
  if (!auth.ok) {
    return auth.response;
  }

  const { session } = auth;

  try {
    const body = (await req.json()) as MutateRequestBody;
    const action = (body?.action || "").trim();
    const p = (body?.payload || {}) as Record<string, unknown>;

    if (!action) {
      return NextResponse.json(
        { ok: false, error: "Geçersiz işlem türü." },
        { status: 400 }
      );
    }

    if (SUPERADMIN_ONLY_ACTIONS.has(action) && session.role !== "superadmin") {
      return NextResponse.json(
        { ok: false, error: "Bu işlem için Süper Admin yetkisi gereklidir." },
        { status: 403 }
      );
    }

    if (
      MANAGER_OR_SUPERADMIN_ACTIONS.has(action) &&
      session.role !== "yonetici" &&
      session.role !== "superadmin"
    ) {
      return NextResponse.json(
        { ok: false, error: "Bu işlem için yönetici yetkisi gereklidir." },
        { status: 403 }
      );
    }

    if (
      !SUPERADMIN_ONLY_ACTIONS.has(action) &&
      !MANAGER_OR_SUPERADMIN_ACTIONS.has(action) &&
      !STUDENT_ALLOWED_ACTIONS.has(action)
    ) {
      return NextResponse.json(
        { ok: false, error: "Tanımsız işlem türü." },
        { status: 400 }
      );
    }

    const supabase = createServiceSupabaseClient();
    const yurtId = resolveScopedYurtId(session.role, session.selectedYurtId, p.yurt_id ?? p.yurtId);

    switch (action) {
      // --- YURT ISLEMLERI ---
      case "yurt_create": {
        const rawYurt = (p.yurt || {}) as Record<string, unknown>;
        const rawAdminPass =
          typeof rawYurt.admin_sifre === "string" && rawYurt.admin_sifre.trim()
            ? rawYurt.admin_sifre.trim()
            : "mudur123456";
        const insertPayload: Record<string, unknown> = {
          ...rawYurt,
          admin_sifre: hashPassword(rawAdminPass),
        };
        const { data, error } = await supabase
          .from("yurtlar")
          .insert([insertPayload])
          .select();
        if (error) {
          return dbErrorResponse(action, error, "Yurt kaydı oluşturulamadı.");
        }
        const createdYurtId = String(insertPayload.id || data?.[0]?.id || "");
        if (createdYurtId) {
          const machines = Array.isArray(p.defaultMachines) ? p.defaultMachines : [];
          if (machines.length > 0) {
            await supabase.from("camasirhane_makineler").insert(machines);
          }
          if (p.defaultMenu && typeof p.defaultMenu === "object") {
            await supabase.from("yemekhane_menu").insert([p.defaultMenu as Record<string, unknown>]);
          }
        }
        const safeData = (data || []).map((row: Record<string, unknown>) => {
          const copy = { ...row };
          delete copy.admin_sifre;
          return copy;
        });
        return NextResponse.json({ ok: true, data: safeData });
      }

      case "yurt_delete": {
        const targetId = String(p.id || "").trim();
        if (!targetId) {
          return NextResponse.json({ ok: false, error: "Yurt ID zorunludur." }, { status: 400 });
        }
        await Promise.allSettled([
          supabase.from("ogrenciler").delete().eq("yurt_id", targetId),
          supabase.from("odalar").delete().eq("yurt_id", targetId),
          supabase.from("arizalar").delete().eq("yurt_id", targetId),
          supabase.from("duyurular").delete().eq("yurt_id", targetId),
          supabase.from("camasirhane_randevular").delete().eq("yurt_id", targetId),
          supabase.from("camasirhane_makineler").delete().eq("yurt_id", targetId),
          supabase.from("yemekhane_menu").delete().eq("yurt_id", targetId),
          supabase.from("yemek_katilim").delete().eq("yurt_id", targetId),
          supabase.from("mutfak_stok").delete().eq("yurt_id", targetId),
        ]);
        const { error } = await supabase.from("yurtlar").delete().eq("id", targetId);
        if (error) {
          return dbErrorResponse(action, error, "Yurt silinemedi.");
        }
        return NextResponse.json({ ok: true });
      }

      case "yurt_update": {
        const targetId =
          session.role === "superadmin" && typeof p.id === "string" && p.id.trim()
            ? p.id.trim()
            : yurtId;
        const rawFields = (p.fields || {}) as Record<string, unknown>;
        const allowedSet = new Set(YURT_UPDATE_ALLOWED_FIELDS);
        if (session.role === "superadmin") {
          allowedSet.add("durum");
        }
        const safeFields = pickAllowedFields(rawFields, allowedSet);
        if (Object.keys(safeFields).length === 0) {
          return NextResponse.json({ ok: true });
        }
        const { error } = await supabase
          .from("yurtlar")
          .update(safeFields)
          .eq("id", targetId);
        if (error) {
          return dbErrorResponse(action, error, "Yurt bilgileri güncellenemedi.");
        }
        return NextResponse.json({ ok: true });
      }

      case "yurt_update_limits": {
        const fields: Record<string, unknown> = {};
        if (p.camasirhane_gunluk_limit !== undefined) {
          fields.camasirhane_gunluk_limit = Math.max(1, Number(p.camasirhane_gunluk_limit) || 1);
        }
        if (p.camasirhane_yurt_gunluk_limit !== undefined) {
          fields.camasirhane_yurt_gunluk_limit = Math.max(1, Number(p.camasirhane_yurt_gunluk_limit) || 1);
        }
        const { error } = await supabase.from("yurtlar").update(fields).eq("id", yurtId);
        if (error) {
          return dbErrorResponse(action, error, "Çamaşırhane limitleri güncellenemedi.");
        }
        return NextResponse.json({ ok: true });
      }

      case "yurt_update_capacity": {
        const { error } = await supabase
          .from("yurtlar")
          .update({ kapasite: Math.max(0, Number(p.kapasite) || 0) })
          .eq("id", yurtId);
        if (error) {
          return dbErrorResponse(action, error, "Kapasite güncellenemedi.");
        }
        return NextResponse.json({ ok: true });
      }

      case "yurt_update_admin_security": {
        const currentPass = typeof p.currentPassword === "string" ? p.currentPassword.trim() : "";
        const newPass = typeof p.newPassword === "string" ? p.newPassword.trim() : "";
        const username = typeof p.admin_kullanici_adi === "string" ? p.admin_kullanici_adi.trim() : "";
        const email = typeof p.yetkili_eposta === "string" ? p.yetkili_eposta.trim() : "";

        if (username && /\s/.test(username)) {
          return NextResponse.json(
            { ok: false, error: "Yönetici kullanıcı adı boşluk içeremez." },
            { status: 400 }
          );
        }

        const { data: yurtRow, error: fetchErr } = await supabase
          .from("yurtlar")
          .select("admin_sifre")
          .eq("id", yurtId)
          .maybeSingle();

        if (fetchErr || !yurtRow) {
          return NextResponse.json({ ok: false, error: "Yurt kaydı bulunamadı." }, { status: 404 });
        }

        const updateFields: Record<string, unknown> = {
          yetkili_eposta: email,
          admin_kullanici_adi: username,
        };

        if (newPass) {
          if (newPass.length < 6) {
            return NextResponse.json(
              { ok: false, error: "Yeni şifre en az 6 karakter olmalıdır." },
              { status: 400 }
            );
          }
          const storedPass = String((yurtRow as { admin_sifre?: string }).admin_sifre || "");
          if (!currentPass || !verifyPassword(currentPass, storedPass).valid) {
            return NextResponse.json(
              { ok: false, error: "Mevcut şifrenizi hatalı girdiniz." },
              { status: 400 }
            );
          }
          updateFields.admin_sifre = hashPassword(newPass);
          updateFields.gecici_sifre_mi = false;
          updateFields.gecici_sifre_son_kullanma = null;
        }

        const { error } = await supabase.from("yurtlar").update(updateFields).eq("id", yurtId);
        if (error) {
          return dbErrorResponse(action, error, "Yönetici güvenlik bilgileri güncellenemedi.");
        }
        return NextResponse.json({ ok: true });
      }

      case "yurt_forced_password_change": {
        const newPass = String(p.newPassword || "").trim();
        if (newPass.length < 6) {
          return NextResponse.json({ ok: false, error: "Yeni şifre en az 6 karakter olmalıdır." }, { status: 400 });
        }

        const { data: yurtRow } = await supabase
          .from("yurtlar")
          .select("admin_sifre")
          .eq("id", yurtId)
          .maybeSingle();

        const storedPass = String((yurtRow as { admin_sifre?: string } | null)?.admin_sifre || "");
        if (
          newPass.toLowerCase() === "mudur123456" ||
          (storedPass && verifyPassword(newPass, storedPass).valid)
        ) {
          return NextResponse.json(
            { ok: false, error: "Yeni şifreniz mevcut geçici şifrenizle aynı olamaz." },
            { status: 400 }
          );
        }

        const { error } = await supabase
          .from("yurtlar")
          .update({
            admin_sifre: hashPassword(newPass),
            gecici_sifre_mi: false,
            gecici_sifre_son_kullanma: null,
          })
          .eq("id", yurtId);
        if (error) {
          return dbErrorResponse(action, error, "Şifre güncellenemedi.");
        }
        return NextResponse.json({ ok: true });
      }

      // --- OGRENCI ISLEMLERI ---
      case "student_add": {
        const rawRow = (p.row || {}) as Record<string, unknown>;
        const nextUsername = typeof rawRow.kullanici_adi === "string" ? rawRow.kullanici_adi.trim() : "";
        const nextEmail = typeof rawRow.eposta === "string" ? rawRow.eposta.trim().toLowerCase() : null;

        const conflictErr = await checkStudentCredentialConflict(
          supabase,
          null,
          nextUsername,
          nextEmail
        );
        if (conflictErr) {
          return NextResponse.json({ ok: false, error: conflictErr }, { status: 400 });
        }

        const rawPlainPass =
          typeof rawRow.sifre === "string" && rawRow.sifre.trim()
            ? rawRow.sifre.trim()
            : "ogrenci123";

        const row: Record<string, unknown> = {
          id: String(rawRow.id || `std-${Date.now()}`).trim(),
          yurt_id: yurtId,
          ad_soyad: String(rawRow.ad_soyad || "").trim(),
          kullanici_adi: nextUsername || null,
          eposta: nextEmail || null,
          sifre: hashPassword(rawPlainPass),
          gecici_sifre_mi: rawRow.gecici_sifre_mi ?? true,
          oda_no: String(rawRow.oda_no || "").trim(),
          yatak_no: String(rawRow.yatak_no || "1").trim(),
          ...(rawRow.kayit_tarihi ? { kayit_tarihi: rawRow.kayit_tarihi } : {}),
        };

        const { error } = await supabase.from("ogrenciler").insert(row);
        if (error) {
          return dbErrorResponse(action, error, "Öğrenci kaydı eklenemedi.");
        }
        if (p.mevcut_ogrenci !== undefined) {
          await supabase
            .from("yurtlar")
            .update({ mevcut_ogrenci: Math.max(0, Number(p.mevcut_ogrenci) || 0) })
            .eq("id", yurtId);
        }
        return NextResponse.json({ ok: true });
      }

      case "student_update": {
        const id = String(p.id || "").trim();
        if (!id) {
          return NextResponse.json({ ok: false, error: "Öğrenci ID zorunludur." }, { status: 400 });
        }
        const rawFields = (p.fields || {}) as Record<string, unknown>;
        const safeFields = pickAllowedFields(rawFields, STUDENT_UPDATE_ALLOWED_FIELDS);

        const nextUsername =
          typeof safeFields.kullanici_adi === "string" ? safeFields.kullanici_adi.trim() : null;
        const nextEmail =
          typeof safeFields.eposta === "string" ? safeFields.eposta.trim().toLowerCase() : null;

        const conflictErr = await checkStudentCredentialConflict(
          supabase,
          id,
          nextUsername,
          nextEmail
        );
        if (conflictErr) {
          return NextResponse.json({ ok: false, error: conflictErr }, { status: 400 });
        }

        const { error } = await supabase
          .from("ogrenciler")
          .update(safeFields)
          .eq("id", id)
          .eq("yurt_id", yurtId);
        if (error) {
          return dbErrorResponse(action, error, "Öğrenci bilgileri güncellenemedi.");
        }
        return NextResponse.json({ ok: true });
      }

      case "student_delete": {
        const id = String(p.id || "").trim();
        const { error } = await supabase
          .from("ogrenciler")
          .delete()
          .eq("id", id)
          .eq("yurt_id", yurtId);
        if (error) {
          return dbErrorResponse(action, error, "Öğrenci kaydı silinemedi.");
        }
        if (p.mevcut_ogrenci !== undefined) {
          await supabase
            .from("yurtlar")
            .update({ mevcut_ogrenci: Math.max(0, Number(p.mevcut_ogrenci) || 0) })
            .eq("id", yurtId);
        }
        return NextResponse.json({ ok: true });
      }

      case "student_update_password":
      case "student_update_profile": {
        let targetStudentId = "";

        if (session.role === "ogrenci") {
          const selfRow = await resolveAuthenticatedStudent(supabase, yurtId, session);
          if (!selfRow) {
            return NextResponse.json(
              { ok: false, error: "Öğrenci kaydı doğrulanamadı." },
              { status: 404 }
            );
          }
          targetStudentId = selfRow.id;
        } else {
          const requestedId = typeof p.id === "string" ? p.id.trim() : "";
          if (requestedId) {
            targetStudentId = requestedId;
          } else {
            const targetName = String(p.studentName || session.name).trim();
            const { data: foundRow } = await supabase
              .from("ogrenciler")
              .select("id")
              .eq("yurt_id", yurtId)
              .ilike("ad_soyad", targetName)
              .limit(1)
              .maybeSingle();
            targetStudentId = String((foundRow as { id?: string } | null)?.id || "");
          }
        }

        if (!targetStudentId) {
          return NextResponse.json(
            { ok: false, error: "Güncellenecek öğrenci bulunamadı." },
            { status: 404 }
          );
        }

        const fields = (p.fields || {}) as Record<string, unknown>;
        const safeFields: Record<string, unknown> = {};
        const nextUsername =
          typeof fields.kullanici_adi === "string" && fields.kullanici_adi.trim()
            ? fields.kullanici_adi.trim()
            : null;
        const nextEmail =
          typeof fields.eposta === "string" && fields.eposta.trim()
            ? fields.eposta.trim().toLowerCase()
            : null;

        const conflictErr = await checkStudentCredentialConflict(
          supabase,
          targetStudentId,
          nextUsername,
          nextEmail
        );
        if (conflictErr) {
          return NextResponse.json({ ok: false, error: conflictErr }, { status: 400 });
        }

        if (nextUsername) {
          safeFields.kullanici_adi = nextUsername;
        }
        if (nextEmail) {
          safeFields.eposta = nextEmail;
        }
        if (typeof fields.sifre === "string" && fields.sifre.trim()) {
          const trimmedPass = fields.sifre.trim();
          if (trimmedPass.length < 4) {
            return NextResponse.json(
              { ok: false, error: "Yeni şifre en az 4 karakter olmalıdır." },
              { status: 400 }
            );
          }
          safeFields.sifre = hashPassword(trimmedPass);
          safeFields.gecici_sifre_mi = false;
          safeFields.gecici_sifre_son_kullanma = null;
        }

        if (Object.keys(safeFields).length === 0) {
          return NextResponse.json({ ok: true });
        }

        const { error } = await supabase
          .from("ogrenciler")
          .update(safeFields)
          .eq("id", targetStudentId)
          .eq("yurt_id", yurtId);
        if (error) {
          return dbErrorResponse(action, error, "Profil bilgileri güncellenemedi.");
        }
        return NextResponse.json({ ok: true });
      }

      // --- ODA ISLEMLERI ---
      case "room_add": {
        const row = { ...(p.row as Record<string, unknown>), yurt_id: yurtId };
        const { error } = await supabase.from("odalar").insert(row);
        if (error) return dbErrorResponse(action, error, "Oda eklenemedi.");
        return NextResponse.json({ ok: true });
      }

      case "room_update": {
        const id = String(p.id || "").trim();
        const rawFields = (p.fields || {}) as Record<string, unknown>;
        const safeFields = pickAllowedFields(rawFields, ROOM_UPDATE_ALLOWED_FIELDS);
        const { error } = await supabase
          .from("odalar")
          .update(safeFields)
          .eq("id", id)
          .eq("yurt_id", yurtId);
        if (error) return dbErrorResponse(action, error, "Oda güncellenemedi.");
        return NextResponse.json({ ok: true });
      }

      case "room_delete": {
        const id = String(p.id || "").trim();
        const { error } = await supabase
          .from("odalar")
          .delete()
          .eq("id", id)
          .eq("yurt_id", yurtId);
        if (error) return dbErrorResponse(action, error, "Oda silinemedi.");
        return NextResponse.json({ ok: true });
      }

      // --- CAMASIRHANE MAKINELER & RANDEVULAR ---
      case "machine_add": {
        const row = { ...(p.row as Record<string, unknown>), yurt_id: yurtId };
        const { error } = await supabase.from("camasirhane_makineler").insert(row);
        if (error) return dbErrorResponse(action, error, "Makine eklenemedi.");
        return NextResponse.json({ ok: true });
      }

      case "machine_delete": {
        const id = String(p.id || "").trim();
        const { error } = await supabase
          .from("camasirhane_makineler")
          .delete()
          .eq("id", id)
          .eq("yurt_id", yurtId);
        if (error) return dbErrorResponse(action, error, "Makine silinemedi.");
        return NextResponse.json({ ok: true });
      }

      case "laundry_add": {
        const row: Record<string, unknown> = { ...(p.row as Record<string, unknown>), yurt_id: yurtId };
        const { error } = await supabase.from("camasirhane_randevular").upsert(row);
        if (error) return dbErrorResponse(action, error, "Çamaşırhane randevusu kaydedilemedi.");
        return NextResponse.json({ ok: true });
      }

      case "laundry_book": {
        const rawRow = (p.row || {}) as Record<string, unknown>;
        const requestedId = String(rawRow.id || "").trim();
        const slotId =
          requestedId || `slot_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;

        // Ogrencinin mevcut bir randevu ID'si gondererek baskasinin kaydini ezmesini (overwrite) engelle
        const { data: existingSlot } = await supabase
          .from("camasirhane_randevular")
          .select("id")
          .eq("id", slotId)
          .maybeSingle();

        if (existingSlot) {
          return NextResponse.json(
            { ok: false, error: "Bu randevu kaydı zaten mevcut." },
            { status: 409 }
          );
        }

        let studentName = session.name;
        let roomNo = String(rawRow.oda_no || "").trim();

        if (session.role === "ogrenci") {
          const selfRow = await resolveAuthenticatedStudent(supabase, yurtId, session);
          if (selfRow) {
            studentName = selfRow.ad_soyad;
            if (selfRow.oda_no) {
              roomNo = selfRow.oda_no;
            }
          }
        }

        const safeRow: Record<string, unknown> = {
          id: slotId,
          yurt_id: yurtId,
          ogrenci_ad: studentName,
          oda_no: roomNo,
          makine_no: String(rawRow.makine_no || "").trim(),
          tarih: String(rawRow.tarih || "").trim(),
          saat_araligi: String(rawRow.saat_araligi || "").trim(),
          program: rawRow.program || null,
          durum:
            rawRow.durum === "Yıkanıyor" || rawRow.durum === "Sırada"
              ? rawRow.durum
              : "Sırada",
          not_bilgisi:
            typeof rawRow.not_bilgisi === "string" ? rawRow.not_bilgisi.slice(0, 200) : null,
        };

        const { error } = await supabase.from("camasirhane_randevular").insert(safeRow);
        if (error) return dbErrorResponse(action, error, "Çamaşırhane randevusu oluşturulamadı.");
        return NextResponse.json({ ok: true });
      }

      case "laundry_update_status": {
        const id = String(p.id || "").trim();
        const { error } = await supabase
          .from("camasirhane_randevular")
          .update({ durum: p.durum })
          .eq("id", id)
          .eq("yurt_id", yurtId);
        if (error) return dbErrorResponse(action, error, "Randevu durumu güncellenemedi.");
        return NextResponse.json({ ok: true });
      }

      case "laundry_cancel": {
        const id = String(p.id || "").trim();
        if (!id) {
          return NextResponse.json({ ok: false, error: "Randevu ID zorunludur." }, { status: 400 });
        }

        if (session.role === "ogrenci") {
          const selfRow = await resolveAuthenticatedStudent(supabase, yurtId, session);
          const expectedOwner = (selfRow?.ad_soyad || session.name).trim().toLocaleLowerCase("tr-TR");
          const { data: slotRow } = await supabase
            .from("camasirhane_randevular")
            .select("id, ogrenci_ad")
            .eq("id", id)
            .eq("yurt_id", yurtId)
            .maybeSingle();

          if (!slotRow) {
            return NextResponse.json({ ok: false, error: "Randevu bulunamadı." }, { status: 404 });
          }

          const actualOwner = String((slotRow as { ogrenci_ad?: string }).ogrenci_ad || "")
            .trim()
            .toLocaleLowerCase("tr-TR");
          if (actualOwner !== expectedOwner) {
            return NextResponse.json(
              { ok: false, error: "Yalnızca kendi çamaşırhane randevunuzu iptal edebilirsiniz." },
              { status: 403 }
            );
          }
        }

        const { error } = await supabase
          .from("camasirhane_randevular")
          .delete()
          .eq("id", id)
          .eq("yurt_id", yurtId);
        if (error) return dbErrorResponse(action, error, "Randevu iptal edilemedi.");

        if (p.promotedSlot && typeof p.promotedSlot === "object") {
          const ps = p.promotedSlot as { id?: string; durum?: string; not_bilgisi?: string };
          if (ps.id) {
            await supabase
              .from("camasirhane_randevular")
              .update({ durum: ps.durum, not_bilgisi: ps.not_bilgisi })
              .eq("id", ps.id)
              .eq("yurt_id", yurtId);
          }
        }
        if (Array.isArray(p.reindexedWaitlist)) {
          for (const item of p.reindexedWaitlist as Array<{ id?: string; not_bilgisi?: string }>) {
            if (item?.id) {
              await supabase
                .from("camasirhane_randevular")
                .update({ not_bilgisi: item.not_bilgisi })
                .eq("id", item.id)
                .eq("yurt_id", yurtId);
            }
          }
        }
        return NextResponse.json({ ok: true });
      }

      case "laundry_promote_waitlist": {
        if (p.promotedSlot && typeof p.promotedSlot === "object") {
          const ps = p.promotedSlot as { id?: string; durum?: string; not_bilgisi?: string };
          if (ps.id) {
            await supabase
              .from("camasirhane_randevular")
              .update({ durum: ps.durum, not_bilgisi: ps.not_bilgisi })
              .eq("id", ps.id)
              .eq("yurt_id", yurtId);
          }
        }
        return NextResponse.json({ ok: true });
      }

      // --- YEMEKHANE & MUTFAK STOK ---
      case "menu_upsert":
      case "meal_rating_upsert": {
        const row: Record<string, unknown> = { ...(p.row as Record<string, unknown>), yurt_id: yurtId };
        if (session.role === "ogrenci" && action === "meal_rating_upsert") {
          const menuId = String(row.id || "");
          const { error } = await supabase
            .from("yemekhane_menu")
            .update({ saatler: row.saatler })
            .eq("id", menuId)
            .eq("yurt_id", yurtId);
          if (error) {
            return dbErrorResponse(action, error, "Değerlendirme kaydedilemedi.");
          }
          return NextResponse.json({ ok: true });
        }
        const { error } = await supabase.from("yemekhane_menu").upsert(row);
        if (error) return dbErrorResponse(action, error, "Menü kaydedilemedi.");
        return NextResponse.json({ ok: true });
      }

      case "menu_update_calories": {
        const id = String(p.id || "").trim();
        const { error } = await supabase
          .from("yemekhane_menu")
          .update({
            kahvalti_kalori: p.kahvalti_kalori,
            aksam_kalori: p.aksam_kalori,
          })
          .eq("id", id)
          .eq("yurt_id", yurtId);
        if (error) return dbErrorResponse(action, error, "Kalori bilgisi güncellenemedi.");
        return NextResponse.json({ ok: true });
      }

      case "past_menu_update": {
        const id = String(p.id || "").trim();
        const rawFields = (p.fields || {}) as Record<string, unknown>;
        const safeFields = pickAllowedFields(rawFields, PAST_MENU_UPDATE_ALLOWED_FIELDS);
        const { error } = await supabase
          .from("yemekhane_menu")
          .update(safeFields)
          .eq("id", id)
          .eq("yurt_id", yurtId);
        if (error) return dbErrorResponse(action, error, "Geçmiş menü güncellenemedi.");
        return NextResponse.json({ ok: true });
      }

      case "past_menu_delete": {
        const id = String(p.id || "").trim();
        const { error } = await supabase
          .from("yemekhane_menu")
          .delete()
          .eq("id", id)
          .eq("yurt_id", yurtId);
        if (error) return dbErrorResponse(action, error, "Geçmiş menü silinemedi.");
        return NextResponse.json({ ok: true });
      }

      case "meal_attendance_upsert": {
        const rawRow = (p.row || {}) as Record<string, unknown>;
        const mealType = rawRow.meal_type === "kahvalti" ? "kahvalti" : "aksam";
        const row: Record<string, unknown> = {
          ...rawRow,
          meal_type: mealType,
          yurt_id: yurtId,
        };
        if (session.role === "ogrenci") {
          const selfRow = await resolveAuthenticatedStudent(supabase, yurtId, session);
          row.student_name = selfRow?.ad_soyad || session.name;
          row.student_key = selfRow?.id
            ? `std:${selfRow.id}`
            : (session.identifier || session.name).trim().toLowerCase();
        }
        const { error } = await supabase
          .from("yemek_katilim")
          .upsert(row, { onConflict: "student_key,date,meal_type" });
        if (error) return dbErrorResponse(action, error, "Yemek katılım bilgisi kaydedilemedi.");
        return NextResponse.json({ ok: true });
      }

      case "stock_upsert": {
        const rawRow = (p.row || {}) as Record<string, unknown>;
        const name = String(rawRow.malzeme_adi || "").trim();
        if (!name) {
          return NextResponse.json({ ok: false, error: "Malzeme adı zorunludur." }, { status: 400 });
        }
        const row = { ...rawRow, malzeme_adi: name, yurt_id: yurtId };
        const { error } = await supabase.from("mutfak_stok").upsert(row);
        if (error) return dbErrorResponse(action, error, "Stok kalemi kaydedilemedi.");
        return NextResponse.json({ ok: true });
      }

      case "stock_upsert_bulk": {
        const rawRows = Array.isArray(p.rows) ? (p.rows as Array<Record<string, unknown>>) : [];
        const rows = rawRows
          .map((r) => ({
            ...r,
            id: String(r.id || "").trim(),
            malzeme_adi: String(r.malzeme_adi || "").trim(),
            yurt_id: yurtId,
          }))
          .filter((r) => Boolean(r.id) && Boolean(r.malzeme_adi));
        if (rows.length === 0) {
          return NextResponse.json({ ok: true });
        }
        const { error } = await supabase.from("mutfak_stok").upsert(rows);
        if (error) return dbErrorResponse(action, error, "Toplu stok kaydedilemedi.");
        return NextResponse.json({ ok: true });
      }

      case "stock_update_qty": {
        const id = String(p.id || "").trim();
        const { error } = await supabase
          .from("mutfak_stok")
          .update({ miktar: p.miktar, son_guncelleme: p.son_guncelleme })
          .eq("id", id)
          .eq("yurt_id", yurtId);
        if (error) return dbErrorResponse(action, error, "Stok miktarı güncellenemedi.");
        return NextResponse.json({ ok: true });
      }

      case "stock_delete": {
        const id = String(p.id || "").trim();
        const { error } = await supabase
          .from("mutfak_stok")
          .delete()
          .eq("id", id)
          .eq("yurt_id", yurtId);
        if (error) return dbErrorResponse(action, error, "Stok kalemi silinemedi.");
        return NextResponse.json({ ok: true });
      }

      case "stock_deduct_bulk": {
        const updates = Array.isArray(p.updates) ? (p.updates as Array<{ id: string; miktar: number; son_guncelleme: string }>) : [];
        for (const u of updates) {
          const { error } = await supabase
            .from("mutfak_stok")
            .update({ miktar: u.miktar, son_guncelleme: u.son_guncelleme })
            .eq("id", u.id)
            .eq("yurt_id", yurtId);
          if (error) return dbErrorResponse(action, error, "Stok düşümü tamamlanamadı.");
        }
        return NextResponse.json({ ok: true });
      }

      // --- ARIZA & DUYURU ---
      case "maintenance_create": {
        const rawRow = (p.row || {}) as Record<string, unknown>;
        const row: Record<string, unknown> = { ...rawRow, yurt_id: yurtId };
        if (session.role === "ogrenci") {
          const selfRow = await resolveAuthenticatedStudent(supabase, yurtId, session);
          row.bildiren = selfRow?.ad_soyad || session.name;
          if (selfRow?.oda_no) {
            row.oda_no = selfRow.oda_no;
          }
        }
        const { error } = await supabase.from("arizalar").insert(row);
        if (error) return dbErrorResponse(action, error, "Arıza kaydı oluşturulamadı.");
        return NextResponse.json({ ok: true });
      }

      case "maintenance_update_status": {
        const id = String(p.id || "").trim();
        const { error } = await supabase
          .from("arizalar")
          .update({ durum: p.durum })
          .eq("id", id)
          .eq("yurt_id", yurtId);
        if (error) return dbErrorResponse(action, error, "Arıza durumu güncellenemedi.");
        return NextResponse.json({ ok: true });
      }

      case "maintenance_rate": {
        const id = String(p.id || "").trim();
        let query = supabase
          .from("arizalar")
          .update({ durum: p.durum })
          .eq("id", id)
          .eq("yurt_id", yurtId);
        if (session.role === "ogrenci") {
          const selfRow = await resolveAuthenticatedStudent(supabase, yurtId, session);
          query = query.ilike("bildiren", (selfRow?.ad_soyad || session.name).trim());
        }
        const { error } = await query;
        if (error) return dbErrorResponse(action, error, "Arıza değerlendirmesi kaydedilemedi.");
        return NextResponse.json({ ok: true });
      }

      case "maintenance_delete": {
        const id = String(p.id || "").trim();
        let query = supabase
          .from("arizalar")
          .delete()
          .eq("id", id)
          .eq("yurt_id", yurtId);
        if (session.role === "ogrenci") {
          const selfRow = await resolveAuthenticatedStudent(supabase, yurtId, session);
          query = query.ilike("bildiren", (selfRow?.ad_soyad || session.name).trim());
        }
        const { error } = await query;
        if (error) return dbErrorResponse(action, error, "Arıza kaydı silinemedi.");
        return NextResponse.json({ ok: true });
      }

      case "announcement_add": {
        const row = { ...(p.row as Record<string, unknown>), yurt_id: yurtId };
        const { error } = await supabase.from("duyurular").insert(row);
        if (error) return dbErrorResponse(action, error, "Duyuru eklenemedi.");
        return NextResponse.json({ ok: true });
      }

      case "announcement_update": {
        const id = String(p.id || "").trim();
        const rawFields = (p.fields || {}) as Record<string, unknown>;
        if (!id) {
          return NextResponse.json({ ok: false, error: "Duyuru ID zorunludur." }, { status: 400 });
        }
        const safeFields = pickAllowedFields(rawFields, ANNOUNCEMENT_UPDATE_ALLOWED_FIELDS);
        const { error } = await supabase
          .from("duyurular")
          .update(safeFields)
          .eq("id", id)
          .eq("yurt_id", yurtId);
        if (error) return dbErrorResponse(action, error, "Duyuru güncellenemedi.");
        return NextResponse.json({ ok: true });
      }

      case "announcement_delete": {
        const id = String(p.id || "").trim();
        const { error } = await supabase
          .from("duyurular")
          .delete()
          .eq("id", id)
          .eq("yurt_id", yurtId);
        if (error) return dbErrorResponse(action, error, "Duyuru silinemedi.");
        return NextResponse.json({ ok: true });
      }

      default:
        return NextResponse.json({ ok: false, error: "Desteklenmeyen işlem." }, { status: 400 });
    }
  } catch (err) {
    console.error("portal/mutate error:", err);
    return NextResponse.json(
      { ok: false, error: "Veritabanı işlemi sırasında sunucu hatası oluştu." },
      { status: 500 }
    );
  }
}
