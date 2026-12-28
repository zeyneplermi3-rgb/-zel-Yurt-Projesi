"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { getTabAuthHeaders, portalMutate } from "../../lib/portalClient";
import { getTodayDateKey } from "../../lib/menuUtils";

interface DbPastMenuRow {
  id: string;
  yurt_id?: string | null;
  tarih?: string | null;
  kahvalti_menu?: string | null;
  kahvalti_saat?: string | null;
  aksam_menu?: string | null;
  aksam_saat?: string | null;
  saatler?: { archived?: boolean } | null;
  created_at?: string | null;
}

interface PastMenuItem {
  id: string;
  tarih: string;
  kahvalti: string;
  kahvaltiSaat: string;
  aksam: string;
  aksamSaat: string;
}

interface PastMenusPanelProps {
  yurtId?: string;
  refreshKey?: number;
  onStatusToast?: (message: string) => void;
  onMenuChanged?: (payload: {
    id: string;
    tarih: string;
    kahvalti: string;
    aksam: string;
    deleted?: boolean;
  }) => void;
}

type MealFilter = "tumu" | "kahvalti" | "aksam";

const SHORT_MONTHS = ["OCA", "ŞUB", "MAR", "NİS", "MAY", "HAZ", "TEM", "AĞU", "EYL", "EKİ", "KAS", "ARA"];
const WEEKDAYS_TR = ["Pazar", "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi"];

function getDateParts(dateStr: string): {
  dayNum: string;
  monthShort: string;
  weekday: string;
  year: string;
  fullLabel: string;
} {
  const parts = dateStr.split("-").map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) {
    return { dayNum: "--", monthShort: "---", weekday: "", year: "", fullLabel: dateStr };
  }
  const [year, month, day] = parts;
  const date = new Date(year, month - 1, day);
  const fullLabel = date.toLocaleDateString("tr-TR", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  return {
    dayNum: String(day).padStart(2, "0"),
    monthShort: SHORT_MONTHS[month - 1] || "---",
    weekday: WEEKDAYS_TR[date.getDay()] || "",
    year: String(year),
    fullLabel,
  };
}

function parseMenuLines(raw: string): string[] {
  return raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

export default function PastMenusPanel({
  yurtId,
  refreshKey = 0,
  onStatusToast,
  onMenuChanged,
}: PastMenusPanelProps) {
  const [items, setItems] = useState<PastMenuItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [mealFilter, setMealFilter] = useState<MealFilter>("tumu");
  const [showAll, setShowAll] = useState<boolean>(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editKahvalti, setEditKahvalti] = useState<string>("");
  const [editAksam, setEditAksam] = useState<string>("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [isOpen, setIsOpen] = useState<boolean>(false);

  const loadPastMenusData = useCallback(
    async (targetYurtId?: string): Promise<{ items: PastMenuItem[]; errorText: string | null }> => {
      if (!targetYurtId) {
        return { items: [], errorText: null };
      }

      try {
        const res = await fetch(
          `/api/portal/data?scope=past-menus&yurtId=${encodeURIComponent(targetYurtId)}`,
          {
            credentials: "include",
            cache: "no-store",
            headers: {
              ...getTabAuthHeaders(),
            },
          }
        );
        const json = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          items?: DbPastMenuRow[];
          error?: string;
        };

        if (!res.ok || !json.ok) {
          return {
            items: [],
            errorText: `Menüler yüklenemedi: ${json?.error || res.status}`,
          };
        }

        const data = json.items || [];

        const seenDates = new Set<string>();
        const seenIds = new Set<string>();
        const mapped: PastMenuItem[] = [];

        for (const row of (data || []) as DbPastMenuRow[]) {
          const tarih = (row.tarih || "").trim();
          const isArchived = row.id.includes("_arsiv_") || row.saatler?.archived === true;
          if (!tarih) continue;
          if (isArchived) {
            if (seenIds.has(row.id)) continue;
          } else if (seenDates.has(tarih)) {
            continue;
          }

          const kahvalti = (row.kahvalti_menu || "").trim();
          const aksam = (row.aksam_menu || "").trim();
          if (!kahvalti && !aksam) continue;

          seenIds.add(row.id);
          if (!isArchived) {
            seenDates.add(tarih);
          }

          mapped.push({
            id: row.id,
            tarih,
            kahvalti,
            kahvaltiSaat: row.kahvalti_saat || "07:30 - 10:00",
            aksam,
            aksamSaat: row.aksam_saat || "18:00 - 20:30",
          });
        }

        return { items: mapped, errorText: null };
      } catch {
        return { items: [], errorText: "Geçmiş menüler yüklenirken hata oluştu." };
      }
    },
    []
  );

  useEffect(() => {
    let cancelled = false;
    loadPastMenusData(yurtId).then((res) => {
      if (cancelled) return;
      setItems(res.items);
      setErrorText(res.errorText);
      setIsLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [loadPastMenusData, yurtId, refreshKey]);

  const fetchPastMenus = useCallback(async () => {
    setIsLoading(true);
    setErrorText(null);
    const res = await loadPastMenusData(yurtId);
    setItems(res.items);
    setErrorText(res.errorText);
    setIsLoading(false);
  }, [loadPastMenusData, yurtId]);

  const handleStartEdit = (item: PastMenuItem) => {
    setEditingId(item.id);
    setEditKahvalti(item.kahvalti);
    setEditAksam(item.aksam);
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    setEditKahvalti("");
    setEditAksam("");
  };

  const handleSaveEdit = async (item: PastMenuItem) => {
    const nextKahvalti = editKahvalti.trim();
    const nextAksam = editAksam.trim();

    if (!nextKahvalti && !nextAksam) {
      if (onStatusToast) {
        onStatusToast("En az bir öğün içeriği girin veya menüyü silin.");
      }
      return;
    }

    setBusyId(item.id);
    try {
      const gorunumModu = nextKahvalti && nextAksam ? "birlikte" : "tek";
      const aktifOgun = nextKahvalti && !nextAksam ? "kahvalti" : "aksam";

      const res = await portalMutate("past_menu_update", {
        yurtId,
        id: item.id,
        fields: {
          kahvalti_menu: nextKahvalti,
          aksam_menu: nextAksam,
          gorunum_modu: gorunumModu,
          aktif_ogun: aktifOgun,
        },
      });

      if (!res.ok) {
        if (onStatusToast) {
          onStatusToast(`Menü güncellenemedi: ${res.error || "Hata"}`);
        }
        return;
      }

      setItems((prev) =>
        prev.map((row) =>
          row.id === item.id ? { ...row, kahvalti: nextKahvalti, aksam: nextAksam } : row
        )
      );
      setEditingId(null);
      if (onMenuChanged) {
        onMenuChanged({
          id: item.id,
          tarih: item.tarih,
          kahvalti: nextKahvalti,
          aksam: nextAksam,
        });
      }
      if (onStatusToast) {
        onStatusToast(`${getDateParts(item.tarih).fullLabel} menüsü güncellendi.`);
      }
    } catch {
      if (onStatusToast) {
        onStatusToast("Menü güncellenirken hata oluştu.");
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (item: PastMenuItem) => {
    const label = getDateParts(item.tarih).fullLabel;
    if (!confirm(`${label} menüsü kalıcı olarak silinsin mi?`)) {
      return;
    }

    setBusyId(item.id);
    try {
      const res = await portalMutate("past_menu_delete", {
        yurtId,
        id: item.id,
      });

      if (!res.ok) {
        if (onStatusToast) {
          onStatusToast(`Menü silinemedi: ${res.error || "Hata"}`);
        }
        return;
      }

      setItems((prev) => prev.filter((row) => row.id !== item.id));
      if (editingId === item.id) {
        handleCancelEdit();
      }
      if (onMenuChanged) {
        onMenuChanged({
          id: item.id,
          tarih: item.tarih,
          kahvalti: "",
          aksam: "",
          deleted: true,
        });
      }
      if (onStatusToast) {
        onStatusToast(`${label} menüsü silindi.`);
      }
    } catch {
      if (onStatusToast) {
        onStatusToast("Menü silinirken hata oluştu.");
      }
    } finally {
      setBusyId(null);
    }
  };

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLocaleLowerCase("tr-TR");
    return items.filter((item) => {
      if (mealFilter === "kahvalti" && !item.kahvalti) return false;
      if (mealFilter === "aksam" && !item.aksam) return false;
      if (!q) return true;
      const parts = getDateParts(item.tarih);
      const dateSearch = `${parts.fullLabel} ${parts.weekday} ${item.tarih}`.toLocaleLowerCase("tr-TR");
      return (
        dateSearch.includes(q) ||
        item.kahvalti.toLocaleLowerCase("tr-TR").includes(q) ||
        item.aksam.toLocaleLowerCase("tr-TR").includes(q)
      );
    });
  }, [items, mealFilter, searchQuery]);

  const visibleItems = showAll ? filteredItems : filteredItems.slice(0, 6);

  return (
    <section className="bg-white dark:bg-[#1E293B] border border-[#E2E8F0] dark:border-[#334155] rounded-2xl sm:rounded-3xl shadow-xs overflow-hidden transition-colors">
      {/* Üst Başlık (Açılır / Kapanır) */}
      <div
        onClick={() => setIsOpen((prev) => !prev)}
        className={`px-4 py-4 sm:px-6 sm:py-5 flex items-center justify-between gap-3 cursor-pointer hover:bg-[#F8FAFC]/60 dark:hover:bg-[#0F172A]/40 transition-colors ${
          isOpen ? "border-b border-[#E2E8F0] dark:border-[#334155]" : ""
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-sky-50 dark:bg-sky-950/50 border border-sky-200/70 dark:border-sky-800/50 text-[#0284C7] dark:text-[#38BDF8] flex items-center justify-center shrink-0">
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"
              />
            </svg>
          </div>
          <div className="flex items-center gap-2 min-w-0 flex-wrap">
            <h4 className="text-sm sm:text-base font-bold text-[#0F172A] dark:text-[#F1F5F9] truncate">
              Geçmiş Yemek Menüleri
            </h4>
            <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#F1F5F9] dark:bg-[#0F172A] text-[#0284C7] dark:text-[#38BDF8] border border-[#E2E8F0] dark:border-[#334155]">
              {items.length}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            onClick={() => {
              if (!isOpen) setIsOpen(true);
              void fetchPastMenus();
            }}
            disabled={isLoading}
            aria-label="Geçmiş menüleri yenile"
            title="Yenile"
            className="w-11 h-11 rounded-xl flex items-center justify-center bg-[#F8FAFC] dark:bg-[#0F172A] hover:bg-[#F1F5F9] dark:hover:bg-slate-800 text-[#64748B] dark:text-[#94A3B8] hover:text-[#0284C7] dark:hover:text-[#38BDF8] border border-[#E2E8F0] dark:border-[#334155] transition-colors cursor-pointer disabled:opacity-60 shrink-0"
          >
            <svg
              className={`w-4 h-4 ${isLoading ? "animate-spin" : ""}`}
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
              />
            </svg>
          </button>

          <button
            type="button"
            onClick={() => setIsOpen((prev) => !prev)}
            aria-expanded={isOpen}
            aria-label={isOpen ? "Geçmiş menüleri kapat" : "Geçmiş menüleri aç"}
            title={isOpen ? "Kapat" : "Aç"}
            className="w-11 h-11 rounded-xl flex items-center justify-center bg-[#F8FAFC] dark:bg-[#0F172A] hover:bg-[#F1F5F9] dark:hover:bg-slate-800 text-[#0F172A] dark:text-[#F1F5F9] border border-[#E2E8F0] dark:border-[#334155] transition-colors cursor-pointer shrink-0"
          >
            <svg
              className={`w-4 h-4 transition-transform duration-200 ${isOpen ? "rotate-180" : ""}`}
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2.5}
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
            </svg>
          </button>
        </div>
      </div>

      {isOpen && (
      <>
      {/* Arama ve Filtre Çubuğu */}
      <div className="px-4 py-3 sm:px-6 bg-[#F8FAFC]/70 dark:bg-[#0F172A]/40 border-b border-[#E2E8F0] dark:border-[#334155] flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1 min-w-0">
          <svg
            className="w-4 h-4 text-[#94A3B8] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M21 21l-4.35-4.35M17 11a6 6 0 11-12 0 6 6 0 0112 0z"
            />
          </svg>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setShowAll(false);
            }}
            placeholder="Yemek veya tarih ara..."
            className="w-full min-h-[44px] bg-white dark:bg-[#1E293B] border border-[#E2E8F0] dark:border-[#334155] rounded-xl pl-10 pr-3.5 py-2 text-xs sm:text-sm text-[#0F172A] dark:text-[#F1F5F9] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#0284C7] focus:ring-2 focus:ring-[#0284C7]/20"
          />
        </div>

        <div className="grid grid-cols-3 sm:inline-flex items-center gap-1 bg-white dark:bg-[#1E293B] p-1 rounded-xl border border-[#E2E8F0] dark:border-[#334155] shrink-0">
          {(
            [
              { id: "tumu", label: "Tümü" },
              { id: "kahvalti", label: "Kahvaltı" },
              { id: "aksam", label: "Akşam" },
            ] as const
          ).map((filter) => {
            const active = mealFilter === filter.id;
            return (
              <button
                key={filter.id}
                type="button"
                onClick={() => {
                  setMealFilter(filter.id);
                  setShowAll(false);
                }}
                className={`px-3 py-1.5 min-h-[36px] rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                  active
                    ? "bg-[#0284C7] text-white shadow-xs"
                    : "text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F1F5F9]"
                }`}
              >
                {filter.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Liste Alanı */}
      <div className="p-4 sm:p-6">
        {errorText ? (
          <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-xs font-medium text-rose-700 dark:text-rose-300">
            {errorText}
          </div>
        ) : isLoading ? (
          <div className="space-y-3">
            {[1, 2].map((skeleton) => (
              <div
                key={skeleton}
                className="p-4 rounded-2xl bg-[#F8FAFC] dark:bg-[#0F172A] border border-[#E2E8F0] dark:border-[#334155] animate-pulse flex items-center gap-3"
              >
                <div className="w-12 h-12 rounded-xl bg-slate-200 dark:bg-slate-700 shrink-0" />
                <div className="flex-1 space-y-2">
                  <div className="h-3.5 w-32 bg-slate-200 dark:bg-slate-700 rounded" />
                  <div className="h-3 w-3/4 bg-slate-200 dark:bg-slate-700 rounded" />
                </div>
              </div>
            ))}
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="py-8 px-4 rounded-2xl bg-[#F8FAFC] dark:bg-[#0F172A] border border-dashed border-[#CBD5E1] dark:border-[#334155] text-center">
            <p className="text-xs font-semibold text-[#64748B] dark:text-[#94A3B8]">
              {items.length === 0 ? "Henüz geçmiş menü kaydı yok." : "Eşleşen menü bulunamadı."}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {visibleItems.map((item) => {
              const dateInfo = getDateParts(item.tarih);
              const kahvaltiLines = parseMenuLines(item.kahvalti);
              const aksamLines = parseMenuLines(item.aksam);
              const isEditing = editingId === item.id;
              const isBusy = busyId === item.id;

              return (
                <article
                  key={item.id}
                  className="rounded-2xl bg-[#F8FAFC] dark:bg-[#0F172A] border border-[#E2E8F0] dark:border-[#334155] hover:border-[#CBD5E1] dark:hover:border-[#475569] p-3.5 sm:p-4 transition-colors"
                >
                  {/* Üst Kısım: Takvim Rozeti + Tarih + Aksiyon İkonları */}
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-12 h-12 rounded-xl bg-white dark:bg-[#1E293B] border border-[#E2E8F0] dark:border-[#334155] flex flex-col items-center justify-center shrink-0 shadow-2xs">
                        <span className="text-sm font-black leading-none text-[#0F172A] dark:text-[#F1F5F9]">
                          {dateInfo.dayNum}
                        </span>
                        <span className="text-[9.5px] font-extrabold tracking-wider text-[#0284C7] dark:text-[#38BDF8] mt-1 leading-none">
                          {dateInfo.monthShort}
                        </span>
                      </div>

                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                          <span className="text-xs sm:text-sm font-bold text-[#0F172A] dark:text-[#F1F5F9] truncate">
                            {dateInfo.fullLabel}
                          </span>
                          {item.tarih === getTodayDateKey() && !item.id.includes("_arsiv_") && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60">
                              Bugün
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8] mt-0.5">
                          {dateInfo.weekday}
                        </div>
                      </div>
                    </div>

                    {!isEditing && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleStartEdit(item)}
                          aria-label="Menüyü düzenle"
                          title="Düzenle"
                          className="w-11 h-11 rounded-xl flex items-center justify-center bg-white dark:bg-[#1E293B] hover:bg-sky-50 dark:hover:bg-sky-950/50 text-[#64748B] dark:text-[#94A3B8] hover:text-[#0284C7] dark:hover:text-[#38BDF8] border border-[#E2E8F0] dark:border-[#334155] hover:border-[#0284C7]/50 transition-colors cursor-pointer disabled:opacity-60"
                        >
                          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"
                            />
                          </svg>
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleDelete(item)}
                          aria-label="Menüyü sil"
                          title="Sil"
                          className="w-11 h-11 rounded-xl flex items-center justify-center bg-white dark:bg-[#1E293B] hover:bg-rose-50 dark:hover:bg-rose-950/40 text-[#64748B] dark:text-[#94A3B8] hover:text-rose-600 dark:hover:text-rose-400 border border-[#E2E8F0] dark:border-[#334155] hover:border-rose-300 dark:hover:border-rose-800/60 transition-colors cursor-pointer disabled:opacity-60"
                        >
                          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
                            />
                          </svg>
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Alt Kısım: Düzenleme Formu veya Kompakt Yemek Etiketleri */}
                  {isEditing ? (
                    <div className="mt-3.5 pt-3.5 border-t border-[#E2E8F0] dark:border-[#334155] space-y-3">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                          <label className="block text-[11px] font-bold text-[#64748B] dark:text-[#94A3B8]">
                            Sabah Kahvaltısı
                          </label>
                          <textarea
                            rows={4}
                            value={editKahvalti}
                            onChange={(e) => setEditKahvalti(e.target.value)}
                            placeholder="Kahvaltı menüsü..."
                            className="w-full bg-white dark:bg-[#1E293B] border border-[#E2E8F0] dark:border-[#334155] rounded-xl px-3 py-2 text-xs sm:text-sm text-[#0F172A] dark:text-[#F1F5F9] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#0284C7] focus:ring-2 focus:ring-[#0284C7]/20 resize-y"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label className="block text-[11px] font-bold text-[#64748B] dark:text-[#94A3B8]">
                            Akşam Yemeği
                          </label>
                          <textarea
                            rows={4}
                            value={editAksam}
                            onChange={(e) => setEditAksam(e.target.value)}
                            placeholder="Akşam menüsü..."
                            className="w-full bg-white dark:bg-[#1E293B] border border-[#E2E8F0] dark:border-[#334155] rounded-xl px-3 py-2 text-xs sm:text-sm text-[#0F172A] dark:text-[#F1F5F9] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#0284C7] focus:ring-2 focus:ring-[#0284C7]/20 resize-y"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:flex sm:justify-end gap-2">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={handleCancelEdit}
                          className="px-4 py-2 min-h-[44px] rounded-xl text-xs font-bold bg-white dark:bg-[#1E293B] hover:bg-[#F1F5F9] dark:hover:bg-slate-800 text-[#64748B] dark:text-[#94A3B8] border border-[#E2E8F0] dark:border-[#334155] transition-colors cursor-pointer disabled:opacity-60"
                        >
                          İptal
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleSaveEdit(item)}
                          className="px-4 py-2 min-h-[44px] rounded-xl text-xs font-bold bg-[#0284C7] hover:bg-[#0369A1] text-white border border-[#0369A1] transition-colors cursor-pointer disabled:opacity-60 shadow-xs"
                        >
                          {isBusy ? "Kaydediliyor..." : "Kaydet"}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-3 pt-3 border-t border-[#E2E8F0]/80 dark:border-[#334155]/80 space-y-2.5">
                      {kahvaltiLines.length > 0 && (
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-amber-700 dark:text-amber-300">
                              <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                              Kahvaltı
                            </span>
                            <span className="text-[10.5px] font-mono text-[#64748B] dark:text-[#94A3B8]">
                              {item.kahvaltiSaat}
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {kahvaltiLines.map((line, idx) => (
                              <span
                                key={idx}
                                className="inline-flex items-center px-2.5 py-1 rounded-lg bg-white dark:bg-[#1E293B] border border-[#E2E8F0] dark:border-[#334155] text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9] break-words"
                              >
                                {line}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      {aksamLines.length > 0 && (
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#0284C7] dark:text-[#38BDF8]">
                              <span className="w-1.5 h-1.5 rounded-full bg-[#0284C7]" />
                              Akşam Yemeği
                            </span>
                            <span className="text-[10.5px] font-mono text-[#64748B] dark:text-[#94A3B8]">
                              {item.aksamSaat}
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {aksamLines.map((line, idx) => (
                              <span
                                key={idx}
                                className="inline-flex items-center px-2.5 py-1 rounded-lg bg-white dark:bg-[#1E293B] border border-[#E2E8F0] dark:border-[#334155] text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9] break-words"
                              >
                                {line}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </article>
              );
            })}

            {filteredItems.length > 6 && (
              <button
                type="button"
                onClick={() => setShowAll((prev) => !prev)}
                className="w-full py-2.5 min-h-[44px] rounded-xl text-xs font-bold bg-[#F8FAFC] dark:bg-[#0F172A] hover:bg-[#F1F5F9] dark:hover:bg-slate-800 text-[#0284C7] dark:text-[#38BDF8] border border-[#E2E8F0] dark:border-[#334155] transition-colors cursor-pointer"
              >
                {showAll
                  ? "Daha Az Göster"
                  : `Tümünü Göster (${filteredItems.length - 6})`}
              </button>
            )}
          </div>
        )}
      </div>
      </>
      )}
    </section>
  );
}
