import { NextRequest, NextResponse } from "next/server";
import { createServiceSupabaseClient } from "../../../../lib/pushServer";
import { requireAuth } from "../../../../lib/serverAuth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req, ["ogrenci", "yonetici", "superadmin"]);
  if (!auth.ok) {
    return auth.response;
  }

  const { session } = auth;
  const supabase = createServiceSupabaseClient();
  const scope = req.nextUrl.searchParams.get("scope") || "all";
  const requestedYurtId = req.nextUrl.searchParams.get("yurtId")?.trim() || "";

  try {
    // Past menus scope for PastMenusPanel
    if (scope === "past-menus") {
      if (session.role === "ogrenci") {
        return NextResponse.json(
          { ok: false, error: "Bu işlem için yetkiniz bulunmuyor." },
          { status: 403 }
        );
      }
      const targetYurtId =
        session.role === "superadmin"
          ? requestedYurtId || session.selectedYurtId
          : session.selectedYurtId;

      if (!targetYurtId) {
        return NextResponse.json({ ok: true, items: [] });
      }

      const { data, error } = await supabase
        .from("yemekhane_menu")
        .select(
          "id, yurt_id, tarih, kahvalti_menu, kahvalti_saat, aksam_menu, aksam_saat, saatler, created_at"
        )
        .eq("yurt_id", targetYurtId)
        .order("tarih", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(80);

      if (error) {
        console.error("portal/data past-menus error:", error);
        return NextResponse.json(
          { ok: false, error: "Menüler yüklenemedi." },
          { status: 500 }
        );
      }

      return NextResponse.json({ ok: true, items: data || [] });
    }

    // 1. Yurtlar (SuperAdmin tum yurtlari, yonetici/ogrenci yalnizca kendi yurdunu gorur)
    let yurtQuery = supabase
      .from("yurtlar")
      .select("*")
      .order("created_at", { ascending: false });

    if (session.role !== "superadmin" && session.selectedYurtId) {
      yurtQuery = yurtQuery.eq("id", session.selectedYurtId);
    }

    const { data: yurtRowsRaw, error: yurtErr } = await yurtQuery;
    if (yurtErr) {
      console.error("portal/data yurtlar error:", yurtErr);
      return NextResponse.json(
        { ok: false, error: "Yurt verisi alınamadı." },
        { status: 500 }
      );
    }

    const yurtRows = (yurtRowsRaw || []) as Array<Record<string, unknown>>;
    const sanitizedYurtlar = yurtRows.map((row) => {
      const copy = { ...row };
      delete copy.admin_sifre;
      return copy;
    });

    const curYurtId =
      session.role === "superadmin"
        ? requestedYurtId ||
          (yurtRows[0]?.id as string | undefined) ||
          session.selectedYurtId ||
          "af81f031-1988-401e-84af-42ac75b4d409"
        : session.selectedYurtId ||
          (yurtRows[0]?.id as string | undefined) ||
          "af81f031-1988-401e-84af-42ac75b4d409";

    const [
      stdRes,
      roomRes,
      mntRes,
      ancRes,
      machRes,
      slotRes,
      menuRes,
      attRes,
      stockRes,
    ] = await Promise.all([
      supabase
        .from("ogrenciler")
        .select("*")
        .eq("yurt_id", curYurtId)
        .order("created_at", { ascending: false }),
      supabase
        .from("odalar")
        .select("*")
        .eq("yurt_id", curYurtId)
        .order("oda_no", { ascending: true }),
      supabase
        .from("arizalar")
        .select("*")
        .eq("yurt_id", curYurtId)
        .order("created_at", { ascending: false }),
      supabase
        .from("duyurular")
        .select("*")
        .eq("yurt_id", curYurtId)
        .order("created_at", { ascending: false }),
      supabase
        .from("camasirhane_makineler")
        .select("*")
        .eq("yurt_id", curYurtId)
        .order("name", { ascending: true }),
      supabase
        .from("camasirhane_randevular")
        .select("*")
        .eq("yurt_id", curYurtId)
        .order("created_at", { ascending: false }),
      supabase
        .from("yemekhane_menu")
        .select("*")
        .eq("yurt_id", curYurtId)
        .order("created_at", { ascending: false })
        .limit(1),
      supabase
        .from("yemek_katilim")
        .select("*")
        .eq("yurt_id", curYurtId)
        .order("created_at", { ascending: false }),
      supabase
        .from("mutfak_stok")
        .select("*")
        .eq("yurt_id", curYurtId)
        .order("malzeme_adi", { ascending: true }),
    ]);

    const rawStudents = (stdRes.data || []) as Array<Record<string, unknown>>;
    const sessionNameLower = session.name.trim().toLocaleLowerCase("tr-TR");
    const selfStudentRow =
      session.role === "ogrenci"
        ? rawStudents.find((st) =>
            session.userId
              ? String(st.id || "") === session.userId
              : String(st.ad_soyad || "").trim().toLocaleLowerCase("tr-TR") ===
                sessionNameLower
          )
        : null;

    const selfStudentId = selfStudentRow ? String(selfStudentRow.id || "") : "";
    const selfStudentNameLower = selfStudentRow
      ? String(selfStudentRow.ad_soyad || "").trim().toLocaleLowerCase("tr-TR")
      : sessionNameLower;

    const sanitizedStudents = (
      session.role === "ogrenci"
        ? selfStudentRow
          ? [selfStudentRow]
          : []
        : rawStudents
    ).map((st) => {
      const copy = { ...st };
      delete copy.sifre;
      return copy;
    });

    const rawMaintenance = (mntRes.data || []) as Array<Record<string, unknown>>;
    const scopedMaintenance =
      session.role === "ogrenci"
        ? rawMaintenance.filter(
            (m) =>
              String(m.bildiren || "").trim().toLocaleLowerCase("tr-TR") ===
              selfStudentNameLower
          )
        : rawMaintenance;

    const rawAttendance = (attRes.data || []) as Array<Record<string, unknown>>;
    const scopedAttendance =
      session.role === "ogrenci"
        ? rawAttendance.filter((a) => {
            const key = String(a.student_key || "").trim().toLowerCase();
            const sName = String(a.student_name || "")
              .trim()
              .toLocaleLowerCase("tr-TR");
            return (
              (selfStudentId && key === `std:${selfStudentId.toLowerCase()}`) ||
              sName === selfStudentNameLower
            );
          })
        : rawAttendance;

    return NextResponse.json(
      {
        ok: true,
        curYurtId,
        yurtlar: sanitizedYurtlar,
        students: sanitizedStudents,
        rooms: roomRes.data || [],
        maintenanceTickets: scopedMaintenance,
        announcements: ancRes.data || [],
        laundryMachines: machRes.data || [],
        laundrySlots: slotRes.data || [],
        menuRows: menuRes.data || [],
        mealAttendance: scopedAttendance,
        kitchenStock: session.role === "ogrenci" ? [] : stockRes.data || [],
      },
      {
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
        },
      }
    );
  } catch (err) {
    console.error("portal/data error:", err);
    return NextResponse.json(
      { ok: false, error: "Veritabanı verileri yüklenemedi." },
      { status: 500 }
    );
  }
}
