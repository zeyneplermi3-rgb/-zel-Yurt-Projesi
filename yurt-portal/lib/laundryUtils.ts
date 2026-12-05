import { LaundryMachine, LaundrySlot } from "../types";
import { getTodayDateKey } from "./menuUtils";

/**
 * Makine numarasındaki gereksiz kimlik sayılarını veya zaman damgalarını (örn: "Makine 1-1793192242945" -> "Makine 1")
 * temizleyerek kullanıcıya sade ve okunaklı isim sunar.
 */
export function cleanMachineName(name?: string): string {
  if (!name) return "Makine 1";
  return name.replace(/-\d{6,}.*$/, "").trim();
}

/**
 * Makine ID'si (örn: "mach_1793352506447") veya ham adı verildiğinde
 * makine listesinden gerçek görünen adını ("Kurutma", "Makine 1" vb.) çözer.
 */
export function resolveMachineName(
  value?: string,
  machines: Pick<LaundryMachine, "id" | "name">[] = []
): string {
  if (!value || !value.trim()) {
    return cleanMachineName(machines[0]?.name || machines[0]?.id || "Makine 1");
  }
  const trimmed = value.trim();
  const byId = machines.find((m) => m.id === trimmed || cleanMachineName(m.id) === trimmed);
  if (byId) {
    return cleanMachineName(byId.name || byId.id);
  }
  const cleaned = cleanMachineName(trimmed);
  const byName = machines.find((m) => cleanMachineName(m.name || m.id) === cleaned);
  if (byName) {
    return cleanMachineName(byName.name || byName.id);
  }
  return cleaned;
}

/**
 * Tarih dizesini (örn: "28.10.2026" veya "2026-10-28") standart 'YYYY-MM-DD' formatına dönüştürür.
 */
export function normalizeDateStr(dateStr?: string): string {
  if (!dateStr || !dateStr.trim()) return getTodayDateKey();
  const clean = dateStr.trim();
  if (clean.includes(".")) {
    const parts = clean.split(".");
    if (parts.length === 3) {
      const d = parts[0].padStart(2, "0");
      const m = parts[1].padStart(2, "0");
      const y = parts[2].length === 2 ? `20${parts[2]}` : parts[2];
      return `${y}-${m}-${d}`;
    }
  }
  return clean;
}

export const DEFAULT_LAUNDRY_DURATION_MINUTES = 70;

/**
 * Saat bilgisini (örn: "18:28", "18.28", "18:28 - 19:38") başlangıç ve bitiş dakikalarına ayrıştırır.
 * Tek saat girilmişse varsayılan yıkama süresi 70 dakikadır (1 saat 10 dakika).
 */
export function parseSlotMinutes(
  saatAraligi?: string,
  defaultDurationMinutes: number = DEFAULT_LAUNDRY_DURATION_MINUTES
): {
  startMinutes: number;
  endMinutes: number;
  formattedRange: string;
} {
  if (!saatAraligi || !saatAraligi.trim()) {
    return { startMinutes: 0, endMinutes: defaultDurationMinutes, formattedRange: "09:00 - 10:10" };
  }

  // "18:28", "18.28", "18:28 - 19:58" gibi tüm formatları yakala
  const matches = [...saatAraligi.matchAll(/(\d{1,2})[:.](\d{2})/g)];
  if (matches.length === 0) {
    return { startMinutes: 0, endMinutes: defaultDurationMinutes, formattedRange: saatAraligi };
  }

  const startH = parseInt(matches[0][1], 10);
  const startM = parseInt(matches[0][2], 10);
  const startMinutes = (startH % 24) * 60 + (startM % 60);

  let endMinutes = 0;
  let endH = 0;
  let endM = 0;

  if (matches.length >= 2) {
    endH = parseInt(matches[1][1], 10);
    endM = parseInt(matches[1][2], 10);
    endMinutes = (endH % 24) * 60 + (endM % 60);
    if (endMinutes < startMinutes) {
      endMinutes += 24 * 60;
    }
  } else {
    endMinutes = startMinutes + defaultDurationMinutes;
    const endTotal = endMinutes % (24 * 60);
    endH = Math.floor(endTotal / 60);
    endM = endTotal % 60;
  }

  const formattedRange = `${String(startH).padStart(2, "0")}:${String(startM).padStart(2, "0")} - ${String(endH).padStart(2, "0")}:${String(endM).padStart(2, "0")}`;
  return { startMinutes, endMinutes, formattedRange };
}

/**
 * Bir çamaşırhane randevusunun şu anki saat ve tarihe göre dinamik durumunu hesaplar.
 * - İptal edilenler 'İptal' kalır.
 * - Geçmiş günler: 'Tamamlandı'
 * - Gelecek günler: 'Sırada'
 * - Bugün için:
 *    - Başlangıç saati henüz gelmediyse: 'Sırada'
 *    - Başlangıç saati geldi/geçti ve henüz bitmediyse: 'Yıkanıyor'
 *    - Bitiş saati geçtiyse: 'Tamamlandı'
 */
export function getDynamicSlotStatus(
  slot: Pick<LaundrySlot, "tarih" | "saatAraligi" | "durum">,
  now?: Date
): "Sırada" | "Yıkanıyor" | "Tamamlandı" | "İptal" {
  if (slot.durum === "İptal") {
    return "İptal";
  }

  const targetNow = now || new Date();
  const todayStr = getTodayDateKey(targetNow);
  const slotDate = normalizeDateStr(slot.tarih);

  // Eski statik şablon tarihi kontrolü (2026-10-19 vb. ise bugün olarak ele al)
  const isToday = slotDate === todayStr || slotDate === "2026-10-19";

  if (!isToday) {
    if (slotDate < todayStr) {
      return "Tamamlandı";
    }
    if (slotDate > todayStr) {
      return "Sırada";
    }
  }

  // Bugün ise saat kontrolü yapılır
  const { startMinutes, endMinutes } = parseSlotMinutes(slot.saatAraligi);
  const currentMinutes = targetNow.getHours() * 60 + targetNow.getMinutes();

  if (currentMinutes < startMinutes) {
    return "Sırada";
  }

  if (currentMinutes >= startMinutes && currentMinutes < endMinutes) {
    return "Yıkanıyor";
  }

  return "Tamamlandı";
}

/**
 * Tüm randevu listesini geçerli saate göre senkronize eder.
 */
export function syncSlotsWithCurrentTime(
  slots: LaundrySlot[],
  now: Date = new Date()
): { updatedSlots: LaundrySlot[]; hasChanges: boolean } {
  let hasChanges = false;

  const updatedSlots = slots.map((slot) => {
    const cleanedMachine = cleanMachineName(slot.makineNo);
    const dynamicStatus = slot.durum === "İptal" ? "İptal" : getDynamicSlotStatus(slot, now);
    if (dynamicStatus !== slot.durum || cleanedMachine !== slot.makineNo) {
      hasChanges = true;
      return { ...slot, makineNo: cleanedMachine, durum: dynamicStatus };
    }
    return slot;
  });

  return { updatedSlots, hasChanges };
}
