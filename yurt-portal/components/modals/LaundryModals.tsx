"use client";

import { useState } from "react";
import { LaundryMachine, Room, Student } from "../../types";
import { cleanMachineName, DEFAULT_LAUNDRY_DURATION_MINUTES, parseSlotMinutes, resolveMachineName } from "../../lib/laundryUtils";

interface AddLaundryModalProps {
  isOpen: boolean;
  laundryMachines: LaundryMachine[];
  rooms?: Room[];
  students?: Student[];
  newLaundry: {
    ogrenciAd: string;
    odaNo: string;
    makineNo: string;
    tarih: string;
    saatAraligi: string;
    program?: "Renkli & Karışık" | "Beyazlar & Pamuklu" | "Hızlı Yıkama (30 dk)" | "Kurutma & Havalandırma";
    durum: "Yıkanıyor" | "Sırada" | "Tamamlandı";
    not: string;
  };
  setNewLaundry: React.Dispatch<
    React.SetStateAction<{
      ogrenciAd: string;
      odaNo: string;
      makineNo: string;
      tarih: string;
      saatAraligi: string;
      program?: "Renkli & Karışık" | "Beyazlar & Pamuklu" | "Hızlı Yıkama (30 dk)" | "Kurutma & Havalandırma";
      durum: "Yıkanıyor" | "Sırada" | "Tamamlandı";
      not: string;
    }>
  >;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
}

export function AddLaundryModal({
  isOpen,
  laundryMachines,
  rooms = [],
  students = [],
  newLaundry,
  setNewLaundry,
  onClose,
  onSubmit,
}: AddLaundryModalProps) {
  const [showStudentSuggestions, setShowStudentSuggestions] = useState(false);

  if (!isOpen) return null;

  const normalizeTr = (text: string) =>
    (text || "")
      .toLocaleLowerCase("tr-TR")
      .replace(/ğ/g, "g")
      .replace(/ü/g, "u")
      .replace(/ş/g, "s")
      .replace(/ı/g, "i")
      .replace(/ö/g, "o")
      .replace(/ç/g, "c")
      .replace(/\s+/g, " ")
      .trim();

  const normalizedQuery = normalizeTr(newLaundry.ogrenciAd);
  const matchingStudents =
    normalizedQuery.length > 0
      ? students
          .filter((s) => normalizeTr(s.adSoyad).includes(normalizedQuery))
          .sort((a, b) => {
            const aStarts = normalizeTr(a.adSoyad).startsWith(normalizedQuery) ? 0 : 1;
            const bStarts = normalizeTr(b.adSoyad).startsWith(normalizedQuery) ? 0 : 1;
            if (aStarts !== bStarts) return aStarts - bStarts;
            return (a.adSoyad || "").localeCompare(b.adSoyad || "", "tr");
          })
      : [];

  const exactMatchedStudent = students.find(
    (s) => normalizedQuery.length > 0 && normalizeTr(s.adSoyad) === normalizedQuery
  );

  const handleStudentNameChange = (value: string) => {
    const q = normalizeTr(value);
    const exactMatch = students.find((s) => q.length > 0 && normalizeTr(s.adSoyad) === q);
    const prefixMatches =
      q.length >= 2
        ? students.filter((s) => normalizeTr(s.adSoyad).startsWith(q))
        : [];
    const containsMatches =
      q.length >= 2
        ? students.filter((s) => normalizeTr(s.adSoyad).includes(q))
        : [];

    const autoMatched =
      exactMatch ||
      (prefixMatches.length === 1 ? prefixMatches[0] : undefined) ||
      (containsMatches.length === 1 ? containsMatches[0] : undefined);

    setNewLaundry((prev) => ({
      ...prev,
      ogrenciAd: value,
      odaNo: autoMatched?.odaNo ? autoMatched.odaNo.trim() : prev.odaNo,
    }));
    setShowStudentSuggestions(q.length > 0 && !exactMatch);
  };

  const roomMap = new Map<string, string>();
  rooms.forEach((r) => {
    const num = (r.odaNo || "").trim();
    if (!num) return;
    roomMap.set(num, r.blok ? `${num} (${r.blok})` : num);
  });
  students.forEach((s) => {
    const num = (s.odaNo || "").trim();
    if (num && !roomMap.has(num)) {
      roomMap.set(num, num);
    }
  });
  if (newLaundry.odaNo.trim() && !roomMap.has(newLaundry.odaNo.trim())) {
    roomMap.set(newLaundry.odaNo.trim(), newLaundry.odaNo.trim());
  }
  const roomOptions = Array.from(roomMap.entries())
    .sort(([a], [b]) => a.localeCompare(b, "tr", { numeric: true }))
    .map(([value, label]) => ({ value, label }));

  const selectedMachineValue = (() => {
    const resolved = resolveMachineName(newLaundry.makineNo, laundryMachines);
    if (
      laundryMachines.length > 0 &&
      !laundryMachines.some((m) => cleanMachineName(m.name || m.id) === resolved)
    ) {
      return cleanMachineName(laundryMachines[0].name || laundryMachines[0].id);
    }
    return resolved;
  })();

  const startTimeValue = newLaundry.saatAraligi.includes("-")
    ? newLaundry.saatAraligi.split("-")[0].trim()
    : newLaundry.saatAraligi;
  const isStartTimeValid = /^([01]?\d|2[0-3])[:.]([0-5]\d)$/.test(startTimeValue.trim());
  const computedTimeRange = isStartTimeValid ? parseSlotMinutes(startTimeValue.trim()).formattedRange : "";

  return (
    <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="bg-white border border-[#E2E8F0] rounded-2xl sm:rounded-3xl p-5 sm:p-6 w-full max-w-md shadow-lg space-y-4">
        <div className="flex justify-between items-center border-b border-[#E2E8F0] pb-3">
          <div>
            <h3 className="text-base sm:text-lg font-bold text-[#0F172A]">Yeni Çamaşır Sırası Ekle</h3>
            <p className="text-xs text-[#64748B]">Öğrenciye makine ve saat aralığı rezerve edin.</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-[#64748B] hover:text-[#0F172A] cursor-pointer w-8 h-8 rounded-lg flex items-center justify-center hover:bg-[#F8FAFC]"
            aria-label="Kapat"
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <form onSubmit={onSubmit} className="space-y-3.5 text-xs">
          <div className="relative">
            <div className="flex items-center justify-between gap-2 mb-1">
              <label className="text-[#64748B] font-semibold">Öğrenci Adı Soyadı *</label>
              {exactMatchedStudent?.odaNo && (
                <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                  Oda {exactMatchedStudent.odaNo} otomatik seçildi
                </span>
              )}
            </div>
            <input
              type="text"
              required
              autoComplete="off"
              placeholder="Öğrenci adını yazın..."
              value={newLaundry.ogrenciAd}
              onFocus={() => {
                if (normalizedQuery.length > 0 && !exactMatchedStudent) {
                  setShowStudentSuggestions(true);
                }
              }}
              onChange={(e) => handleStudentNameChange(e.target.value)}
              className="w-full bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-2.5 text-[#0F172A] focus:outline-none focus:border-[#0284C7] focus:ring-2 focus:ring-[#0284C7]/25 font-medium transition-all min-h-[44px]"
            />

            {showStudentSuggestions && matchingStudents.length > 0 && (
              <div className="mt-1.5 rounded-xl border border-[#E2E8F0] bg-white shadow-md max-h-44 overflow-y-auto divide-y divide-[#F1F5F9]">
                {matchingStudents.slice(0, 6).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      setNewLaundry((prev) => ({
                        ...prev,
                        ogrenciAd: s.adSoyad,
                        odaNo: (s.odaNo || "").trim() || prev.odaNo,
                      }));
                      setShowStudentSuggestions(false);
                    }}
                    className="w-full px-3 py-2 min-h-[44px] flex items-center justify-between gap-2 text-left hover:bg-[#F0F9FF] transition-colors cursor-pointer"
                  >
                    <span className="font-bold text-[#0F172A] truncate">{s.adSoyad}</span>
                    <span className="text-[11px] font-bold text-[#0284C7] bg-[#F1F5F9] px-2 py-0.5 rounded-md shrink-0">
                      Oda {s.odaNo}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="min-w-0">
              <label className="text-[#64748B] font-semibold block mb-1">Oda Numarası *</label>
              {roomOptions.length > 0 ? (
                <select
                  required
                  value={newLaundry.odaNo}
                  onChange={(e) => setNewLaundry({ ...newLaundry, odaNo: e.target.value })}
                  className="w-full bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-2.5 text-[#0F172A] focus:outline-none focus:border-[#0284C7] focus:ring-2 focus:ring-[#0284C7]/25 font-medium transition-all min-h-[44px]"
                >
                  <option value="">Oda seçiniz</option>
                  {roomOptions.map((room) => (
                    <option key={room.value} value={room.value}>
                      {room.label}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  required
                  value={newLaundry.odaNo}
                  onChange={(e) => setNewLaundry({ ...newLaundry, odaNo: e.target.value })}
                  className="w-full bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-2.5 text-[#0F172A] focus:outline-none focus:border-[#0284C7] focus:ring-2 focus:ring-[#0284C7]/25 font-medium transition-all min-h-[44px]"
                />
              )}
            </div>

            <div className="min-w-0">
              <label className="text-[#64748B] font-semibold block mb-1">Tarih *</label>
              <input
                type="date"
                required
                value={newLaundry.tarih}
                onChange={(e) => setNewLaundry({ ...newLaundry, tarih: e.target.value })}
                className="w-full min-w-0 max-w-full appearance-none bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-2.5 text-[#0F172A] focus:outline-none focus:border-[#0284C7] focus:ring-2 focus:ring-[#0284C7]/25 font-medium transition-all"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="min-w-0">
              <label className="text-[#64748B] font-semibold block mb-1">Makine Seçimi *</label>
              <select
                value={selectedMachineValue}
                onChange={(e) => setNewLaundry({ ...newLaundry, makineNo: e.target.value })}
                className="w-full bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-2.5 text-[#0F172A] focus:outline-none focus:border-[#0284C7] focus:ring-2 focus:ring-[#0284C7]/25 font-medium transition-all"
              >
                {laundryMachines.map((m) => {
                  const cleanName = cleanMachineName(m.name || m.id);
                  return (
                    <option key={m.id} value={cleanName}>
                      {cleanName} ({m.tip})
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="min-w-0">
              <label className="text-[#64748B] font-semibold block mb-1">Başlangıç Saati *</label>
              <input
                type="text"
                required
                placeholder="Örn: 09:00"
                maxLength={5}
                value={startTimeValue}
                onChange={(e) => {
                  const val = e.target.value.replace(".", ":");
                  setNewLaundry({ ...newLaundry, saatAraligi: val });
                }}
                className="w-full bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-2.5 text-[#0F172A] focus:outline-none focus:border-[#0284C7] focus:ring-2 focus:ring-[#0284C7]/25 font-medium transition-all min-h-[44px]"
              />
              {computedTimeRange && (
                <p className="mt-1 text-[11px] font-semibold text-[#0284C7]">
                  Aralık: {computedTimeRange} ({DEFAULT_LAUNDRY_DURATION_MINUTES} dk)
                </p>
              )}
            </div>
          </div>

          <div>
            <label className="text-[#64748B] font-semibold block mb-1">Başlangıç Durumu</label>
            <select
              value={newLaundry.durum}
              onChange={(e) => setNewLaundry({ ...newLaundry, durum: e.target.value as "Yıkanıyor" | "Sırada" | "Tamamlandı" })}
              className="w-full bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-2.5 text-[#0F172A] focus:outline-none focus:border-[#0284C7] focus:ring-2 focus:ring-[#0284C7]/25 font-medium transition-all"
            >
              <option value="Sırada">Sırada Bekliyor</option>
              <option value="Yıkanıyor">Şu An Yıkanıyor</option>
              <option value="Tamamlandı">Tamamlandı</option>
            </select>
          </div>

          <div className="flex gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 rounded-xl bg-[#F1F5F9] hover:bg-[#E2E8F0] text-[#0F172A] font-bold cursor-pointer transition-colors min-h-[44px]"
            >
              İptal
            </button>
            <button
              type="submit"
              className="flex-1 py-2.5 rounded-xl bg-[#0284C7] hover:bg-[#0369A1] text-white font-bold transition-all cursor-pointer border border-[#0369A1] min-h-[44px]"
            >
              Sıraya Ekle
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface ManageMachinesModalProps {
  isOpen: boolean;
  laundryMachines: LaundryMachine[];
  newCustomMachine: {
    name: string;
    tur: "yikama" | "kurutma";
    kapasiteKg?: string | number;
    blok?: string;
  };
  setNewCustomMachine: React.Dispatch<
    React.SetStateAction<{
      name: string;
      tur: "yikama" | "kurutma";
      kapasiteKg?: string | number;
      blok?: string;
    }>
  >;
  onQuickSetCount: (type: "yikama" | "kurutma", delta: number) => void;
  onDeleteMachine: (id: string) => void;
  onAddCustomMachine: (e: React.FormEvent) => void;
  onClose: () => void;
  dailyLaundryLimit?: number;
  onSetDailyLaundryLimit?: (limit: number) => void;
  dailyDormLaundryLimit?: number;
  onSetDailyDormLaundryLimit?: (limit: number) => void;
}

export function ManageMachinesModal({
  isOpen,
  laundryMachines,
  newCustomMachine,
  setNewCustomMachine,
  onQuickSetCount,
  onDeleteMachine,
  onAddCustomMachine,
  onClose,
  dailyLaundryLimit = 2,
  onSetDailyLaundryLimit,
  dailyDormLaundryLimit = 25,
  onSetDailyDormLaundryLimit,
}: ManageMachinesModalProps) {
  const [limitScope, setLimitScope] = useState<"kisi" | "yurt">("kisi");

  if (!isOpen) return null;

  const washingCount = laundryMachines.filter(
    (m) => m.tur === "yikama" || m.tip.toLowerCase().includes("yıkama") || m.id.includes("Makine")
  ).length;
  const dryerCount = laundryMachines.filter(
    (m) => m.tur === "kurutma" || m.tip.toLowerCase().includes("kurutma") || m.id.includes("Kurutma")
  ).length;

  return (
    <div
      className="fixed inset-0 z-50 bg-stone-900/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="bg-white border border-[#E2E8F0] rounded-3xl p-5 sm:p-6 w-full max-w-lg shadow-xl space-y-4 my-8 animate-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Basligi */}
        <div className="flex justify-between items-center border-b border-[#E2E8F0] pb-3">
          <div>
            <h3 className="text-base sm:text-lg font-black text-[#0F172A]">
              Çamaşırhane Makine Ayarları
            </h3>
            <p className="text-xs text-[#64748B]">
              Makine sayılarını doğrudan artırıp azaltabilir veya özel makine tanımlayabilirsiniz.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-[#F1F5F9] hover:bg-[#E2E8F0] text-[#64748B] hover:text-[#0F172A] flex items-center justify-center transition-colors cursor-pointer"
            aria-label="Kapat"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* 1. HIZLI SAYI AYARI */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-2xl">
          {/* Yikama Makineleri */}
          <div className="flex items-center justify-between p-3 bg-white rounded-xl border border-[#E2E8F0] shadow-xs">
            <div>
              <span className="font-bold text-xs text-[#0F172A] block">Yıkama</span>
              <span className="text-[10px] text-[#64748B]">{washingCount} Makine</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onQuickSetCount("yikama", -1)}
                disabled={washingCount <= 1}
                className="w-8 h-8 rounded-lg bg-[#F1F5F9] hover:bg-[#E2E8F0] text-[#0F172A] font-black text-sm flex items-center justify-center transition-all disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer active:scale-95"
                title="Yıkama makinesi azalt"
              >
                -
              </button>
              <span className="w-6 text-center font-black text-sm text-[#0F172A]">
                {washingCount}
              </span>
              <button
                type="button"
                onClick={() => onQuickSetCount("yikama", 1)}
                className="w-8 h-8 rounded-lg bg-[#0284C7] hover:bg-[#0369A1] text-white font-black text-sm flex items-center justify-center transition-all cursor-pointer active:scale-95 shadow-xs"
                title="Yıkama makinesi artır"
              >
                +
              </button>
            </div>
          </div>

          {/* Kurutma Makineleri */}
          <div className="flex items-center justify-between p-3 bg-white rounded-xl border border-[#E2E8F0] shadow-xs">
            <div>
              <span className="font-bold text-xs text-[#0F172A] block">Kurutma</span>
              <span className="text-[10px] text-[#64748B]">{dryerCount} Makine</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onQuickSetCount("kurutma", -1)}
                disabled={dryerCount <= 0}
                className="w-8 h-8 rounded-lg bg-[#F1F5F9] hover:bg-[#E2E8F0] text-[#0F172A] font-black text-sm flex items-center justify-center transition-all disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer active:scale-95"
                title="Kurutma makinesi azalt"
              >
                -
              </button>
              <span className="w-6 text-center font-black text-sm text-[#0F172A]">
                {dryerCount}
              </span>
              <button
                type="button"
                onClick={() => onQuickSetCount("kurutma", 1)}
                className="w-8 h-8 rounded-lg bg-[#0284C7] hover:bg-[#0369A1] text-white font-black text-sm flex items-center justify-center transition-all cursor-pointer active:scale-95 shadow-xs"
                title="Kurutma makinesi artir"
              >
                +
              </button>
            </div>
          </div>
        </div>

        {/* 2. GÜNLÜK MAKSİMUM ÇAMAŞIR ATMA LİMİTİ (KİŞİ BAŞI VE YURT BAŞI) */}
        <div className="p-3.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-2xl space-y-3">
          {/* Kapsam Seçici Sekmeler (Kişi Başı vs Yurt Başı) */}
          <div className="flex items-center gap-1 p-1 bg-white border border-[#E2E8F0] rounded-xl">
            <button
              type="button"
              onClick={() => setLimitScope("kisi")}
              className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-bold transition-all cursor-pointer text-center min-h-[34px] ${
                limitScope === "kisi"
                  ? "bg-[#0284C7] text-white shadow-xs"
                  : "text-[#64748B] hover:text-[#0F172A] hover:bg-[#F8FAFC]"
              }`}
            >
              Kişi Başı Limit ({dailyLaundryLimit === 0 ? "Sınırsız" : `${dailyLaundryLimit}`})
            </button>
            <button
              type="button"
              onClick={() => setLimitScope("yurt")}
              className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-bold transition-all cursor-pointer text-center min-h-[34px] ${
                limitScope === "yurt"
                  ? "bg-[#0284C7] text-white shadow-xs"
                  : "text-[#64748B] hover:text-[#0F172A] hover:bg-[#F8FAFC]"
              }`}
            >
              Yurt Başı Toplam ({dailyDormLaundryLimit === 0 ? "Sınırsız" : `${dailyDormLaundryLimit}`})
            </button>
          </div>

          {/* A. Kişi Başı Limit Ayarı */}
          {limitScope === "kisi" && (
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div>
                  <span className="font-bold text-xs text-[#0F172A] block">
                    Öğrenci Başına Günlük Hak
                  </span>
                </div>
                <div className="flex items-center gap-1.5 self-start sm:self-center shrink-0">
                  <button
                    type="button"
                    onClick={() => onSetDailyLaundryLimit?.(Math.max(0, dailyLaundryLimit - 1))}
                    disabled={dailyLaundryLimit <= 0}
                    className="w-8 h-8 rounded-lg bg-white hover:bg-[#F1F5F9] border border-[#E2E8F0] text-[#0F172A] font-black text-sm flex items-center justify-center transition-all disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer active:scale-95 shadow-xs"
                    title="Kişi başı limiti 1 azalt"
                    aria-label="Kişi başı limiti 1 azalt"
                  >
                    -
                  </button>
                  <div className="min-w-[110px] text-center px-2 py-1 bg-white border border-[#0284C7]/40 rounded-xl shadow-xs flex flex-col items-center justify-center focus-within:ring-2 focus-within:ring-[#0284C7]/20 focus-within:border-[#0284C7]">
                    <div className="flex items-center justify-center gap-1 w-full">
                      <input
                        type="number"
                        min={0}
                        max={999}
                        value={dailyLaundryLimit === 0 ? "" : dailyLaundryLimit}
                        placeholder="0"
                        onChange={(e) => {
                          const val = e.target.value === "" ? 0 : parseInt(e.target.value, 10);
                          onSetDailyLaundryLimit?.(isNaN(val) ? 0 : Math.max(0, val));
                        }}
                        className="w-12 text-center font-black text-xs sm:text-sm text-[#0284C7] bg-transparent focus:outline-none p-0 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                        title="Manuel sayı girin (0: Sınırsız)"
                      />
                      <span className="text-[11px] font-bold text-[#64748B]">Yıkama</span>
                    </div>
                    <span className="text-[9px] text-[#64748B] font-medium block">
                      {dailyLaundryLimit === 0 ? "0: Sınırsız" : "Günlük / Kişi"}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSetDailyLaundryLimit?.(dailyLaundryLimit + 1)}
                    className="w-8 h-8 rounded-lg bg-[#0284C7] hover:bg-[#0369A1] text-white font-black text-sm flex items-center justify-center transition-all cursor-pointer active:scale-95 shadow-xs border border-[#0369A1]"
                    title="Kişi başı limiti 1 artır"
                    aria-label="Kişi başı limiti 1 artır"
                  >
                    +
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* B. Yurt Başı Toplam Limit Ayarı */}
          {limitScope === "yurt" && (
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div>
                  <span className="font-bold text-xs text-[#0F172A] block">
                    Yurt Geneli Günlük Toplam Kapasite
                  </span>
                </div>
                <div className="flex items-center gap-1.5 self-start sm:self-center shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      const step = dailyDormLaundryLimit <= 5 ? 1 : 5;
                      onSetDailyDormLaundryLimit?.(Math.max(0, dailyDormLaundryLimit - step));
                    }}
                    disabled={dailyDormLaundryLimit <= 0}
                    className="w-8 h-8 rounded-lg bg-white hover:bg-[#F1F5F9] border border-[#E2E8F0] text-[#0F172A] font-black text-sm flex items-center justify-center transition-all disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer active:scale-95 shadow-xs"
                    title="Yurt toplam limitini azalt"
                    aria-label="Yurt toplam limitini azalt"
                  >
                    -
                  </button>
                  <div className="min-w-[110px] text-center px-2 py-1 bg-white border border-[#0284C7]/40 rounded-xl shadow-xs flex flex-col items-center justify-center focus-within:ring-2 focus-within:ring-[#0284C7]/20 focus-within:border-[#0284C7]">
                    <div className="flex items-center justify-center gap-1 w-full">
                      <input
                        type="number"
                        min={0}
                        max={9999}
                        value={dailyDormLaundryLimit === 0 ? "" : dailyDormLaundryLimit}
                        placeholder="0"
                        onChange={(e) => {
                          const val = e.target.value === "" ? 0 : parseInt(e.target.value, 10);
                          onSetDailyDormLaundryLimit?.(isNaN(val) ? 0 : Math.max(0, val));
                        }}
                        className="w-14 text-center font-black text-xs sm:text-sm text-[#0284C7] bg-transparent focus:outline-none p-0 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                        title="Manuel sayı girin (0: Sınırsız)"
                      />
                      <span className="text-[11px] font-bold text-[#64748B]">Yıkama</span>
                    </div>
                    <span className="text-[9px] text-[#64748B] font-medium block">
                      {dailyDormLaundryLimit === 0 ? "0: Sınırsız" : "Günlük / Yurt"}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const step = dailyDormLaundryLimit < 5 ? 1 : 5;
                      onSetDailyDormLaundryLimit?.(dailyDormLaundryLimit + step);
                    }}
                    className="w-8 h-8 rounded-lg bg-[#0284C7] hover:bg-[#0369A1] text-white font-black text-sm flex items-center justify-center transition-all cursor-pointer active:scale-95 shadow-xs border border-[#0369A1]"
                    title="Yurt toplam limitini artır"
                    aria-label="Yurt toplam limitini artır"
                  >
                    +
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* 3. MEVCUT MAKİNELER LİSTESİ */}
        <div className="space-y-2">
          <div className="flex justify-between items-center text-xs">
            <span className="font-bold text-[#0F172A]">Mevcut Makineler ({laundryMachines.length})</span>
            <span className="text-[10px] text-[#64748B]">Takvim ve çizelgeler anında güncellenir</span>
          </div>

          <div className="max-h-40 overflow-y-auto space-y-1.5 p-2 bg-[#F8FAFC] border border-[#E2E8F0] rounded-2xl">
            {laundryMachines.map((m) => (
              <div
                key={m.id}
                className="p-2.5 bg-white border border-[#E2E8F0] rounded-xl flex items-center justify-between text-xs"
              >
                <div className="flex items-center gap-2">
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                      m.tur === "kurutma" || m.id.includes("Kurutma")
                        ? "bg-[#F1F5F9] text-[#0F172A] border border-[#E2E8F0]"
                        : "bg-emerald-50 text-emerald-800 border border-emerald-200"
                    }`}
                  >
                    {m.tur === "kurutma" || m.id.includes("Kurutma") ? "Kurutma" : "Yıkama"}
                  </span>
                  <div>
                    <span className="font-bold text-[#0F172A] block">{cleanMachineName(m.name || m.id)}</span>
                    <span className="text-[10px] text-[#64748B]">
                      {m.tur === "kurutma" || m.id.includes("Kurutma") ? "Kurutma Makinesi" : "Yıkama Makinesi"}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onDeleteMachine(m.id)}
                  disabled={laundryMachines.length <= 1}
                  className="text-[11px] text-[#64748B] hover:text-rose-600 font-semibold px-2 py-1 rounded cursor-pointer transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                  title="Bu makineyi kaldır"
                >
                  Sil
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* 3. OZEL YENI MAKINE TANIMLAMA FORMU */}
        <form onSubmit={onAddCustomMachine} className="p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-2xl space-y-2.5 text-xs">
          <span className="font-bold text-[#0F172A] block text-xs">
            + Yeni Makine Ekle
          </span>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <label className="text-[10px] text-[#64748B] block mb-1">Makine Adı:</label>
              <input
                type="text"
                required
                placeholder="Örn: Makine 3"
                value={newCustomMachine.name}
                onChange={(e) => setNewCustomMachine({ ...newCustomMachine, name: e.target.value })}
                className="w-full bg-white border border-[#E2E8F0] rounded-xl p-2 text-[#0F172A] focus:outline-none focus:border-[#0284C7] min-h-[40px]"
              />
            </div>

            <div>
              <label className="text-[10px] text-[#64748B] block mb-1">Makine Türü:</label>
              <select
                value={newCustomMachine.tur}
                onChange={(e) => setNewCustomMachine({ ...newCustomMachine, tur: e.target.value as "yikama" | "kurutma" })}
                className="w-full bg-white border border-[#E2E8F0] rounded-xl p-2 text-[#0F172A] focus:outline-none focus:border-[#0284C7] font-medium min-h-[40px]"
              >
                <option value="yikama">Çamaşır Yıkama Makinesi</option>
                <option value="kurutma">Kurutma Makinesi</option>
              </select>
            </div>
          </div>

          <button
            type="submit"
            className="w-full py-2 bg-[#0284C7] hover:bg-[#0369A1] text-white font-bold rounded-xl cursor-pointer transition-all shadow-xs text-xs min-h-[44px]"
          >
            Yeni Makineyi Ekle
          </button>
        </form>

        {/* Modal Footer */}
        <div className="flex justify-end pt-2 border-t border-[#E2E8F0]">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-[#0284C7] hover:bg-[#0369A1] text-white font-bold text-xs cursor-pointer transition-all shadow-xs min-h-[44px]"
          >
            Tamamla ve Kapat
          </button>
        </div>
      </div>
    </div>
  );
}
