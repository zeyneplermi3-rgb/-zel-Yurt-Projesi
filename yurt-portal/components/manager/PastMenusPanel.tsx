"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "../../lib/supabaseClient";
import { getTodayDateKey } from "../../lib/menuUtils";

interface DbPastMenuRow {
  id: string;
  yurt_id?: string | null;
  tarih?: string | null;
  kahvalti_menu?: string | null;
  kahvalti_saat?: string | null;
  aksam_menu?: string | null;
  aksam_saat?: string | null;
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
}

type MealFilter = "tumu" | "kahvalti" | "aksam";

function formatPastMenuDate(dateStr: string): string {
  const parts = dateStr.split("-").map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return dateStr;
  const [year, month, day] = parts;
  const date = new Date(year, month - 1, day);
  return date.toLocaleDateString("tr-TR", {
    day: "numeric",
    month: "long",
    year: "numeric",
    weekday: "long",
  });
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
}: PastMenusPanelProps) {
  const supabase = useMemo(() => createClient(), []);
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

  const loadPastMenusData = useCallback(
    async (targetYurtId?: string): Promise<{ items: PastMenuItem[]; errorText: string | null }> => {
      if (!targetYurtId) {
        return { items: [], errorText: null };
      }

      try {
        const todayKey = getTodayDateKey();
        const { data, error } = await supabase
          .from("yemekhane_menu")
          .select(
            "id, yurt_id, tarih, kahvalti_menu, kahvalti_saat, aksam_menu, aksam_saat, created_at"
          )
          .eq("yurt_id", targetYurtId)
          .lt("tarih", todayKey)
          .order("tarih", { ascending: false })
          .order("created_at", { ascending: false })
          .limit(60);

        if (error) {
          return { items: [], errorText: `Geçmiş menüler yüklenemedi: ${error.message}` };
        }

        const seenDates = new Set<string>();
        const mapped: PastMenuItem[] = [];

        for (const row of (data || []) as DbPastMenuRow[]) {
          const tarih = (row.tarih || "").trim();
          if (!tarih || seenDates.has(tarih)) continue;

          const kahvalti = (row.kahvalti_menu || "").trim();
          const aksam = (row.aksam_menu || "").trim();
          if (!kahvalti && !aksam) continue;

          seenDates.add(tarih);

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
    [supabase]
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

      const { error } = await supabase
        .from("yemekhane_menu")
        .update({
          kahvalti_menu: nextKahvalti,
          aksam_menu: nextAksam,
          gorunum_modu: gorunumModu,
          aktif_ogun: aktifOgun,
        })
        .eq("id", item.id);

      if (error) {
        if (onStatusToast) {
          onStatusToast(`Menü güncellenemedi: ${error.message}`);
        }
        return;
      }

      setItems((prev) =>
        prev.map((row) =>
          row.id === item.id ? { ...row, kahvalti: nextKahvalti, aksam: nextAksam } : row
        )
      );
      setEditingId(null);
      if (onStatusToast) {
        onStatusToast(`${formatPastMenuDate(item.tarih)} menüsü güncellendi.`);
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
    if (!confirm(`${formatPastMenuDate(item.tarih)} menüsü kalıcı olarak silinsin mi?`)) {
      return;
    }

    setBusyId(item.id);
    try {
      const { error } = await supabase.from("yemekhane_menu").delete().eq("id", item.id);

      if (error) {
        if (onStatusToast) {
          onStatusToast(`Menü silinemedi: ${error.message}`);
        }
        return;
      }

      setItems((prev) => prev.filter((row) => row.id !== item.id));
      if (editingId === item.id) {
        handleCancelEdit();
      }
      if (onStatusToast) {
        onStatusToast(`${formatPastMenuDate(item.tarih)} menüsü silindi.`);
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
      const formattedDate = formatPastMenuDate(item.tarih).toLocaleLowerCase("tr-TR");
      return (
        item.tarih.toLowerCase().includes(q) ||
        formattedDate.includes(q) ||
        item.kahvalti.toLocaleLowerCase("tr-TR").includes(q) ||
        item.aksam.toLocaleLowerCase("tr-TR").includes(q)
      );
    });
  }, [items, mealFilter, searchQuery]);

  const visibleItems = showAll ? filteredItems : filteredItems.slice(0, 5);

  return (
    <div className="bg-white dark:bg-[#1E293B] border border-[#E2E8F0] dark:border-[#334155] p-5 sm:p-7 rounded-2xl sm:rounded-3xl space-y-4 shadow-xs transition-colors">
      {/* Başlık ve Yenile */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#E2E8F0] dark:border-[#334155]">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-2xl bg-[#F1F5F9] dark:bg-[#0F172A] text-[#0284C7] dark:text-[#38BDF8] flex items-center justify-center shrink-0">
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
              />
            </svg>
          </div>
          <div className="flex items-center gap-2 flex-wrap min-w-0">
            <h4 className="text-sm sm:text-base font-bold text-[#0F172A] dark:text-[#F1F5F9]">
              Geçmiş Yemek Menüleri
            </h4>
            <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#F1F5F9] dark:bg-[#0F172A] text-[#0284C7] dark:text-[#38BDF8] border border-[#E2E8F0] dark:border-[#334155]">
              {items.length}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={fetchPastMenus}
          disabled={isLoading}
          className="w-full sm:w-auto px-3.5 py-2 min-h-[44px] rounded-xl text-xs font-bold bg-[#F8FAFC] dark:bg-[#0F172A] hover:bg-[#F1F5F9] dark:hover:bg-slate-800 text-[#0F172A] dark:text-[#F1F5F9] border border-[#E2E8F0] dark:border-[#334155] transition-colors cursor-pointer disabled:opacity-60 shrink-0"
        >
          {isLoading ? "Yükleniyor..." : "Yenile"}
        </button>
      </div>

      {/* Arama ve Öğün Filtresi */}
      <div className="flex flex-col sm:flex-row gap-2.5">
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
            placeholder="Menü veya tarih ara..."
            className="w-full min-h-[44px] bg-[#F8FAFC] dark:bg-[#0F172A] border border-[#E2E8F0] dark:border-[#334155] rounded-xl pl-10 pr-3.5 py-2 text-xs sm:text-sm text-[#0F172A] dark:text-[#F1F5F9] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#0284C7] focus:ring-2 focus:ring-[#0284C7]/20"
          />
        </div>

        <div className="grid grid-cols-3 sm:inline-flex items-center gap-1 bg-[#F8FAFC] dark:bg-[#0F172A] p-1 rounded-xl border border-[#E2E8F0] dark:border-[#334155] shrink-0">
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
                className={`px-3 py-2 min-h-[38px] rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? "bg-[#0284C7] text-white border border-[#0369A1] shadow-xs"
                    : "text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F1F5F9]"
                }`}
              >
                {filter.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* İçerik */}
      {errorText ? (
        <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-xs font-medium text-rose-700 dark:text-rose-300">
          {errorText}
        </div>
      ) : isLoading ? (
        <div className="space-y-2.5">
          {[1, 2].map((skeleton) => (
            <div
              key={skeleton}
              className="p-4 rounded-2xl bg-[#F8FAFC] dark:bg-[#0F172A] border border-[#E2E8F0] dark:border-[#334155] animate-pulse space-y-2"
            >
              <div className="h-4 w-40 bg-slate-200 dark:bg-slate-700 rounded" />
              <div className="h-3 w-full bg-slate-200 dark:bg-slate-700 rounded" />
              <div className="h-3 w-2/3 bg-slate-200 dark:bg-slate-700 rounded" />
            </div>
          ))}
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="p-5 rounded-2xl bg-[#F8FAFC] dark:bg-[#0F172A] border border-dashed border-[#CBD5E1] dark:border-[#334155] text-center">
          <p className="text-xs font-semibold text-[#64748B] dark:text-[#94A3B8]">
            {items.length === 0
              ? "Henüz geçmiş menü kaydı bulunmuyor."
              : "Eşleşen menü bulunamadı."}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {visibleItems.map((item) => {
            const kahvaltiLines = parseMenuLines(item.kahvalti);
            const aksamLines = parseMenuLines(item.aksam);
            const hasBoth = kahvaltiLines.length > 0 && aksamLines.length > 0;
            const isEditing = editingId === item.id;
            const isBusy = busyId === item.id;

            return (
              <div
                key={item.id}
                className="p-4 rounded-2xl bg-[#F8FAFC] dark:bg-[#0F172A] border border-[#E2E8F0] dark:border-[#334155] space-y-3"
              >
                {/* Kart Üst Satırı */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-2.5 border-b border-[#E2E8F0] dark:border-[#334155]">
                  <div className="min-w-0 space-y-1">
                    <div className="text-xs sm:text-sm font-bold text-[#0F172A] dark:text-[#F1F5F9] capitalize break-words">
                      {formatPastMenuDate(item.tarih)}
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {kahvaltiLines.length > 0 && (
                        <span className="text-[10.5px] font-bold px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/50">
                          Kahvaltı
                        </span>
                      )}
                      {aksamLines.length > 0 && (
                        <span className="text-[10.5px] font-bold px-2 py-0.5 rounded-full bg-sky-50 dark:bg-sky-950/40 text-[#0284C7] dark:text-[#38BDF8] border border-sky-200 dark:border-sky-800/50">
                          Akşam Yemeği
                        </span>
                      )}
                    </div>
                  </div>

                  {!isEditing && (
                    <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleStartEdit(item)}
                        className="px-3.5 py-2 min-h-[44px] rounded-xl text-xs font-bold bg-white dark:bg-[#1E293B] hover:bg-[#0284C7] hover:text-white dark:hover:bg-[#0284C7] text-[#0284C7] dark:text-[#38BDF8] border border-[#CBD5E1] dark:border-[#334155] hover:border-[#0284C7] transition-colors cursor-pointer disabled:opacity-60"
                      >
                        Düzenle
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleDelete(item)}
                        className="px-3.5 py-2 min-h-[44px] rounded-xl text-xs font-bold bg-rose-50 dark:bg-rose-950/30 hover:bg-rose-600 hover:text-white dark:hover:bg-rose-600 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-800/60 transition-colors cursor-pointer disabled:opacity-60"
                      >
                        {isBusy ? "Siliniyor..." : "Sil"}
                      </button>
                    </div>
                  )}
                </div>

                {/* Düzenleme Formu veya Öğün İçerikleri */}
                {isEditing ? (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <label className="block text-[11px] font-bold text-[#64748B] dark:text-[#94A3B8] uppercase tracking-wide">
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
                        <label className="block text-[11px] font-bold text-[#64748B] dark:text-[#94A3B8] uppercase tracking-wide">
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
                  <div className={hasBoth ? "grid grid-cols-1 md:grid-cols-2 gap-3" : "space-y-2.5"}>
                    {kahvaltiLines.length > 0 && (
                      <div className="p-3 rounded-xl bg-white dark:bg-[#1E293B] border border-[#E2E8F0] dark:border-[#334155] space-y-1.5 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-bold text-[#64748B] dark:text-[#94A3B8] uppercase tracking-wide">
                            Sabah Kahvaltısı
                          </span>
                          <span className="text-[10.5px] font-mono text-[#64748B] dark:text-[#94A3B8]">
                            {item.kahvaltiSaat}
                          </span>
                        </div>
                        <ul className="space-y-1">
                          {kahvaltiLines.map((line, idx) => (
                            <li
                              key={idx}
                              className="text-xs sm:text-[13px] text-[#0F172A] dark:text-[#F1F5F9] flex items-start gap-2 break-words"
                            >
                              <span className="w-1.5 h-1.5 rounded-full bg-amber-500 mt-1.5 shrink-0" />
                              <span className="min-w-0 break-words">{line}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {aksamLines.length > 0 && (
                      <div className="p-3 rounded-xl bg-white dark:bg-[#1E293B] border border-[#E2E8F0] dark:border-[#334155] space-y-1.5 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-bold text-[#64748B] dark:text-[#94A3B8] uppercase tracking-wide">
                            Akşam Yemeği
                          </span>
                          <span className="text-[10.5px] font-mono text-[#64748B] dark:text-[#94A3B8]">
                            {item.aksamSaat}
                          </span>
                        </div>
                        <ul className="space-y-1">
                          {aksamLines.map((line, idx) => (
                            <li
                              key={idx}
                              className="text-xs sm:text-[13px] text-[#0F172A] dark:text-[#F1F5F9] flex items-start gap-2 break-words"
                            >
                              <span className="w-1.5 h-1.5 rounded-full bg-[#0284C7] mt-1.5 shrink-0" />
                              <span className="min-w-0 break-words">{line}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}

          {filteredItems.length > 5 && (
            <button
              type="button"
              onClick={() => setShowAll((prev) => !prev)}
              className="w-full py-2.5 min-h-[44px] rounded-xl text-xs font-bold bg-[#F8FAFC] dark:bg-[#0F172A] hover:bg-[#F1F5F9] dark:hover:bg-slate-800 text-[#0284C7] dark:text-[#38BDF8] border border-[#E2E8F0] dark:border-[#334155] transition-colors cursor-pointer"
            >
              {showAll
                ? "Daha Az Göster"
                : `Tümünü Göster (${filteredItems.length - 5})`}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
