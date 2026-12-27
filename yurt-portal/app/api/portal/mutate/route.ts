import { NextRequest, NextResponse } from "next/server";
import { createServiceSupabaseClient } from "../../../../lib/pushServer";
import { requireAuth } from "../../../../lib/serverAuth";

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
        { ok: false, error: `Tanımsız işlem: ${action}` },
        { status: 400 }
      );
    }

    const supabase = createServiceSupabaseClient();
    const yurtId = resolveScopedYurtId(session.role, session.selectedYurtId, p.yurt_id ?? p.yurtId);

    switch (action) {
      // --- YURT ISLEMLERI ---
      case "yurt_create": {
        const insertPayload = (p.yurt || {}) as Record<string, unknown>;
        const { data, error } = await supabase
          .from("yurtlar")
          .insert([insertPayload])
          .select();
        if (error) {
          return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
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
        return NextResponse.json({ ok: true, data });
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
          return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
        }
        return NextResponse.json({ ok: true });
      }

      case "yurt_update": {
        const targetId =
          session.role === "superadmin" && typeof p.id === "string" && p.id.trim()
            ? p.id.trim()
            : yurtId;
        const fields = (p.fields || {}) as Record<string, unknown>;
        const { error } = await supabase
          .from("yurtlar")
          .update(fields)
          .eq("id", targetId);
        if (error) {
          return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
        }
        return NextResponse.json({ ok: true });
      }

      case "yurt_update_limits": {
        const fields: Record<string, unknown> = {};
        if (p.camasirhane_gunluk_limit !== undefined) {
          fields.camasirhane_gunluk_limit = Number(p.camasirhane_gunluk_limit);
        }
        if (p.camasirhane_yurt_gunluk_limit !== undefined) {
          fields.camasirhane_yurt_gunluk_limit = Number(p.camasirhane_yurt_gunluk_limit);
        }
        const { error } = await supabase.from("yurtlar").update(fields).eq("id", yurtId);
        if (error) {
          return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
        }
        return NextResponse.json({ ok: true });
      }

      case "yurt_update_capacity": {
        const { error } = await supabase
          .from("yurtlar")
          .update({ kapasite: Math.max(0, Number(p.kapasite) || 0) })
          .eq("id", yurtId);
        if (error) {
          return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
        }
        return NextResponse.json({ ok: true });
      }

      case "yurt_update_admin_security": {
        const currentPass = typeof p.currentPassword === "string" ? p.currentPassword.trim() : "";
        const newPass = typeof p.newPassword === "string" ? p.newPassword.trim() : "";
        const username = typeof p.admin_kullanici_adi === "string" ? p.admin_kullanici_adi.trim() : "";
        const email = typeof p.yetkili_eposta === "string" ? p.yetkili_eposta.trim() : "";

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
          if (!currentPass || currentPass !== String((yurtRow as { admin_sifre?: string }).admin_sifre || "")) {
            return NextResponse.json(
              { ok: false, error: "Mevcut şifrenizi hatalı girdiniz." },
              { status: 400 }
            );
          }
          updateFields.admin_sifre = newPass;
          updateFields.gecici_sifre_mi = false;
          updateFields.gecici_sifre_son_kullanma = null;
        }

        const { error } = await supabase.from("yurtlar").update(updateFields).eq("id", yurtId);
        if (error) {
          return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
        }
        return NextResponse.json({ ok: true });
      }

      case "yurt_forced_password_change": {
        const newPass = String(p.newPassword || "").trim();
        if (newPass.length < 6) {
          return NextResponse.json({ ok: false, error: "Yeni şifre en az 6 karakter olmalıdır." }, { status: 400 });
        }
        const { error } = await supabase
          .from("yurtlar")
          .update({
            admin_sifre: newPass,
            gecici_sifre_mi: false,
            gecici_sifre_son_kullanma: null,
          })
          .eq("id", yurtId);
        if (error) {
          return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
        }
        return NextResponse.json({ ok: true });
      }

      // --- OGRENCI ISLEMLERI ---
      case "student_add": {
        const row = { ...(p.row as Record<string, unknown>), yurt_id: yurtId };
        const { error } = await supabase.from("ogrenciler").insert(row);
        if (error) {
          return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
        }
        if (p.mevcut_ogrenci !== undefined) {
          await supabase
            .from("yurtlar")
            .update({ mevcut_ogrenci: Number(p.mevcut_ogrenci) })
            .eq("id", yurtId);
        }
        return NextResponse.json({ ok: true });
      }

      case "student_update": {
        const id = String(p.id || "").trim();
        const fields = { ...(p.fields as Record<string, unknown>) };
        delete fields.sifre;
        delete fields.yurt_id;
        const { error } = await supabase
          .from("ogrenciler")
          .update(fields)
          .eq("id", id)
          .eq("yurt_id", yurtId);
        if (error) {
          return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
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
          return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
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
        const targetStudentName =
          session.role === "ogrenci"
            ? session.name.trim()
            : String(p.studentName || session.name).trim();
        const fields = (p.fields || {}) as Record<string, unknown>;
        const safeFields: Record<string, unknown> = {};
        if (typeof fields.kullanici_adi === "string" && fields.kullanici_adi.trim()) {
          safeFields.kullanici_adi = fields.kullanici_adi.trim();
        }
        if (typeof fields.eposta === "string" && fields.eposta.trim()) {
          safeFields.eposta = fields.eposta.trim().toLowerCase();
        }
        if (typeof fields.sifre === "string" && fields.sifre.trim()) {
          safeFields.sifre = fields.sifre.trim();
          safeFields.gecici_sifre_mi = false;
          safeFields.gecici_sifre_son_kullanma = null;
        }
        const { error } = await supabase
          .from("ogrenciler")
          .update(safeFields)
          .eq("yurt_id", yurtId)
          .ilike("ad_soyad", targetStudentName);
        if (error) {
          return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
        }
        return NextResponse.json({ ok: true });
      }

      // --- ODA ISLEMLERI ---
      case "room_add": {
        const row = { ...(p.row as Record<string, unknown>), yurt_id: yurtId };
        const { error } = await supabase.from("odalar").insert(row);
        if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
        return NextResponse.json({ ok: true });
      }

      case "room_update": {
        const id = String(p.id || "").trim();
        const fields = { ...(p.fields as Record<string, unknown>) };
        delete fields.yurt_id;
        const { error } = await supabase
          .from("odalar")
          .update(fields)
          .eq("id", id)
          .eq("yurt_id", yurtId);
        if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
        return NextResponse.json({ ok: true });
      }

      case "room_delete": {
        const id = String(p.id || "").trim();
        const { error } = await supabase
          .from("odalar")
          .delete()
          .eq("id", id)
          .eq("yurt_id", yurtId);
        if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
        return NextResponse.json({ ok: true });
      }

      // --- CAMASIRHANE MAKINELER & RANDEVULAR ---
      case "machine_add": {
        const row = { ...(p.row as Record<string, unknown>), yurt_id: yurtId };
        const { error } = await supabase.from("camasirhane_makineler").insert(row);
        if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
        return NextResponse.json({ ok: true });
      }

      case "machine_delete": {
        const id = String(p.id || "").trim();
        const { error } = await supabase
          .from("camasirhane_makineler")
          .delete()
          .eq("id", id)
          .eq("yurt_id", yurtId);
        if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
        return NextResponse.json({ ok: true });
      }

      case "laundry_add":
      case "laundry_book": {
        const row: Record<string, unknown> = { ...(p.row as Record<string, unknown>), yurt_id: yurtId };
        if (session.role === "ogrenci") {
          row.ogrenci_ad = session.name;
        }
        const { error } = await supabase.from("camasirhane_randevular").upsert(row);
        if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
        return NextResponse.json({ ok: true });
      }

      case "laundry_update_status": {
        const id = String(p.id || "").trim();
        const { error } = await supabase
          .from("camasirhane_randevular")
          .update({ durum: p.durum })
          .eq("id", id)
          .eq("yurt_id", yurtId);
        if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
        return NextResponse.json({ ok: true });
      }

      case "laundry_cancel": {
        const id = String(p.id || "").trim();
        let deleteQuery = supabase
          .from("camasirhane_randevular")
          .delete()
          .eq("id", id)
          .eq("yurt_id", yurtId);

        if (session.role === "ogrenci") {
          deleteQuery = deleteQuery.ilike("ogrenci_ad", session.name.trim());
        }

        const { error } = await deleteQuery;
        if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 400 });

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
          // Ogrenci yalnizca saatler.ratings alanini guncelleyebilir, menu metnini degistiremez
          const menuId = String(row.id || "");
          const { error } = await supabase
            .from("yemekhane_menu")
            .update({ saatler: row.saatler })
            .eq("id", menuId)
            .eq("yurt_id", yurtId);
          if (error) {
            return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
          }
          return NextResponse.json({ ok: true });
        }
        const { error } = await supabase.from("yemekhane_menu").upsert(row);
        if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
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
        if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
        return NextResponse.json({ ok: true });
      }

      case "past_menu_update": {
        const id = String(p.id || "").trim();
        const fields = (p.fields || {}) as Record<string, unknown>;
        const { error } = await supabase
          .from("yemekhane_menu")
          .update(fields)
          .eq("id", id)
          .eq("yurt_id", yurtId);
        if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
        return NextResponse.json({ ok: true });
      }

      case "past_menu_delete": {
        const id = String(p.id || "").trim();
        const { error } = await supabase
          .from("yemekhane_menu")
          .delete()
          .eq("id", id)
          .eq("yurt_id", yurtId);
        if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
        return NextResponse.json({ ok: true });
      }

      case "meal_attendance_upsert": {
        const row: Record<string, unknown> = { ...(p.row as Record<string, unknown>), yurt_id: yurtId };
        if (session.role === "ogrenci") {
          row.student_name = session.name;
          const { data: matchedStd } = await supabase
            .from("ogrenciler")
            .select("id")
            .eq("yurt_id", yurtId)
            .ilike("ad_soyad", session.name.trim())
            .limit(1)
            .maybeSingle();
          const uniqueKey = matchedStd?.id
            ? `std:${matchedStd.id}`
            : (session.identifier || session.name).trim().toLowerCase();
          row.student_key = uniqueKey;
        }
        const { error } = await supabase
          .from("yemek_katilim")
          .upsert(row, { onConflict: "student_key,date" });
        if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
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
        if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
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
        if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
        return NextResponse.json({ ok: true });
      }

      case "stock_update_qty": {
        const id = String(p.id || "").trim();
        const { error } = await supabase
          .from("mutfak_stok")
          .update({ miktar: p.miktar, son_guncelleme: p.son_guncelleme })
          .eq("id", id)
          .eq("yurt_id", yurtId);
        if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
        return NextResponse.json({ ok: true });
      }

      case "stock_delete": {
        const id = String(p.id || "").trim();
        const { error } = await supabase
          .from("mutfak_stok")
          .delete()
          .eq("id", id)
          .eq("yurt_id", yurtId);
        if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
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
          if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
        }
        return NextResponse.json({ ok: true });
      }

      // --- ARIZA & DUYURU ---
      case "maintenance_create": {
        const row: Record<string, unknown> = { ...(p.row as Record<string, unknown>), yurt_id: yurtId };
        if (session.role === "ogrenci") {
          row.bildiren = session.name;
        }
        const { error } = await supabase.from("arizalar").insert(row);
        if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
        return NextResponse.json({ ok: true });
      }

      case "maintenance_update_status": {
        const id = String(p.id || "").trim();
        const { error } = await supabase
          .from("arizalar")
          .update({ durum: p.durum })
          .eq("id", id)
          .eq("yurt_id", yurtId);
        if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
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
          query = query.ilike("bildiren", session.name.trim());
        }
        const { error } = await query;
        if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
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
          query = query.ilike("bildiren", session.name.trim());
        }
        const { error } = await query;
        if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
        return NextResponse.json({ ok: true });
      }

      case "announcement_add": {
        const row = { ...(p.row as Record<string, unknown>), yurt_id: yurtId };
        const { error } = await supabase.from("duyurular").insert(row);
        if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
        return NextResponse.json({ ok: true });
      }

      case "announcement_update": {
        const id = String(p.id || "").trim();
        const fields = (p.fields || {}) as Record<string, unknown>;
        if (!id) {
          return NextResponse.json({ ok: false, error: "Duyuru ID zorunludur." }, { status: 400 });
        }
        const { error } = await supabase
          .from("duyurular")
          .update(fields)
          .eq("id", id)
          .eq("yurt_id", yurtId);
        if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
        return NextResponse.json({ ok: true });
      }

      case "announcement_delete": {
        const id = String(p.id || "").trim();
        const { error } = await supabase
          .from("duyurular")
          .delete()
          .eq("id", id)
          .eq("yurt_id", yurtId);
        if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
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
