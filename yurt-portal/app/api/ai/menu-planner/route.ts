import { NextRequest, NextResponse } from "next/server";
import { getClientIp, requireAuth } from "../../../../lib/serverAuth";
import {
  AiMenuPlanResult,
  AiRecipeItem,
  AiStockUsageItem,
  KitchenStockItem,
} from "../../../../types";

const AI_PLANNER_WINDOW_MS = 60 * 1000;
const AI_PLANNER_MAX_REQ = 30;
const aiPlannerRateMap = new Map<string, { count: number; resetAt: number }>();

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface MenuPlannerRequest {
  stockItems: KitchenStockItem[];
  attendeeCount: number;
  mealType: "aksam" | "kahvalti";
  mode: "normal" | "low_stock_rescue";
  customNote?: string;
}

interface RecipeTemplate {
  id: string;
  mealType: "aksam" | "kahvalti";
  title: string;
  dishes: string[];
  prepTime: string;
  ingredients: Array<{
    keywords: string[];
    displayName: string;
    perPerson: number;
    defaultUnit: "kg" | "lt" | "adet" | "paket";
    fallbackUnitPrice: number;
  }>;
  recipes: AiRecipeItem[];
}

function normalizeTr(text: string): string {
  return (text || "")
    .toLocaleLowerCase("tr-TR")
    .replace(/ğ/g, "g")
    .replace(/ü/g, "u")
    .replace(/ş/g, "s")
    .replace(/ı/g, "i")
    .replace(/ö/g, "o")
    .replace(/ç/g, "c")
    .trim();
}

function roundQty(val: number): number {
  return Math.round(val * 100) / 100;
}

function roundMoney(val: number): number {
  return Math.round(val * 100) / 100;
}

const RECIPE_CATALOG: RecipeTemplate[] = [
  {
    id: "aksam-tavuk-pilav",
    mealType: "aksam",
    title: "Ekonomik Tavuk Sote & Pilav Menüsü",
    dishes: ["Mercimek Çorbası", "Sebzeli Tavuk Sote", "Pirinç Pilavı", "Yoğurt"],
    prepTime: "65 dakika",
    ingredients: [
      { keywords: ["tavuk", "pilic", "gogus", "but"], displayName: "Tavuk Göğsü", perPerson: 0.14, defaultUnit: "kg", fallbackUnitPrice: 165 },
      { keywords: ["pirinc", "baldo"], displayName: "Pirinç", perPerson: 0.08, defaultUnit: "kg", fallbackUnitPrice: 68 },
      { keywords: ["mercimek", "kirmizi mercimek"], displayName: "Kırmızı Mercimek", perPerson: 0.04, defaultUnit: "kg", fallbackUnitPrice: 55 },
      { keywords: ["yogurt"], displayName: "Yoğurt", perPerson: 0.12, defaultUnit: "kg", fallbackUnitPrice: 48 },
      { keywords: ["sivi yag", "aycicek", "yag"], displayName: "Sıvı Yağ", perPerson: 0.025, defaultUnit: "lt", fallbackUnitPrice: 72 },
      { keywords: ["sogan", "biber", "domates", "salca"], displayName: "Domates Salçası", perPerson: 0.02, defaultUnit: "kg", fallbackUnitPrice: 85 },
    ],
    recipes: [
      {
        yemekAdi: "Mercimek Çorbası",
        hazirlikSuresi: "30 dk",
        malzemelerMetni: "Kırmızı mercimek, soğan, sıvı yağ, tuz, nane/kimyon.",
        adimlar: [
          "Yıkanmış kırmızı mercimekleri doğranmış soğan ve az yağ ile 3 dakika kavurun.",
          "Üzerine sıcak su ekleyip mercimekler iyice yumuşayana kadar yaklaşık 20 dakika kaynatın.",
          "El blenderı ile pürüzsüz kıvama getirip kızdırılmış yağlı salça veya nane ile servis edin.",
        ],
      },
      {
        yemekAdi: "Sebzeli Tavuk Sote",
        hazirlikSuresi: "35 dk",
        malzemelerMetni: "Kuşbaşı tavuk, biber, domates/salça, sıvı yağ, kekik, karabiber.",
        adimlar: [
          "Kızgın tencerede sıvı yağ ile kuşbaşı doğranmış tavukları suyunu salıp çekene kadar yüksek ateşte soteleyin.",
          "Salça ve varsa doğranmış biber/domatesleri ekleyip 5 dakika daha çevirin.",
          "Az sıcak su ve baharatları ilave edip kısık ateşte 15 dakika pişirin.",
        ],
      },
      {
        yemekAdi: "Tereyağlı / Sıvı Yağlı Pirinç Pilavı & Yoğurt",
        hazirlikSuresi: "25 dk",
        malzemelerMetni: "Pirinç, sıvı yağ, sıcak su, tuz; yanında porsiyon yoğurt.",
        adimlar: [
          "Ilık tuzlu suda 20 dakika bekletilip süzülmüş pirinci yağda şeffaflaşana kadar kavurun.",
          "1'e 1.5 oranında sıcak su ve tuz ekleyip kısık ateşte suyunu çekene kadar pişirin, 15 dakika demlendirin.",
          "Her öğrenci için 120 gr yoğurt porsiyonu ile servis edin.",
        ],
      },
    ],
  },
  {
    id: "aksam-kuru-fasulye",
    mealType: "aksam",
    title: "Klasik Yurt Bakliyat Ziyafeti",
    dishes: ["Ezogelin Çorba", "Kuru Fasulye", "Pirinç Pilavı", "Turşu / Yoğurt"],
    prepTime: "75 dakika",
    ingredients: [
      { keywords: ["fasulye", "kuru fasulye"], displayName: "Kuru Fasulye", perPerson: 0.09, defaultUnit: "kg", fallbackUnitPrice: 95 },
      { keywords: ["pirinc", "bulgur"], displayName: "Pirinç", perPerson: 0.08, defaultUnit: "kg", fallbackUnitPrice: 68 },
      { keywords: ["mercimek", "bulgur"], displayName: "Kırmızı Mercimek", perPerson: 0.035, defaultUnit: "kg", fallbackUnitPrice: 55 },
      { keywords: ["salca", "domates"], displayName: "Domates Salçası", perPerson: 0.025, defaultUnit: "kg", fallbackUnitPrice: 85 },
      { keywords: ["sivi yag", "yag"], displayName: "Sıvı Yağ", perPerson: 0.025, defaultUnit: "lt", fallbackUnitPrice: 72 },
      { keywords: ["yogurt"], displayName: "Yoğurt", perPerson: 0.1, defaultUnit: "kg", fallbackUnitPrice: 48 },
    ],
    recipes: [
      {
        yemekAdi: "Ezogelin Çorba",
        hazirlikSuresi: "30 dk",
        malzemelerMetni: "Kırmızı mercimek, az pirinç/bulgur, salça, nane, sıvı yağ.",
        adimlar: [
          "Mercimek ve pirinci yıkayıp tencereye alın, üzerini geçecek kadar sıcak su ile haşlayın.",
          "Ayrı bir tavada sıvı yağ ile salça ve kuru naneyi hafifçe yakmadan kavurup çorbaya ekleyin.",
          "10 dakika daha özdeşleşene kadar kaynatıp sıcak servis yapın.",
        ],
      },
      {
        yemekAdi: "Lokanta Usulü Kuru Fasulye",
        hazirlikSuresi: "55 dk",
        malzemelerMetni: "Bir gece önceden ıslatılmış kuru fasulye, soğan, salça, sıvı yağ, tuz.",
        adimlar: [
          "Islatılıp süzülmüş fasulyeleri ön haşlama yapıp köpüğünü alın.",
          "Ayrı kazanda yemeklik doğranmış soğan ve salçayı yağda kavurun.",
          "Fasulyeleri ve sıcak suyu ekleyip taneler dağılmadan yumuşayana kadar pişirin.",
        ],
      },
      {
        yemekAdi: "Pirinç Pilavı & Yoğurt",
        hazirlikSuresi: "25 dk",
        malzemelerMetni: "Pirinç, sıvı yağ, tuz, sıcak su, yoğurt.",
        adimlar: [
          "Yıkanmış pirinci yağda tane tane olana kadar kavurun.",
          "Sıcak su ilave ederek kısık ateşte pişirip kağıt havlu altında demlendirin.",
        ],
      },
    ],
  },
  {
    id: "aksam-eriste-ispanak",
    mealType: "aksam",
    title: "Sebze & Hamur İşi Dengeli Menü",
    dishes: ["Tarhana Çorbası", "Yumurtalı / Kıymalı Ispanak", "Tereyağlı Erişte", "Yoğurt"],
    prepTime: "50 dakika",
    ingredients: [
      { keywords: ["tarhana"], displayName: "Tarhana", perPerson: 0.03, defaultUnit: "kg", fallbackUnitPrice: 140 },
      { keywords: ["ispanak", "sebze", "kabak", "patates"], displayName: "Ispanak", perPerson: 0.18, defaultUnit: "kg", fallbackUnitPrice: 45 },
      { keywords: ["eriste", "makarna", "spagetti", "burgu"], displayName: "Erişte / Makarna", perPerson: 0.09, defaultUnit: "kg", fallbackUnitPrice: 42 },
      { keywords: ["yogurt"], displayName: "Yoğurt", perPerson: 0.12, defaultUnit: "kg", fallbackUnitPrice: 48 },
      { keywords: ["sivi yag", "tereyagi", "yag"], displayName: "Sıvı Yağ", perPerson: 0.02, defaultUnit: "lt", fallbackUnitPrice: 72 },
      { keywords: ["salca", "sogan"], displayName: "Domates Salçası", perPerson: 0.015, defaultUnit: "kg", fallbackUnitPrice: 85 },
    ],
    recipes: [
      {
        yemekAdi: "Tarhana Çorbası",
        hazirlikSuresi: "20 dk",
        malzemelerMetni: "Toz tarhana, salça, sıvı yağ, nane, su.",
        adimlar: [
          "Tarhanayı soğuk suda topak kalmayacak şekilde çözdürün.",
          "Tencerede yağ ve salçayı çevirip tarhanalı karışımı ekleyin.",
          "Sürekli karıştırarak kaynayana kadar pişirin ve 5 dakika dinlendirin.",
        ],
      },
      {
        yemekAdi: "Sotelenmiş Ispanak",
        hazirlikSuresi: "25 dk",
        malzemelerMetni: "İyi yıkanmış ıspanak, soğan, salça, sıvı yağ.",
        adimlar: [
          "Soğanı yağda pembeleştirip salça ekleyin.",
          "Doğranmış ıspanakları azar azar ilave ederek suyunu salıp çekene kadar orta ateşte pişirin.",
        ],
      },
      {
        yemekAdi: "Erişte / Makarna & Yoğurt",
        hazirlikSuresi: "20 dk",
        malzemelerMetni: "Erişte veya makarna, yağ, tuz, yoğurt.",
        adimlar: [
          "Kaynayan tuzlu suda erişteyi/makarnayı 8-10 dakika haşlayıp süzün.",
          "Kızdırılmış yağda hafifçe çevirip yanında sade yoğurtla servis edin.",
        ],
      },
    ],
  },
  {
    id: "aksam-kiymali-bulgur",
    mealType: "aksam",
    title: "Doyurucu Kıymalı Makarna / Bulgur Kurtarıcı Menüsü",
    dishes: ["Domates / Şehriye Çorbası", "Kıymalı Soslu Makarna veya Bulgur Pilavı", "Salata / Ayran"],
    prepTime: "45 dakika",
    ingredients: [
      { keywords: ["makarna", "eriste", "sehriye"], displayName: "Makarna", perPerson: 0.1, defaultUnit: "kg", fallbackUnitPrice: 38 },
      { keywords: ["kiyma", "et", "tavuk"], displayName: "Dana Kıyma", perPerson: 0.08, defaultUnit: "kg", fallbackUnitPrice: 460 },
      { keywords: ["salca", "domates"], displayName: "Domates Salçası", perPerson: 0.025, defaultUnit: "kg", fallbackUnitPrice: 85 },
      { keywords: ["yogurt", "ayran"], displayName: "Yoğurt", perPerson: 0.12, defaultUnit: "kg", fallbackUnitPrice: 48 },
      { keywords: ["sivi yag", "yag"], displayName: "Sıvı Yağ", perPerson: 0.02, defaultUnit: "lt", fallbackUnitPrice: 72 },
    ],
    recipes: [
      {
        yemekAdi: "Şehriyeli Domates Çorbası",
        hazirlikSuresi: "20 dk",
        malzemelerMetni: "Un veya salça, sıvı yağ, şehriye, sıcak su.",
        adimlar: [
          "Yağda salçayı ve varsa 1 kaşık unu kavurun.",
          "Sıcak su ekleyip kaynadıktan sonra şehriyeyi atın ve yumuşayana kadar pişirin.",
        ],
      },
      {
        yemekAdi: "Kıymalı Soslu Makarna & Ayran",
        hazirlikSuresi: "25 dk",
        malzemelerMetni: "Makarna, kıyma/tavuk, salça, yağ, yoğurt.",
        adimlar: [
          "Kıymayı soğan ve salçayla kavurup baharatlayın.",
          "Haşlanan makarnayla buluşturun; yoğurdu suyla çırparak soğuk ayran hazırlayın.",
        ],
      },
    ],
  },
  {
    id: "kahvalti-klasik",
    mealType: "kahvalti",
    title: "Klasik Yurt Sabah Kahvaltısı",
    dishes: ["Haşlanmış Yumurta", "Beyaz Peynir", "Siyah & Yeşil Zeytin", "Domates & Salatalık", "Tereyağı & Reçel", "Sıcak Çay"],
    prepTime: "30 dakika",
    ingredients: [
      { keywords: ["yumurta"], displayName: "Yumurta", perPerson: 1.5, defaultUnit: "adet", fallbackUnitPrice: 5.5 },
      { keywords: ["peynir", "beyaz peynir", "kasar"], displayName: "Beyaz Peynir", perPerson: 0.05, defaultUnit: "kg", fallbackUnitPrice: 240 },
      { keywords: ["zeytin"], displayName: "Zeytin", perPerson: 0.03, defaultUnit: "kg", fallbackUnitPrice: 190 },
      { keywords: ["domates", "salatalik"], displayName: "Domates / Salatalık", perPerson: 0.1, defaultUnit: "kg", fallbackUnitPrice: 40 },
      { keywords: ["recel", "bal", "tereyagi", "margarin"], displayName: "Reçel / Bal", perPerson: 0.025, defaultUnit: "kg", fallbackUnitPrice: 160 },
      { keywords: ["cay"], displayName: "Siyah Çay", perPerson: 0.008, defaultUnit: "kg", fallbackUnitPrice: 210 },
      { keywords: ["ekmek"], displayName: "Ekmek", perPerson: 0.4, defaultUnit: "adet", fallbackUnitPrice: 10 },
    ],
    recipes: [
      {
        yemekAdi: "Serpme Kahvaltı Hazırlığı",
        hazirlikSuresi: "25 dk",
        malzemelerMetni: "Yumurta, peynir, zeytin, söğüş sebze, çay.",
        adimlar: [
          "Yumurtaları kaynamaya başladıktan sonra tam 7-8 dakika haşlayıp soğuk sudan geçirin.",
          "Peynirleri kişi başı 50 gr porsiyon dilimlerine ayırın, zeytinlere kekik ve az zeytinyağı gezdirin.",
          "Çay kazanını servisten 20 dakika önce demleyin ve ekmek sepetlerini hazırlayın.",
        ],
      },
    ],
  },
  {
    id: "kahvalti-ekonomik-menemen",
    mealType: "kahvalti",
    title: "Sıcak Menemen / Omlet Kahvaltı Menüsü",
    dishes: ["Sıcak Menemen", "Beyaz Peynir", "Zeytin", "Ekmek", "Demleme Çay"],
    prepTime: "35 dakika",
    ingredients: [
      { keywords: ["yumurta"], displayName: "Yumurta", perPerson: 1.5, defaultUnit: "adet", fallbackUnitPrice: 5.5 },
      { keywords: ["domates", "biber", "salca"], displayName: "Domates", perPerson: 0.12, defaultUnit: "kg", fallbackUnitPrice: 38 },
      { keywords: ["peynir"], displayName: "Beyaz Peynir", perPerson: 0.04, defaultUnit: "kg", fallbackUnitPrice: 240 },
      { keywords: ["zeytin"], displayName: "Zeytin", perPerson: 0.025, defaultUnit: "kg", fallbackUnitPrice: 190 },
      { keywords: ["sivi yag", "yag"], displayName: "Sıvı Yağ", perPerson: 0.015, defaultUnit: "lt", fallbackUnitPrice: 72 },
      { keywords: ["cay"], displayName: "Siyah Çay", perPerson: 0.008, defaultUnit: "kg", fallbackUnitPrice: 210 },
    ],
    recipes: [
      {
        yemekAdi: "Kazan Usulü Sıcak Menemen",
        hazirlikSuresi: "30 dk",
        malzemelerMetni: "Yumurta, domates, biber, sıvı yağ, tuz, pul biber.",
        adimlar: [
          "Geniş tavada sıvı yağ ile biberleri ve küp doğranmış domatesleri suyunu çekene kadar pişirin.",
          "Çırpılmış yumurtaları ilave edip karıştırarak yumuşak kıvamda pişirin ve sıcak servis edin.",
        ],
      },
    ],
  },
];

function matchStockItem(
  stockItems: KitchenStockItem[],
  keywords: string[]
): KitchenStockItem | undefined {
  for (const kw of keywords) {
    const found = stockItems.find((s) => normalizeTr(s.malzemeAdi).includes(normalizeTr(kw)));
    if (found) return found;
  }
  return undefined;
}

function buildSmartLocalMenuPlan(input: MenuPlannerRequest): AiMenuPlanResult {
  const { stockItems, attendeeCount, mealType, mode } = input;
  const safeCount = Math.max(1, Math.round(attendeeCount || 20));
  const candidates = RECIPE_CATALOG.filter((r) => r.mealType === mealType);

  let bestTemplate = candidates[0];
  let bestScore = -Infinity;
  let bestMatchedCount = 0;

  for (const template of candidates) {
    let score = 0;
    let matchedCount = 0;
    for (const ing of template.ingredients) {
      const matched = matchStockItem(stockItems, ing.keywords);
      const needed = ing.perPerson * safeCount;
      if (matched && matched.miktar > 0) {
        matchedCount++;
        if (matched.miktar >= needed) {
          score += mode === "low_stock_rescue" && matched.miktar <= matched.kritikEsik * 1.5 ? 25 : 15;
        } else {
          score += 5;
        }
      } else {
        score -= 8;
      }
    }

    if (matchedCount > bestMatchedCount || (matchedCount === bestMatchedCount && score > bestScore)) {
      bestMatchedCount = matchedCount;
      bestScore = score;
      bestTemplate = template;
    }
  }

  // Stoktaki gerçek malzemelerle eşleşen hazır şablon yoksa, doğrudan veritabanındaki gerçek stok kalemlerinden dinamik menü kur
  if (bestMatchedCount === 0) {
    const availableStock = stockItems.filter((s) => s.miktar > 0);
    const topItems = [...availableStock]
      .sort((a, b) => (mode === "low_stock_rescue" ? a.miktar - b.miktar : b.miktar - a.miktar))
      .slice(0, 4);

    const usages: AiStockUsageItem[] = [];
    const warnings: string[] = [];
    let totalCost = 0;
    let stockCoveredCost = 0;
    let extraBuyCost = 0;

    for (const st of topItems) {
      const perPerson = st.birim === "adet" ? 1 : st.birim === "lt" ? 0.025 : 0.1;
      const needed = roundQty(perPerson * safeCount);
      const available = roundQty(st.miktar);
      const unitPrice = Math.max(0, Number(st.birimFiyat) || 0);
      const sufficient = available >= needed;
      const missing = sufficient ? 0 : roundQty(needed - available);
      const lineTotal = roundMoney(needed * unitPrice);
      const coveredTotal = roundMoney(Math.min(needed, available) * unitPrice);
      const missingTotal = roundMoney(missing * unitPrice);
      const willHitLow = available - needed <= st.kritikEsik;

      totalCost += lineTotal;
      stockCoveredCost += coveredTotal;
      extraBuyCost += missingTotal;

      if (!sufficient) {
        warnings.push(`${st.malzemeAdi} yetersiz: ${needed} ${st.birim} gerekir, stokta ${available} ${st.birim} var.`);
      } else if (willHitLow) {
        warnings.push(`${st.malzemeAdi} bu öğünden sonra kritik eşiğe (${st.kritikEsik} ${st.birim}) düşecek.`);
      }

      usages.push({
        stokId: st.id,
        malzemeAdi: st.malzemeAdi,
        gerekenMiktar: needed,
        birim: st.birim,
        mevcutStok: available,
        birimFiyat: unitPrice,
        toplamTutar: lineTotal,
        yeterliMi: sufficient,
        eksikMiktar: missing,
        kritikAlarmaDusecekMi: willHitLow,
      });
    }

    const totalRounded = roundMoney(totalCost);
    const dishNames = topItems.map((t) => `${t.malzemeAdi} Bazlı Yurt Öğünü`);

    return {
      engine: "smart-local",
      ogun: mealType,
      mod: mode,
      tahminiKatilim: safeCount,
      menuBaslik: "Stoktaki Mevcut Malzemelere Özel Menü",
      yemekler: dishNames,
      secimNedeni: `Veritabanınızdaki gerçek stok ürünleriyle (${topItems.map((t) => t.malzemeAdi).join(", ")}) sahte malzeme eklemeden ${safeCount} kişilik plan oluşturuldu.`,
      tarifler: [
        {
          yemekAdi: "Mevcut Stoklarla Hazırlık Planı",
          hazirlikSuresi: "45 dk",
          malzemelerMetni: topItems.map((t) => `${t.malzemeAdi} (${roundQty((t.birim === "adet" ? 1 : t.birim === "lt" ? 0.025 : 0.1) * safeCount)} ${t.birim})`).join(", "),
          adimlar: [
            "Yalnızca veritabanındaki mevcut stok malzemelerini porsiyon ağırlığına göre hazırlayın.",
            "Baharat, tuz ve pişirme yağlarını ekleyerek tüm malzemeleri kontrollü ısıda pişirin.",
            `${safeCount} öğrenciye eşit porsiyonlar halinde sıcak servis yapın.`,
          ],
        },
      ],
      kullanilacakStoklar: usages,
      maliyetOzeti: {
        toplamOgunGideri: totalRounded,
        kisiBasiMaliyet: roundMoney(totalRounded / safeCount),
        stoktanKarsilananTutar: roundMoney(stockCoveredCost),
        ekAlimGerekenTutar: roundMoney(extraBuyCost),
      },
      stokUyarilari: warnings,
    };
  }

  const usages: AiStockUsageItem[] = [];
  const warnings: string[] = [];
  let totalCost = 0;
  let stockCoveredCost = 0;
  let extraBuyCost = 0;

  for (const ing of bestTemplate.ingredients) {
    const matched = matchStockItem(stockItems, ing.keywords);
    const needed = roundQty(ing.perPerson * safeCount);
    const available = matched ? roundQty(matched.miktar) : 0;
    // Asla sahte birim fiyat uydurma: stokta varsa gerçek birim fiyatını al, yoksa 0 TL (Fiyat tanımsız) bırak
    const unitPrice = matched ? Math.max(0, Number(matched.birimFiyat) || 0) : 0;
    const unit = matched ? matched.birim : ing.defaultUnit;
    const sufficient = available >= needed;
    const missing = sufficient ? 0 : roundQty(needed - available);
    const lineTotal = roundMoney(needed * unitPrice);
    const coveredTotal = roundMoney(Math.min(needed, available) * unitPrice);
    const missingTotal = roundMoney(missing * unitPrice);
    const willHitLow = matched ? available - needed <= matched.kritikEsik : false;

    totalCost += lineTotal;
    stockCoveredCost += coveredTotal;
    extraBuyCost += missingTotal;

    if (!matched) {
      warnings.push(
        `${ing.displayName} veritabanındaki stokta bulunmuyor; ${needed} ${unit} tedarik edilmeli (birim fiyatı tanımlı değil).`
      );
    } else if (!sufficient) {
      warnings.push(
        `${matched.malzemeAdi} yetersiz: ${needed} ${unit} gerekiyor, stokta ${available} ${unit} var (Eksik: ${missing} ${unit}).`
      );
    } else if (willHitLow) {
      warnings.push(
        `${matched.malzemeAdi} bu öğünden sonra kritik eşiğe (${matched.kritikEsik} ${unit}) düşecek.`
      );
    }

    usages.push({
      stokId: matched?.id,
      malzemeAdi: matched?.malzemeAdi || ing.displayName,
      gerekenMiktar: needed,
      birim: unit,
      mevcutStok: available,
      birimFiyat: unitPrice,
      toplamTutar: lineTotal,
      yeterliMi: sufficient,
      eksikMiktar: missing,
      kritikAlarmaDusecekMi: willHitLow,
    });
  }

  // Stokta zaten kritik olan diğer ürünleri de uyarı listesine ekle
  for (const s of stockItems) {
    if (s.miktar <= s.kritikEsik && !warnings.some((w) => w.includes(s.malzemeAdi))) {
      warnings.push(
        `Stok Alarmı: ${s.malzemeAdi} kritik seviyenin altında (${s.miktar} ${s.birim} / Eşik: ${s.kritikEsik} ${s.birim}).`
      );
    }
  }

  const totalRounded = roundMoney(totalCost);
  const perPersonRounded = roundMoney(totalRounded / safeCount);
  const sufficientCount = usages.filter((u) => u.yeterliMi).length;

  const reasonText =
    mode === "low_stock_rescue"
      ? `Kritik stok koruma modu uygulandı: Elde kalan mevcut malzemelerle (${sufficientCount}/${usages.length} kalem stoktan karşılanıyor) ek alımı en aza indiren en ekonomik ${safeCount} kişilik menü seçildi.`
      : `Mevcut mutfak stoğunuzla en yüksek uyumu sağlayan (${sufficientCount}/${usages.length} malzeme stokta mevcut) ve ${safeCount} öğrenci için porsiyon dengesi en uygun menü önerildi.`;

  return {
    engine: "smart-local",
    ogun: mealType,
    mod: mode,
    tahminiKatilim: safeCount,
    menuBaslik: bestTemplate.title,
    yemekler: bestTemplate.dishes,
    secimNedeni: reasonText,
    tarifler: bestTemplate.recipes,
    kullanilacakStoklar: usages,
    maliyetOzeti: {
      toplamOgunGideri: totalRounded,
      kisiBasiMaliyet: perPersonRounded,
      stoktanKarsilananTutar: roundMoney(stockCoveredCost),
      ekAlimGerekenTutar: roundMoney(extraBuyCost),
    },
    stokUyarilari: warnings,
  };
}

async function tryGeminiPlan(input: MenuPlannerRequest): Promise<AiMenuPlanResult | null> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;

  const safeCount = Math.max(1, Math.round(input.attendeeCount || 20));
  const stockSummary = input.stockItems
    .map(
      (s) =>
        `- id:${s.id} | ${s.malzemeAdi} | Kategori:${s.kategori} | Mevcut:${s.miktar} ${s.birim} | KritikEsik:${s.kritikEsik} ${s.birim} | BirimFiyat:${s.birimFiyat} TL`
    )
    .join("\n");

  const prompt = `Sen bir Türk öğrenci yurdu mutfak şefi ve maliyet planlama uzmanısın.
Aşağıdaki mutfak stok listesine ve beklenen öğrenci katılım sayısına (${safeCount} kişi) göre ${
    input.mealType === "kahvalti" ? "Sabah Kahvaltısı" : "Akşam Yemeği"
  } için en mantıklı, lezzetli ve ekonomik menüyü çıkar.
Mod: ${
    input.mode === "low_stock_rescue"
      ? "KRİTİK STOK MODU - Stoktaki azalan/kalan malzemeleri önceliklendirerek dışarıdan ek alışverişi en aza indir."
      : "NORMAL PLANLAMA - Stoktaki malzemelerden en dengeli menüyü oluştur."
  }
${input.customNote ? `Yönetici Notu: ${input.customNote}` : ""}

MUTFAK STOĞU:
${stockSummary || "Stok listesi şu an boş, standart ekonomik yurt malzemeleriyle planla."}

YALNIZCA aşağıdaki JSON formatında geçerli Türkçe JSON döndür:
{
  "menuBaslik": "string",
  "yemekler": ["Yemek 1", "Yemek 2", "Yemek 3", "Yemek 4"],
  "secimNedeni": "string",
  "tarifler": [
    {
      "yemekAdi": "string",
      "hazirlikSuresi": "string",
      "malzemelerMetni": "string",
      "adimlar": ["Adım 1", "Adım 2"]
    }
  ],
  "kullanilacakStoklar": [
    {
      "stokId": "eslesen stok id veya null",
      "malzemeAdi": "string",
      "gerekenMiktar": 2.5,
      "birim": "kg",
      "birimFiyat": 70
    }
  ]
}`;

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            responseMimeType: "application/json",
            temperature: 0.4,
          },
        }),
      }
    );

    if (!res.ok) return null;
    const json = await res.json();
    const rawText = json?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) return null;

    const parsed = JSON.parse(rawText);
    if (!Array.isArray(parsed?.yemekler) || parsed.yemekler.length === 0) return null;

    const rawUsages = Array.isArray(parsed.kullanilacakStoklar) ? parsed.kullanilacakStoklar : [];
    const usages: AiStockUsageItem[] = [];
    const warnings: string[] = [];
    let totalCost = 0;
    let stockCoveredCost = 0;
    let extraBuyCost = 0;

    for (const u of rawUsages) {
      const matched =
        input.stockItems.find((s) => s.id === u.stokId) ||
        matchStockItem(input.stockItems, [String(u.malzemeAdi || "")]);
      const needed = roundQty(Math.max(0.1, Number(u.gerekenMiktar) || 1));
      const available = matched ? roundQty(matched.miktar) : 0;
      const unitPrice = matched ? Math.max(0, Number(matched.birimFiyat) || 0) : 0;
      const unit = matched ? matched.birim : String(u.birim || "kg");
      const sufficient = available >= needed;
      const missing = sufficient ? 0 : roundQty(needed - available);
      const lineTotal = roundMoney(needed * unitPrice);
      const coveredTotal = roundMoney(Math.min(needed, available) * unitPrice);
      const missingTotal = roundMoney(missing * unitPrice);
      const willHitLow = matched ? available - needed <= matched.kritikEsik : false;

      totalCost += lineTotal;
      stockCoveredCost += coveredTotal;
      extraBuyCost += missingTotal;

      if (!matched) {
        warnings.push(`${u.malzemeAdi} stokta kayıtlı değil; ${needed} ${unit} tedarik edilmeli.`);
      } else if (!sufficient) {
        warnings.push(`${matched.malzemeAdi} yetersiz (${needed} ${unit} gerekir, mevcut ${available} ${unit}).`);
      } else if (willHitLow) {
        warnings.push(`${matched.malzemeAdi} bu menüden sonra kritik eşiğe düşecek.`);
      }

      usages.push({
        stokId: matched?.id,
        malzemeAdi: matched?.malzemeAdi || String(u.malzemeAdi),
        gerekenMiktar: needed,
        birim: unit,
        mevcutStok: available,
        birimFiyat: unitPrice,
        toplamTutar: lineTotal,
        yeterliMi: sufficient,
        eksikMiktar: missing,
        kritikAlarmaDusecekMi: willHitLow,
      });
    }

    const totalRounded = roundMoney(totalCost);
    return {
      engine: "gemini",
      ogun: input.mealType,
      mod: input.mode,
      tahminiKatilim: safeCount,
      menuBaslik: String(parsed.menuBaslik || "Yapay Zeka Menü Önerisi"),
      yemekler: parsed.yemekler.map((x: unknown) => String(x)),
      secimNedeni: String(parsed.secimNedeni || "Stok ve katılım sayısına göre yapay zeka tarafından optimize edildi."),
      tarifler: Array.isArray(parsed.tarifler) ? parsed.tarifler : [],
      kullanilacakStoklar: usages,
      maliyetOzeti: {
        toplamOgunGideri: totalRounded,
        kisiBasiMaliyet: roundMoney(totalRounded / safeCount),
        stoktanKarsilananTutar: roundMoney(stockCoveredCost),
        ekAlimGerekenTutar: roundMoney(extraBuyCost),
      },
      stokUyarilari: warnings,
    };
  } catch {
    return null;
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuth(req, ["yonetici", "superadmin"]);
    if (!auth.ok) {
      return auth.response;
    }

    const now = Date.now();
    const rateKey = `${auth.session.identifier || getClientIp(req)}`;
    const rateEntry = aiPlannerRateMap.get(rateKey);
    if (rateEntry && now < rateEntry.resetAt) {
      if (rateEntry.count >= AI_PLANNER_MAX_REQ) {
        return NextResponse.json(
          { ok: false, error: "Çok fazla planlama isteği gönderildi. Lütfen kısa süre sonra tekrar deneyiniz." },
          { status: 429 }
        );
      }
      rateEntry.count += 1;
    } else {
      aiPlannerRateMap.set(rateKey, { count: 1, resetAt: now + AI_PLANNER_WINDOW_MS });
    }

    const body = (await req.json()) as MenuPlannerRequest;
    const stockItems = Array.isArray(body?.stockItems) ? body.stockItems.slice(0, 150) : [];
    const activeStockItems = stockItems.filter((item) => Number(item?.miktar) > 0);
    if (activeStockItems.length === 0) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Mutfak stoğunuzda aktif ürün bulunmuyor. Gerçek stok verilerinize göre menü ve maliyet hesaplanabilmesi için lütfen önce Mutfak Stok Envanteri bölümünden malzeme ekleyin.",
        },
        { status: 400 }
      );
    }

    const attendeeCount = Math.min(2000, Math.max(1, Number(body?.attendeeCount) || 20));
    const mealType = body?.mealType === "kahvalti" ? "kahvalti" : "aksam";
    const mode = body?.mode === "low_stock_rescue" ? "low_stock_rescue" : "normal";
    const customNote =
      typeof body?.customNote === "string" ? body.customNote.trim().slice(0, 400) : undefined;

    const normalizedInput: MenuPlannerRequest = {
      stockItems,
      attendeeCount,
      mealType,
      mode,
      customNote,
    };

    const geminiResult = await tryGeminiPlan(normalizedInput);
    const result = geminiResult || buildSmartLocalMenuPlan(normalizedInput);

    return NextResponse.json({ ok: true, plan: result });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Yapay zeka menü planlayıcı hatası";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
