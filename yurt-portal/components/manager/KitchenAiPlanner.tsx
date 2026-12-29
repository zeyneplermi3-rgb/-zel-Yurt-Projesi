"use client";

import { useState, useMemo, useRef, useEffect } from "react";
import { getTodayDateKey } from "../../lib/menuUtils";
import { getTabAuthHeaders } from "../../lib/portalClient";
import {
  AiMenuPlanResult,
  KitchenStockItem,
  MealAttendanceRecord,
  StockCategory,
  StockUnit,
} from "../../types";

interface StockMutationResult {
  ok: boolean;
  error?: string;
  mode?: "created" | "updated";
}

interface KitchenAiPlannerProps {
  stockItems: KitchenStockItem[];
  onAddStockItem: (
    item: Omit<KitchenStockItem, "id" | "yurtId" | "sonGuncelleme">
  ) => Promise<StockMutationResult | void> | StockMutationResult | void;
  onUpdateStockItem?: (
    item: KitchenStockItem
  ) => Promise<StockMutationResult | void> | StockMutationResult | void;
  onSeedDefaultStock?: () => Promise<{ ok: boolean; addedCount: number; error?: string }> | void;
  onUpdateStockQuantity: (id: string, nextQuantity: number) => Promise<void> | void;
  onDeleteStockItem: (id: string) => Promise<void> | void;
  onDeductStockBulk: (usages: Array<{ stokId: string; amount: number }>) => Promise<void> | void;
  onApplyMenuToForm: (mealType: "aksam" | "kahvalti", dishesText: string) => void;
  mealAttendance: MealAttendanceRecord[];
  todayVarCount: number;
  totalStudents: number;
  showToast: (msg: string) => void;
}

function parseDecimalInput(raw: string): number {
  const normalized = String(raw || "").trim().replace(",", ".");
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return Math.round(parsed * 100) / 100;
}

const CATEGORIES: StockCategory[] = [
  "Bakliyat & Tahıl",
  "Et & Tavuk",
  "Sebze & Meyve",
  "Süt & Kahvaltılık",
  "Yağ & Sos",
  "Diğer",
];

const UNITS: StockUnit[] = ["kg", "lt", "adet", "paket"];

export default function KitchenAiPlanner({
  stockItems,
  onAddStockItem,
  onUpdateStockItem,
  onSeedDefaultStock,
  onUpdateStockQuantity,
  onDeleteStockItem,
  onDeductStockBulk,
  onApplyMenuToForm,
  mealAttendance,
  todayVarCount,
  totalStudents,
  showToast,
}: KitchenAiPlannerProps) {
  const [isPlannerOpen, setIsPlannerOpen] = useState(true);
  const [isStockSectionOpen, setIsStockSectionOpen] = useState(false);
  const [showAddForm, setShowAddForm] = useState(false);

  const [newName, setNewName] = useState("");
  const [newCategory, setNewCategory] = useState<StockCategory>("Bakliyat & Tahıl");
  const [newQty, setNewQty] = useState("10");
  const [newUnit, setNewUnit] = useState<StockUnit>("kg");
  const [newThreshold, setNewThreshold] = useState("3");
  const [newPrice, setNewPrice] = useState("65");
  const [isSavingStock, setIsSavingStock] = useState(false);
  const [isSeedingStock, setIsSeedingStock] = useState(false);
  const [stockSearch, setStockSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<"Tümü" | StockCategory>("Tümü");
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editCategory, setEditCategory] = useState<StockCategory>("Bakliyat & Tahıl");
  const [editQty, setEditQty] = useState("0");
  const [editUnit, setEditUnit] = useState<StockUnit>("kg");
  const [editThreshold, setEditThreshold] = useState("0");
  const [editPrice, setEditPrice] = useState("0");
  const [isUpdatingItem, setIsUpdatingItem] = useState(false);
  const newNameInputRef = useRef<HTMLInputElement | null>(null);

  const [mealType, setMealType] = useState<"aksam" | "kahvalti">("aksam");

  const selectedMealTodayVarCount = useMemo(() => {
    const todayKey = getTodayDateKey();
    return mealAttendance.filter(
      (a) =>
        a.date === todayKey &&
        a.status === "var" &&
        (a.mealType || "aksam") === mealType
    ).length;
  }, [mealAttendance, mealType]);

  // Ortalama günlük öğrenci katılım hesabı (seçili öğüne göre gerçek kayıtlarla desteklenir)
  const avgAttendanceCount = useMemo(() => {
    const baselineExpected = Math.max(13, Math.round((totalStudents || 20) * 0.65));
    const varRecords = mealAttendance.filter(
      (a) => a.status === "var" && (a.mealType || "aksam") === mealType
    );
    let meaningfulAvg = 0;
    if (varRecords.length > 0) {
      const byDate = new Map<string, number>();
      for (const r of varRecords) {
        byDate.set(r.date, (byDate.get(r.date) || 0) + 1);
      }
      const counts = Array.from(byDate.values()).sort((a, b) => b - a);
      const topCounts = counts.slice(0, Math.min(5, counts.length));
      meaningfulAvg = Math.round(
        topCounts.reduce((sum, c) => sum + c, 0) / Math.max(1, topCounts.length)
      );
    }
    return Math.max(baselineExpected, meaningfulAvg, selectedMealTodayVarCount);
  }, [mealAttendance, mealType, selectedMealTodayVarCount, totalStudents]);

  const [attendeeCount, setAttendeeCount] = useState<number>(() =>
    Math.max(selectedMealTodayVarCount, avgAttendanceCount, todayVarCount)
  );
  const hasManualAttendeeEditRef = useRef(false);

  useEffect(() => {
    if (!hasManualAttendeeEditRef.current) {
      setAttendeeCount(Math.max(selectedMealTodayVarCount, avgAttendanceCount));
    }
  }, [selectedMealTodayVarCount, avgAttendanceCount]);
  const [customNote, setCustomNote] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);
  const [aiPlan, setAiPlan] = useState<AiMenuPlanResult | null>(null);
  const [hasDeductedCurrentPlan, setHasDeductedCurrentPlan] = useState(false);
  const [expandedRecipeIdx, setExpandedRecipeIdx] = useState<number | null>(0);

  const lowStockItems = useMemo(
    () => stockItems.filter((item) => item.miktar <= item.kritikEsik),
    [stockItems]
  );

  const totalInventoryValue = useMemo(
    () => stockItems.reduce((sum, item) => sum + item.miktar * item.birimFiyat, 0),
    [stockItems]
  );

  const filteredStockItems = useMemo(() => {
    const q = stockSearch.trim().toLocaleLowerCase("tr-TR");
    return stockItems.filter((item) => {
      if (selectedCategory !== "Tümü" && item.kategori !== selectedCategory) return false;
      if (!q) return true;
      return (
        item.malzemeAdi.toLocaleLowerCase("tr-TR").includes(q) ||
        item.kategori.toLocaleLowerCase("tr-TR").includes(q)
      );
    });
  }, [stockItems, stockSearch, selectedCategory]);

  const handleCreateStock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingStock) return;
    if (!newName.trim()) {
      showToast("Lütfen malzeme adını giriniz.");
      return;
    }
    setIsSavingStock(true);
    try {
      const result = await onAddStockItem({
        malzemeAdi: newName.trim(),
        kategori: newCategory,
        miktar: parseDecimalInput(newQty),
        birim: newUnit,
        kritikEsik: parseDecimalInput(newThreshold),
        birimFiyat: parseDecimalInput(newPrice),
      });
      if (result && !result.ok) {
        showToast(result.error || "Malzeme stoğa eklenemedi.");
        return;
      }
      setNewName("");
      setNewQty("10");
      setNewThreshold("3");
      setNewPrice("65");
      newNameInputRef.current?.focus();
      showToast(
        result?.mode === "updated"
          ? "Aynı isimdeki malzeme stoğu güncellendi."
          : "Malzeme mutfak stoğuna eklendi. Yeni ürün eklemeye devam edebilirsiniz."
      );
    } finally {
      setIsSavingStock(false);
    }
  };

  const handleStartEdit = (item: KitchenStockItem) => {
    setEditingItemId(item.id);
    setEditName(item.malzemeAdi);
    setEditCategory(item.kategori);
    setEditQty(String(item.miktar));
    setEditUnit(item.birim);
    setEditThreshold(String(item.kritikEsik));
    setEditPrice(String(item.birimFiyat));
  };

  const handleSaveEdit = async (e: React.FormEvent, item: KitchenStockItem) => {
    e.preventDefault();
    if (!onUpdateStockItem || isUpdatingItem) return;
    if (!editName.trim()) {
      showToast("Malzeme adı boş bırakılamaz.");
      return;
    }
    setIsUpdatingItem(true);
    try {
      const res = await onUpdateStockItem({
        ...item,
        malzemeAdi: editName.trim(),
        kategori: editCategory,
        miktar: parseDecimalInput(editQty),
        birim: editUnit,
        kritikEsik: parseDecimalInput(editThreshold),
        birimFiyat: parseDecimalInput(editPrice),
      });
      if (res && !res.ok) {
        showToast(res.error || "Malzeme güncellenemedi.");
        return;
      }
      setEditingItemId(null);
      showToast("Malzeme bilgileri güncellendi.");
    } finally {
      setIsUpdatingItem(false);
    }
  };

  const handleSeedDefaults = async () => {
    if (!onSeedDefaultStock || isSeedingStock) return;
    setIsSeedingStock(true);
    try {
      const res = await onSeedDefaultStock();
      if (res && !res.ok) {
        showToast(res.error || "Temel stoklar yüklenemedi.");
        return;
      }
      if (res && res.addedCount === 0) {
        showToast("Tüm temel mutfak malzemeleri zaten stok listenizde mevcut.");
      } else {
        showToast(`${res?.addedCount || 0} temel mutfak malzemesi stoğa eklendi.`);
      }
    } finally {
      setIsSeedingStock(false);
    }
  };

  const handleGeneratePlan = async (mode: "normal" | "low_stock_rescue") => {
    const hasActiveStock = stockItems.some((s) => Number(s.miktar) > 0);
    if (!hasActiveStock) {
      showToast("Önce Mutfak Stok Envanteri bölümünden gerçek stok ve birim fiyatlarınızı ekleyin.");
      setIsStockSectionOpen(true);
      setShowAddForm(true);
      return;
    }

    setIsGenerating(true);
    setHasDeductedCurrentPlan(false);
    try {
      const res = await fetch("/api/ai/menu-planner", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getTabAuthHeaders() },
        credentials: "include",
        body: JSON.stringify({
          stockItems,
          attendeeCount: Math.max(1, Number(attendeeCount) || 1),
          mealType,
          mode,
          customNote: customNote.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok || !data?.plan) {
        showToast(data?.error || "Yapay zeka menü önerisi oluşturulamadı.");
        return;
      }
      setAiPlan(data.plan as AiMenuPlanResult);
      setExpandedRecipeIdx(0);
      showToast(
        mode === "low_stock_rescue"
          ? "Kritik stoklara göre ekonomik kurtarıcı menü hazırlandı."
          : "Stoktaki malzemelere göre menü ve maliyet planı oluşturuldu."
      );
    } catch {
      showToast("Yapay zeka servisine ulaşılamadı. Lütfen tekrar deneyin.");
    } finally {
      setIsGenerating(false);
    }
  };

  const handleDeductFromStock = async () => {
    if (!aiPlan || hasDeductedCurrentPlan) return;
    const deductions = aiPlan.kullanilacakStoklar
      .filter((u) => Boolean(u.stokId) && u.gerekenMiktar > 0)
      .map((u) => ({
        stokId: u.stokId as string,
        amount: u.gerekenMiktar,
      }));

    if (deductions.length === 0) {
      showToast("Bu menüde stok listesiyle eşleşen düşülecek ürün bulunamadı.");
      return;
    }

    await onDeductStockBulk(deductions);
    setHasDeductedCurrentPlan(true);
    showToast("Kullanılan malzemeler stoktan düşüldü. Kritik seviye kontrolleri güncellendi.");
  };

  return (
    <div className="w-full space-y-4">
      {/* 1. YAPAY ZEKA MENÜ, TARİF VE KATILIM BAZLI GİDER PLANLAYICI */}
      <div className="bg-white dark:bg-[#1E293B] border border-[#E2E8F0] dark:border-[#334155] rounded-2xl sm:rounded-3xl overflow-hidden shadow-xs">
        <button
          type="button"
          onClick={() => setIsPlannerOpen((p) => !p)}
          aria-expanded={isPlannerOpen}
          className="w-full p-4 sm:p-6 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-[#F8FAFC]/60 dark:hover:bg-[#0F172A]/40 transition-colors"
        >
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-black text-[#0F172A] dark:text-[#F1F5F9]">
              Yapay Zeka Menü, Tarif ve Maliyet Planlayıcı
            </h3>
          </div>
          <div className="flex items-center shrink-0">
            <div
              className={`w-8 h-8 rounded-xl flex items-center justify-center bg-[#F8FAFC] dark:bg-[#0F172A] border border-[#E2E8F0] dark:border-[#334155] transition-transform duration-200 ${
                isPlannerOpen ? "rotate-180" : ""
              }`}
            >
              <svg className="w-4 h-4 text-[#0F172A] dark:text-[#F1F5F9]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M19 9l-7 7-7-7" />
              </svg>
            </div>
          </div>
        </button>

        {isPlannerOpen && (
          <div className="p-4 sm:p-6 pt-4 border-t border-[#E2E8F0] dark:border-[#334155] space-y-4">

        {/* Katılım & Öğün Ayarları */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {/* Katılım Sayısı & Hızlı Seçimler */}
          <div className="md:col-span-2 p-3.5 bg-[#F8FAFC] dark:bg-[#0F172A] rounded-2xl border border-[#E2E8F0] dark:border-[#334155] space-y-2.5">
            <label className="text-xs font-bold text-[#0F172A] dark:text-[#F1F5F9] block">
              Katılacak Tahmini Öğrenci Sayısı
            </label>

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="number"
                min={1}
                max={500}
                value={attendeeCount}
                onChange={(e) => {
                  hasManualAttendeeEditRef.current = true;
                  setAttendeeCount(Math.max(1, Number(e.target.value) || 1));
                }}
                className="w-24 min-h-[44px] bg-white dark:bg-[#1E293B] border border-[#E2E8F0] dark:border-[#334155] rounded-xl px-3 text-sm font-black text-[#0F172A] dark:text-[#F1F5F9] text-center focus:outline-none focus:border-[#0284C7]"
              />
              <button
                type="button"
                onClick={() => {
                  if (selectedMealTodayVarCount <= 0) {
                    showToast("Seçili öğün için bugün henüz katılım işaretleyen öğrenci bulunmuyor.");
                    return;
                  }
                  hasManualAttendeeEditRef.current = true;
                  setAttendeeCount(selectedMealTodayVarCount);
                }}
                className="min-h-[44px] px-3.5 py-1.5 rounded-xl text-[11px] font-bold bg-white dark:bg-[#1E293B] border border-[#E2E8F0] dark:border-[#334155] text-[#0F172A] dark:text-[#F1F5F9] hover:border-[#0284C7] cursor-pointer transition-colors"
              >
                Bugünkü Katılım ({selectedMealTodayVarCount})
              </button>
              <button
                type="button"
                onClick={() => {
                  hasManualAttendeeEditRef.current = false;
                  setAttendeeCount(avgAttendanceCount);
                }}
                className="min-h-[44px] px-3.5 py-1.5 rounded-xl text-[11px] font-bold bg-white dark:bg-[#1E293B] border border-[#E2E8F0] dark:border-[#334155] text-[#0F172A] dark:text-[#F1F5F9] hover:border-[#0284C7] cursor-pointer transition-colors"
              >
                Ortalama Katılım ({avgAttendanceCount})
              </button>
            </div>
          </div>

          {/* Öğün Seçimi */}
          <div className="p-3.5 bg-[#F8FAFC] dark:bg-[#0F172A] rounded-2xl border border-[#E2E8F0] dark:border-[#334155] space-y-2.5">
            <label className="text-xs font-bold text-[#0F172A] dark:text-[#F1F5F9] block">
              Planlanacak Öğün
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setMealType("aksam")}
                className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                  mealType === "aksam"
                    ? "bg-[#0284C7] text-white border border-[#0369A1]"
                    : "bg-white dark:bg-[#1E293B] text-[#64748B] dark:text-[#94A3B8] border border-[#E2E8F0] dark:border-[#334155]"
                }`}
              >
                Akşam Yemeği
              </button>
              <button
                type="button"
                onClick={() => setMealType("kahvalti")}
                className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                  mealType === "kahvalti"
                    ? "bg-[#0284C7] text-white border border-[#0369A1]"
                    : "bg-white dark:bg-[#1E293B] text-[#64748B] dark:text-[#94A3B8] border border-[#E2E8F0] dark:border-[#334155]"
                }`}
              >
                Kahvaltı
              </button>
            </div>
          </div>
        </div>

        {/* Yönetici Notu ve AI Tetikleme Butonları */}
        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={customNote}
            onChange={(e) => setCustomNote(e.target.value)}
            placeholder="İsteğe bağlı not..."
            className="flex-1 min-h-[44px] bg-[#F8FAFC] dark:bg-[#0F172A] border border-[#E2E8F0] dark:border-[#334155] rounded-xl px-3.5 text-xs sm:text-sm text-[#0F172A] dark:text-[#F1F5F9] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#0284C7]"
          />
          <button
            type="button"
            disabled={isGenerating}
            onClick={() => handleGeneratePlan("normal")}
            className="min-h-[44px] px-5 py-2.5 bg-[#0284C7] hover:bg-[#0369A1] disabled:opacity-60 text-white text-xs font-bold rounded-xl cursor-pointer transition-colors shrink-0 shadow-xs"
          >
            {isGenerating ? "AI Hesaplıyor..." : "Stokla Menü & Tarif Öner"}
          </button>
        </div>

        {/* AI ÖNERİ SONUCU */}
        {aiPlan && (
          <div className="p-4 sm:p-5 bg-[#F8FAFC] dark:bg-[#0F172A] border border-[#E2E8F0] dark:border-[#334155] rounded-2xl space-y-4">
            {/* Başlık ve Aksiyonlar */}
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-3 border-b border-[#E2E8F0] dark:border-[#334155]">
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[10.5px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/40">
                    {aiPlan.engine === "gemini" ? "Google Gemini AI" : "Akıllı Mutfak Motoru"}
                  </span>
                  <span className="text-[10.5px] font-bold px-2.5 py-0.5 rounded-full bg-white dark:bg-[#1E293B] text-[#64748B] dark:text-[#94A3B8] border border-[#E2E8F0] dark:border-[#334155]">
                    {aiPlan.tahminiKatilim} Öğrenciye Göre
                  </span>
                </div>
                <h4 className="text-sm sm:text-base font-black text-[#0F172A] dark:text-[#F1F5F9]">
                  {aiPlan.menuBaslik}
                </h4>
                <p className="text-xs text-[#64748B] dark:text-[#94A3B8] leading-relaxed">
                  {aiPlan.secimNedeni}
                </p>
              </div>

              <div className="flex flex-wrap gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    onApplyMenuToForm(aiPlan.ogun, aiPlan.yemekler.join("\n"));
                    showToast("AI önerisi yukarıdaki menü formuna aktarıldı.");
                  }}
                  className="min-h-[44px] px-3.5 py-2 bg-[#0284C7] hover:bg-[#0369A1] text-white text-xs font-bold rounded-xl cursor-pointer transition-colors"
                >
                  Menüye Aktar
                </button>
                <button
                  type="button"
                  disabled={hasDeductedCurrentPlan}
                  onClick={handleDeductFromStock}
                  className="min-h-[44px] px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold rounded-xl cursor-pointer transition-colors"
                >
                  {hasDeductedCurrentPlan ? "Stoktan Düşüldü" : "Pişirildi (Stoktan Düş)"}
                </button>
                <button
                  type="button"
                  onClick={() => setAiPlan(null)}
                  className="min-h-[44px] px-3.5 py-2 bg-white dark:bg-[#1E293B] hover:bg-rose-50 dark:hover:bg-rose-950/30 text-rose-600 dark:text-rose-400 border border-[#E2E8F0] dark:border-[#334155] text-xs font-bold rounded-xl cursor-pointer transition-colors"
                >
                  Kapat
                </button>
              </div>
            </div>

            {/* Önerilen Yemekler Şeridi */}
            <div className="flex flex-wrap gap-2">
              {aiPlan.yemekler.map((dish, i) => (
                <span
                  key={i}
                  className="px-3 py-1.5 rounded-xl bg-white dark:bg-[#1E293B] border border-[#E2E8F0] dark:border-[#334155] text-xs font-bold text-[#0F172A] dark:text-[#F1F5F9]"
                >
                  {dish}
                </span>
              ))}
            </div>

            {/* 4 Kutulu Katılım Bazlı Gider Özeti */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
              <div className="p-3 rounded-xl bg-white dark:bg-[#1E293B] border border-[#E2E8F0] dark:border-[#334155]">
                <span className="text-[11px] font-semibold text-[#64748B] dark:text-[#94A3B8] block">
                  Toplam Öğün Gideri
                </span>
                <span className="text-base sm:text-lg font-black text-[#0F172A] dark:text-[#F1F5F9]">
                  {aiPlan.maliyetOzeti.toplamOgunGideri.toLocaleString("tr-TR", {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}{" "}
                  TL
                </span>
              </div>
              <div className="p-3 rounded-xl bg-white dark:bg-[#1E293B] border border-[#E2E8F0] dark:border-[#334155]">
                <span className="text-[11px] font-semibold text-[#64748B] dark:text-[#94A3B8] block">
                  Öğrenci Başı Maliyet
                </span>
                <span className="text-base sm:text-lg font-black text-[#0284C7] dark:text-[#38BDF8]">
                  {aiPlan.maliyetOzeti.kisiBasiMaliyet.toLocaleString("tr-TR", {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}{" "}
                  TL
                </span>
              </div>
              <div className="p-3 rounded-xl bg-white dark:bg-[#1E293B] border border-[#E2E8F0] dark:border-[#334155]">
                <span className="text-[11px] font-semibold text-[#64748B] dark:text-[#94A3B8] block">
                  Stoktan Karşılanan
                </span>
                <span className="text-base sm:text-lg font-black text-emerald-600 dark:text-emerald-400">
                  {aiPlan.maliyetOzeti.stoktanKarsilananTutar.toLocaleString("tr-TR", {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}{" "}
                  TL
                </span>
              </div>
              <div className="p-3 rounded-xl bg-white dark:bg-[#1E293B] border border-[#E2E8F0] dark:border-[#334155]">
                <span className="text-[11px] font-semibold text-[#64748B] dark:text-[#94A3B8] block">
                  Ek Market Alımı
                </span>
                <span
                  className={`text-base sm:text-lg font-black ${
                    aiPlan.maliyetOzeti.ekAlimGerekenTutar > 0
                      ? "text-rose-600 dark:text-rose-400"
                      : "text-emerald-600 dark:text-emerald-400"
                  }`}
                >
                  {aiPlan.maliyetOzeti.ekAlimGerekenTutar.toLocaleString("tr-TR", {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}{" "}
                  TL
                </span>
              </div>
            </div>

            {/* Malzeme İhtiyacı ve Stok Yeterlilik Analizi */}
            <div className="space-y-2">
              <h5 className="text-xs font-bold text-[#0F172A] dark:text-[#F1F5F9]">
                Katılımcı Sayısına Göre Malzeme ve Gider Dağılımı ({aiPlan.tahminiKatilim} Porsiyon)
              </h5>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {aiPlan.kullanilacakStoklar.map((u, idx) => (
                  <div
                    key={idx}
                    className="p-3 rounded-xl bg-white dark:bg-[#1E293B] border border-[#E2E8F0] dark:border-[#334155] flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-[#0F172A] dark:text-[#F1F5F9] truncate">
                        {u.malzemeAdi}
                      </div>
                      <div className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                        Gereken: <strong>{u.gerekenMiktar} {u.birim}</strong> • Stok:{" "}
                        <strong>{u.mevcutStok} {u.birim}</strong>
                      </div>
                    </div>
                    <div className="text-right shrink-0 space-y-0.5">
                      <div className="font-black text-[#0F172A] dark:text-[#F1F5F9]">
                        {u.toplamTutar.toFixed(2)} TL
                      </div>
                      {!u.yeterliMi ? (
                        <span className="inline-block text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/40">
                          Eksik: +{u.eksikMiktar} {u.birim}
                        </span>
                      ) : u.kritikAlarmaDusecekMi ? (
                        <span className="inline-block text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/40">
                          Alarm Sınırına İnecek
                        </span>
                      ) : (
                        <span className="inline-block text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/40">
                          Stok Yeterli
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Uyarılar */}
            {aiPlan.stokUyarilari.length > 0 && (
              <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800/50 space-y-1">
                <span className="text-[11px] font-bold text-amber-900 dark:text-amber-200 block">
                  AI Stok & Tedarik Uyarıları
                </span>
                <ul className="space-y-1 text-[11px] text-amber-800 dark:text-amber-300">
                  {aiPlan.stokUyarilari.map((w, i) => (
                    <li key={i}>• {w}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* Aşçı Tarifleri */}
            {aiPlan.tarifler.length > 0 && (
              <div className="space-y-2">
                <h5 className="text-xs font-bold text-[#0F172A] dark:text-[#F1F5F9]">
                  Detaylı Yemek Tarifleri ve Hazırlık Adımları
                </h5>
                <div className="space-y-2">
                  {aiPlan.tarifler.map((recipe, idx) => {
                    const isOpen = expandedRecipeIdx === idx;
                    return (
                      <div
                        key={idx}
                        className="rounded-xl bg-white dark:bg-[#1E293B] border border-[#E2E8F0] dark:border-[#334155] overflow-hidden"
                      >
                        <button
                          type="button"
                          onClick={() => setExpandedRecipeIdx(isOpen ? null : idx)}
                          className="w-full min-h-[44px] px-3.5 py-2.5 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-[#F8FAFC] dark:hover:bg-[#0F172A]/40 transition-colors"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-xs font-bold text-[#0F172A] dark:text-[#F1F5F9] truncate">
                              {recipe.yemekAdi}
                            </span>
                            <span className="text-[10.5px] font-semibold text-[#64748B] dark:text-[#94A3B8] shrink-0">
                              ({recipe.hazirlikSuresi})
                            </span>
                          </div>
                          <span className="text-xs font-bold text-[#0284C7] shrink-0">
                            {isOpen ? "Gizle" : "Tarifi Aç"}
                          </span>
                        </button>
                        {isOpen && (
                          <div className="px-3.5 pb-3.5 pt-2 border-t border-[#E2E8F0] dark:border-[#334155] space-y-2 text-xs">
                            <p className="text-[#64748B] dark:text-[#94A3B8]">
                              <strong className="text-[#0F172A] dark:text-[#F1F5F9]">Malzemeler:</strong>{" "}
                              {recipe.malzemelerMetni}
                            </p>
                            <ol className="space-y-1 text-[#0F172A] dark:text-[#E2E8F0] list-decimal list-inside">
                              {recipe.adimlar.map((step, sIdx) => (
                                <li key={sIdx} className="leading-relaxed">
                                  {step}
                                </li>
                              ))}
                            </ol>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
          </div>
        )}
      </div>

      {/* 2. KRİTİK STOK UYARISI BANNERI */}
      {lowStockItems.length > 0 && (
        <div className="bg-amber-50/90 dark:bg-amber-950/25 border border-amber-200 dark:border-amber-800/50 p-4 rounded-2xl shadow-xs">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-100 dark:bg-amber-900/50 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0 mt-0.5">
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
                />
              </svg>
            </div>
            <div className="space-y-1 min-w-0">
              <h4 className="text-xs sm:text-sm font-black text-amber-900 dark:text-amber-200">
                Stok Uyarısı: {lowStockItems.length} Malzeme Kritik Seviyede
              </h4>
              <p className="text-[11.5px] text-amber-800 dark:text-amber-300 leading-relaxed">
                {lowStockItems
                  .map((i) => `${i.malzemeAdi} (${i.miktar} ${i.birim} / Eşik: ${i.kritikEsik} ${i.birim})`)
                  .join(" • ")}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* 3. MUTFAK STOK TAKİP KARTI */}
      <div className="bg-white dark:bg-[#1E293B] border border-[#E2E8F0] dark:border-[#334155] rounded-2xl sm:rounded-3xl overflow-hidden shadow-xs">
        <div
          onClick={() => setIsStockSectionOpen((p) => !p)}
          className={`p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer hover:bg-[#F8FAFC]/60 dark:hover:bg-[#0F172A]/40 transition-colors ${
            isStockSectionOpen ? "border-b border-[#E2E8F0] dark:border-[#334155]" : ""
          }`}
        >
          <div className="flex items-center gap-2.5 text-left min-h-[44px] min-w-0">
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-black text-[#0F172A] dark:text-[#F1F5F9]">
                Mutfak Stok Envanteri ({stockItems.length} Ürün)
              </h3>
              <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                Toplam Stok Değeri:{" "}
                <strong className="text-[#0F172A] dark:text-[#F1F5F9]">
                  {totalInventoryValue.toLocaleString("tr-TR", {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}{" "}
                  TL
                </strong>
                {lowStockItems.length > 0 && (
                  <span className="text-amber-600 dark:text-amber-400 font-bold ml-2">
                    ({lowStockItems.length} Kritik Uyarı)
                  </span>
                )}
              </p>
            </div>
          </div>

          <div
            className="flex items-center justify-between sm:justify-end gap-2 shrink-0"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => {
                setIsStockSectionOpen(true);
                setShowAddForm((p) => !p);
              }}
              className="min-h-[44px] px-4 py-2 rounded-xl text-xs font-bold bg-[#0284C7] hover:bg-[#0369A1] text-white cursor-pointer transition-colors"
            >
              {showAddForm ? "Formu Kapat" : "+ Malzeme Ekle"}
            </button>
            <button
              type="button"
              onClick={() => setIsStockSectionOpen((p) => !p)}
              aria-expanded={isStockSectionOpen}
              aria-label={isStockSectionOpen ? "Stok envanterini kapat" : "Stok envanterini aç"}
              title={isStockSectionOpen ? "Kapat" : "Aç"}
              className="w-11 h-11 rounded-xl flex items-center justify-center bg-[#F8FAFC] dark:bg-[#0F172A] hover:bg-[#F1F5F9] dark:hover:bg-slate-800 text-[#0F172A] dark:text-[#F1F5F9] border border-[#E2E8F0] dark:border-[#334155] transition-colors cursor-pointer shrink-0"
            >
              <svg
                className={`w-4 h-4 transition-transform duration-200 ${
                  isStockSectionOpen ? "rotate-180" : ""
                }`}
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

        {isStockSectionOpen && (
          <div className="p-4 sm:p-5 space-y-4">
            {/* Yeni Malzeme Ekleme Formu */}
            {showAddForm && (
              <form
                onSubmit={handleCreateStock}
                className="p-4 rounded-2xl bg-[#F8FAFC] dark:bg-[#0F172A] border border-[#E2E8F0] dark:border-[#334155] space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#0F172A] dark:text-[#F1F5F9]">
                    Yeni Malzeme Ekle
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowAddForm(false)}
                    className="text-[11px] font-bold text-[#64748B] hover:text-[#0F172A] dark:text-[#94A3B8] dark:hover:text-[#F1F5F9] px-2 py-1 cursor-pointer"
                  >
                    Kapat
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                  <div>
                    <label className="font-bold text-[#64748B] dark:text-[#94A3B8] block mb-1">
                      Malzeme Adı
                    </label>
                    <input
                      ref={newNameInputRef}
                      type="text"
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      placeholder="Örn: Pirinç, Tavuk Göğsü, Sıvı Yağ"
                      className="w-full min-h-[44px] bg-white dark:bg-[#1E293B] border border-[#E2E8F0] dark:border-[#334155] rounded-xl px-3 text-[#0F172A] dark:text-[#F1F5F9]"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-[#64748B] dark:text-[#94A3B8] block mb-1">
                      Kategori
                    </label>
                    <select
                      value={newCategory}
                      onChange={(e) => setNewCategory(e.target.value as StockCategory)}
                      className="w-full min-h-[44px] bg-white dark:bg-[#1E293B] border border-[#E2E8F0] dark:border-[#334155] rounded-xl px-3 text-[#0F172A] dark:text-[#F1F5F9]"
                    >
                      {CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="font-bold text-[#64748B] dark:text-[#94A3B8] block mb-1">
                        Miktar
                      </label>
                      <input
                        type="number"
                        step="any"
                        min={0}
                        value={newQty}
                        onChange={(e) => setNewQty(e.target.value)}
                        className="w-full min-h-[44px] bg-white dark:bg-[#1E293B] border border-[#E2E8F0] dark:border-[#334155] rounded-xl px-3 text-[#0F172A] dark:text-[#F1F5F9]"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-[#64748B] dark:text-[#94A3B8] block mb-1">
                        Birim
                      </label>
                      <select
                        value={newUnit}
                        onChange={(e) => setNewUnit(e.target.value as StockUnit)}
                        className="w-full min-h-[44px] bg-white dark:bg-[#1E293B] border border-[#E2E8F0] dark:border-[#334155] rounded-xl px-3 text-[#0F172A] dark:text-[#F1F5F9]"
                      >
                        {UNITS.map((u) => (
                          <option key={u} value={u}>
                            {u}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="font-bold text-[#64748B] dark:text-[#94A3B8] block mb-1">
                      Birim Fiyat (TL / {newUnit})
                    </label>
                    <input
                      type="number"
                      step="any"
                      min={0}
                      value={newPrice}
                      onChange={(e) => setNewPrice(e.target.value)}
                      className="w-full min-h-[44px] bg-white dark:bg-[#1E293B] border border-[#E2E8F0] dark:border-[#334155] rounded-xl px-3 text-[#0F172A] dark:text-[#F1F5F9]"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-[#64748B] dark:text-[#94A3B8] block mb-1">
                      Kritik Alarm Eşiği ({newUnit})
                    </label>
                    <input
                      type="number"
                      step="any"
                      min={0}
                      value={newThreshold}
                      onChange={(e) => setNewThreshold(e.target.value)}
                      className="w-full min-h-[44px] bg-white dark:bg-[#1E293B] border border-[#E2E8F0] dark:border-[#334155] rounded-xl px-3 text-[#0F172A] dark:text-[#F1F5F9]"
                    />
                  </div>
                  <div className="flex items-end">
                    <button
                      type="submit"
                      disabled={isSavingStock}
                      className="w-full min-h-[44px] bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-bold rounded-xl cursor-pointer transition-colors"
                    >
                      {isSavingStock ? "Kaydediliyor..." : "Stoğa Kaydet"}
                    </button>
                  </div>
                </div>
              </form>
            )}

            {/* Arama ve Kategori Filtresi */}
            {stockItems.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  type="text"
                  value={stockSearch}
                  onChange={(e) => setStockSearch(e.target.value)}
                  placeholder="Stok içinde malzeme ara..."
                  className="sm:col-span-2 w-full min-h-[44px] bg-[#F8FAFC] dark:bg-[#0F172A] border border-[#E2E8F0] dark:border-[#334155] rounded-xl px-3.5 text-xs sm:text-sm text-[#0F172A] dark:text-[#F1F5F9] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#0284C7]"
                />
                <select
                  aria-label="Kategori filtresi"
                  value={selectedCategory}
                  onChange={(e) => setSelectedCategory(e.target.value as "Tümü" | StockCategory)}
                  className="w-full min-h-[44px] bg-[#F8FAFC] dark:bg-[#0F172A] border border-[#E2E8F0] dark:border-[#334155] rounded-xl px-3 text-xs sm:text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9] focus:outline-none focus:border-[#0284C7]"
                >
                  {(["Tümü", ...CATEGORIES] as const).map((cat) => (
                    <option key={cat} value={cat}>
                      {cat === "Tümü" ? "Tüm Kategoriler" : cat}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Stok Listesi (Mobil Kart / Masaüstü Grid) */}
            {stockItems.length === 0 ? (
              <div className="text-center py-4 space-y-3">
                <p className="text-xs text-[#64748B] dark:text-[#94A3B8] italic">
                  Veritabanında henüz mutfak stoğu kaydı bulunmuyor. Gerçek stok verilerinizi girmek için &quot;+ Malzeme Ekle&quot; butonunu kullanabilirsiniz.
                </p>
                {onSeedDefaultStock && (
                  <button
                    type="button"
                    disabled={isSeedingStock}
                    onClick={handleSeedDefaults}
                    className="min-h-[44px] px-4 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer transition-colors disabled:opacity-60"
                  >
                    {isSeedingStock ? "Yükleniyor..." : "Temel Yurt Stoklarını Yükle"}
                  </button>
                )}
              </div>
            ) : filteredStockItems.length === 0 ? (
              <p className="text-xs text-[#64748B] dark:text-[#94A3B8] italic text-center py-4">
                Arama veya kategori filtresine uygun malzeme bulunamadı.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {filteredStockItems.map((item) => {
                  const isLow = item.miktar <= item.kritikEsik;
                  const isEditing = editingItemId === item.id;
                  if (isEditing) {
                    return (
                      <form
                        key={item.id}
                        onSubmit={(e) => handleSaveEdit(e, item)}
                        className="p-3.5 rounded-2xl border border-[#0284C7] bg-[#F8FAFC] dark:bg-[#0F172A] space-y-2.5 text-xs"
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div>
                            <label className="font-bold text-[#64748B] dark:text-[#94A3B8] block mb-1">
                              Malzeme Adı
                            </label>
                            <input
                              type="text"
                              value={editName}
                              onChange={(e) => setEditName(e.target.value)}
                              className="w-full min-h-[44px] bg-white dark:bg-[#1E293B] border border-[#E2E8F0] dark:border-[#334155] rounded-xl px-3 text-[#0F172A] dark:text-[#F1F5F9]"
                            />
                          </div>
                          <div>
                            <label className="font-bold text-[#64748B] dark:text-[#94A3B8] block mb-1">
                              Kategori
                            </label>
                            <select
                              value={editCategory}
                              onChange={(e) => setEditCategory(e.target.value as StockCategory)}
                              className="w-full min-h-[44px] bg-white dark:bg-[#1E293B] border border-[#E2E8F0] dark:border-[#334155] rounded-xl px-3 text-[#0F172A] dark:text-[#F1F5F9]"
                            >
                              {CATEGORIES.map((c) => (
                                <option key={c} value={c}>
                                  {c}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className="font-bold text-[#64748B] dark:text-[#94A3B8] block mb-1">
                                Miktar
                              </label>
                              <input
                                type="number"
                                step="any"
                                min={0}
                                value={editQty}
                                onChange={(e) => setEditQty(e.target.value)}
                                className="w-full min-h-[44px] bg-white dark:bg-[#1E293B] border border-[#E2E8F0] dark:border-[#334155] rounded-xl px-3 text-[#0F172A] dark:text-[#F1F5F9]"
                              />
                            </div>
                            <div>
                              <label className="font-bold text-[#64748B] dark:text-[#94A3B8] block mb-1">
                                Birim
                              </label>
                              <select
                                value={editUnit}
                                onChange={(e) => setEditUnit(e.target.value as StockUnit)}
                                className="w-full min-h-[44px] bg-white dark:bg-[#1E293B] border border-[#E2E8F0] dark:border-[#334155] rounded-xl px-3 text-[#0F172A] dark:text-[#F1F5F9]"
                              >
                                {UNITS.map((u) => (
                                  <option key={u} value={u}>
                                    {u}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className="font-bold text-[#64748B] dark:text-[#94A3B8] block mb-1">
                                Birim Fiyat
                              </label>
                              <input
                                type="number"
                                step="any"
                                min={0}
                                value={editPrice}
                                onChange={(e) => setEditPrice(e.target.value)}
                                className="w-full min-h-[44px] bg-white dark:bg-[#1E293B] border border-[#E2E8F0] dark:border-[#334155] rounded-xl px-3 text-[#0F172A] dark:text-[#F1F5F9]"
                              />
                            </div>
                            <div>
                              <label className="font-bold text-[#64748B] dark:text-[#94A3B8] block mb-1">
                                Kritik Eşik
                              </label>
                              <input
                                type="number"
                                step="any"
                                min={0}
                                value={editThreshold}
                                onChange={(e) => setEditThreshold(e.target.value)}
                                className="w-full min-h-[44px] bg-white dark:bg-[#1E293B] border border-[#E2E8F0] dark:border-[#334155] rounded-xl px-3 text-[#0F172A] dark:text-[#F1F5F9]"
                              />
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingItemId(null)}
                            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-white dark:bg-[#1E293B] border border-[#E2E8F0] dark:border-[#334155] text-[#64748B] dark:text-[#94A3B8] font-bold cursor-pointer"
                          >
                            İptal
                          </button>
                          <button
                            type="submit"
                            disabled={isUpdatingItem}
                            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#0284C7] hover:bg-[#0369A1] disabled:opacity-60 text-white font-bold cursor-pointer"
                          >
                            {isUpdatingItem ? "Kaydediliyor..." : "Kaydet"}
                          </button>
                        </div>
                      </form>
                    );
                  }

                  return (
                    <div
                      key={item.id}
                      className={`p-3.5 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                        isLow
                          ? "bg-rose-50/70 dark:bg-rose-950/20 border-rose-300 dark:border-rose-800/60"
                          : "bg-[#F8FAFC] dark:bg-[#0F172A] border-[#E2E8F0] dark:border-[#334155]"
                      }`}
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs sm:text-sm font-bold text-[#0F172A] dark:text-[#F1F5F9]">
                            {item.malzemeAdi}
                          </span>
                          {isLow && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-600 text-white">
                              Stok Azaldı
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                          {item.kategori} • {item.birimFiyat} TL/{item.birim} • Eşik: {item.kritikEsik}{" "}
                          {item.birim}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between sm:justify-end gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateStockQuantity(item.id, Math.max(0, Math.round((item.miktar - 1) * 100) / 100))
                          }
                          aria-label={`${item.malzemeAdi} azalt`}
                          className="min-w-[44px] min-h-[44px] rounded-xl bg-white dark:bg-[#1E293B] border border-[#E2E8F0] dark:border-[#334155] font-black text-sm text-[#0F172A] dark:text-[#F1F5F9] cursor-pointer hover:border-[#0284C7]"
                        >
                          -
                        </button>
                        <span className="min-w-[64px] text-center text-xs sm:text-sm font-black text-[#0F172A] dark:text-[#F1F5F9]">
                          {item.miktar} {item.birim}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateStockQuantity(item.id, Math.round((item.miktar + 1) * 100) / 100)
                          }
                          aria-label={`${item.malzemeAdi} artır`}
                          className="min-w-[44px] min-h-[44px] rounded-xl bg-white dark:bg-[#1E293B] border border-[#E2E8F0] dark:border-[#334155] font-black text-sm text-[#0F172A] dark:text-[#F1F5F9] cursor-pointer hover:border-[#0284C7]"
                        >
                          +
                        </button>
                        {onUpdateStockItem && (
                          <button
                            type="button"
                            onClick={() => handleStartEdit(item)}
                            aria-label={`${item.malzemeAdi} düzenle`}
                            className="min-w-[44px] min-h-[44px] px-2.5 rounded-xl bg-white dark:bg-[#1E293B] border border-[#E2E8F0] dark:border-[#334155] text-[11px] font-bold text-[#0284C7] dark:text-[#38BDF8] cursor-pointer hover:border-[#0284C7]"
                          >
                            Düzenle
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onDeleteStockItem(item.id)}
                          aria-label={`${item.malzemeAdi} sil`}
                          className="min-w-[44px] min-h-[44px] px-2.5 rounded-xl bg-white dark:bg-[#1E293B] border border-[#E2E8F0] dark:border-[#334155] text-[11px] font-bold text-rose-600 dark:text-rose-400 cursor-pointer hover:bg-rose-50 dark:hover:bg-rose-950/40"
                        >
                          Sil
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
