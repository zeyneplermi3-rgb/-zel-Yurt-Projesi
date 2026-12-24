import { NextRequest, NextResponse } from "next/server";
import { getClientIp, requireAuth } from "../../../../lib/serverAuth";

const AI_CALORIES_WINDOW_MS = 60 * 1000;
const AI_CALORIES_MAX_REQ = 40;
const aiCaloriesRateMap = new Map<string, { count: number; resetAt: number }>();

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface CalorieRequest {
  kahvalti?: string;
  aksam?: string;
}

interface MealCalorieItem {
  name: string;
  kcal: number;
}

interface MealCalorieEstimate {
  totalKcal: number;
  label: string;
  items: MealCalorieItem[];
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
    .replace(/\s+/g, " ")
    .trim();
}

const TURKISH_FOOD_KCAL_RULES: Array<{ keywords: string[]; kcal: number }> = [
  // Çorbalar
  { keywords: ["mercimek corb", "ezogelin", "tarhana", "domates corb", "yayla corb", "sehriye corb", "tavuk suyu", "corba"], kcal: 165 },
  { keywords: ["iskembe", "kelle paca"], kcal: 260 },

  // Ana Yemekler (Et / Tavuk / Balık / Bakliyat / Sebze)
  { keywords: ["iskender", "kebap", "doner", "tantuni", "kofte", "adana", "urfa"], kcal: 460 },
  { keywords: ["karniyarik", "hunkar begendi", "tas kebabi", "orman kebabi", "et sote", "kavurma", "guvec"], kcal: 390 },
  { keywords: ["tavuk sote", "tavuk haslama", "tavuk izgara", "tavuk schnitzel", "snitzel", "baget", "pilic", "tavuk"], kcal: 320 },
  { keywords: ["balik", "hamsi", "somon", "levrek", "cupra", "ton balig"], kcal: 310 },
  { keywords: ["kuru fasulye", "nohut", "barbunya", "yesil mercimek"], kcal: 330 },
  { keywords: ["kiymali ispanak", "kiymali kabak", "kiymali fasulye", "musakka", "dolma", "sarma"], kcal: 290 },
  { keywords: ["ispanak", "pirasa", "kabak", "taze fasulye", "bezelye", "turlu", "karnabahar", "brokoli"], kcal: 210 },
  { keywords: ["manti", "lahmacun", "pide", "pizza", "hamburger"], kcal: 480 },

  // Pilav, Makarna, Börek
  { keywords: ["pirinc pilav", "ic pilav", "pilav"], kcal: 280 },
  { keywords: ["bulgur pilav", "bulgur"], kcal: 245 },
  { keywords: ["kiymali makarna", "soslu makarna", "eriste", "makarna", "spagetti"], kcal: 320 },
  { keywords: ["borek", "su boregi", "sigara boregi", "pogaca", "acma", "simit", "gozleme"], kcal: 295 },
  { keywords: ["patates kizartma", "kizartma"], kcal: 310 },
  { keywords: ["pure", "patates"], kcal: 210 },

  // Yan Ürünler, Salata, Yoğurt, Tatlı
  { keywords: ["cacik", "yogurt"], kcal: 110 },
  { keywords: ["ayran"], kcal: 75 },
  { keywords: ["salata", "coban", "mevsim", "marul", "tursu"], kcal: 70 },
  { keywords: ["komposto", "hosaf", "meyve suyu", "limonata"], kcal: 120 },
  { keywords: ["baklava", "kadayif", "kunefe", "tulumba", "revani", "sekerpare"], kcal: 360 },
  { keywords: ["sutlac", "kazandibi", "muhallebi", "puding", "helva", "tatli"], kcal: 250 },
  { keywords: ["meyve", "elma", "muz", "mandalina", "portakal"], kcal: 85 },
  { keywords: ["ekmek"], kcal: 120 },

  // Kahvaltılıklar
  { keywords: ["menemen", "omlet", "sahanda yumurta", "sucuklu yumurta"], kcal: 260 },
  { keywords: ["haslanmis yumurta", "yumurta"], kcal: 85 },
  { keywords: ["sucuk", "salam", "sosis", "kavurmali"], kcal: 185 },
  { keywords: ["beyaz peynir", "kasar", "tulum", "peynir"], kcal: 125 },
  { keywords: ["siyah zeytin", "yesil zeytin", "zeytin"], kcal: 65 },
  { keywords: ["bal", "kaymak", "recel", "nutella", "cikolata", "tahin", "pekmez"], kcal: 145 },
  { keywords: ["tereyag", "tereyagi"], kcal: 110 },
  { keywords: ["domates", "salatalik", "biber", "sogus"], kcal: 35 },
  { keywords: ["tost"], kcal: 310 },
  { keywords: ["gevrek", "musli", "yulaf", "sut"], kcal: 170 },
  { keywords: ["cay", "bitki cayi"], kcal: 5 },
];

function splitDishLines(menuText: string): string[] {
  return (menuText || "")
    .split(/\r?\n|,|;|\+/)
    .map((s) => s.replace(/^[-*•\d.)\s]+/, "").trim())
    .filter(Boolean);
}

function estimateLocalMealCalories(menuText: string, mealType: "kahvalti" | "aksam"): MealCalorieEstimate {
  const lines = splitDishLines(menuText);
  if (lines.length === 0) {
    return { totalKcal: 0, label: "", items: [] };
  }

  const items: MealCalorieItem[] = lines.map((line) => {
    const norm = normalizeTr(line);

    // Eğer kullanıcı zaten parantez içinde kcal yazdıysa doğrudan onu al
    const explicitMatch = norm.match(/(\d{2,4})\s*k?cal/);
    if (explicitMatch) {
      return { name: line, kcal: parseInt(explicitMatch[1], 10) };
    }

    // Eşleşen tüm kalemleri kontrol et (ör. "Tavuk Sote / Pilav" birden fazla yemek içerebilir)
    const parts = norm.split(/\s*(?:\/|&|\bve\b|\bveya\b)\s*/).filter(Boolean);
    let lineKcal = 0;

    for (const part of parts) {
      let matchedKcal = 0;
      for (const rule of TURKISH_FOOD_KCAL_RULES) {
        if (rule.keywords.some((kw) => part.includes(kw))) {
          matchedKcal = rule.kcal;
          break;
        }
      }
      if (matchedKcal === 0) {
        matchedKcal = mealType === "kahvalti" ? 115 : 220;
      }
      lineKcal += matchedKcal;
    }

    return { name: line, kcal: Math.max(10, Math.round(lineKcal)) };
  });

  const totalKcal = items.reduce((sum, item) => sum + item.kcal, 0);
  return {
    totalKcal,
    label: totalKcal > 0 ? `${totalKcal} kcal` : "",
    items,
  };
}

async function tryGeminiCalories(
  kahvalti: string,
  aksam: string
): Promise<{ kahvalti?: MealCalorieEstimate; aksam?: MealCalorieEstimate; engine: "gemini" } | null> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  if (!kahvalti.trim() && !aksam.trim()) return null;

  const prompt = `Sen bir Türk beslenme ve diyet uzmanısın. Aşağıdaki öğrenci yurdu günlük yemek menüsündeki her bir kalem için 1 standart yurt porsiyonunun tahmini kalorisini (kcal) hesapla.

Kahvaltı Menüsü:
${kahvalti.trim() || "(Boş)"}

Akşam Yemeği Menüsü:
${aksam.trim() || "(Boş)"}

YALNIZCA aşağıdaki JSON formatında geçerli yanıt döndür:
{
  "kahvaltiItems": [{ "name": "string", "kcal": 120 }],
  "aksamItems": [{ "name": "string", "kcal": 250 }]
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
            temperature: 0.2,
          },
        }),
      }
    );

    if (!res.ok) return null;
    const json = await res.json();
    const rawText = json?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) return null;

    const parsed = JSON.parse(rawText);
    const toEstimate = (rawArr: unknown, fallbackText: string, mealType: "kahvalti" | "aksam"): MealCalorieEstimate => {
      if (!fallbackText.trim()) return { totalKcal: 0, label: "", items: [] };
      if (!Array.isArray(rawArr) || rawArr.length === 0) {
        return estimateLocalMealCalories(fallbackText, mealType);
      }
      const items: MealCalorieItem[] = rawArr
        .map((it: { name?: unknown; kcal?: unknown }) => ({
          name: String(it?.name || "").trim(),
          kcal: Math.max(0, Math.round(Number(it?.kcal) || 0)),
        }))
        .filter((it) => it.name && it.kcal > 0);
      if (items.length === 0) {
        return estimateLocalMealCalories(fallbackText, mealType);
      }
      const totalKcal = items.reduce((s, x) => s + x.kcal, 0);
      return { totalKcal, label: `${totalKcal} kcal`, items };
    };

    return {
      engine: "gemini",
      kahvalti: toEstimate(parsed.kahvaltiItems, kahvalti, "kahvalti"),
      aksam: toEstimate(parsed.aksamItems, aksam, "aksam"),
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
    const rateEntry = aiCaloriesRateMap.get(rateKey);
    if (rateEntry && now < rateEntry.resetAt) {
      if (rateEntry.count >= AI_CALORIES_MAX_REQ) {
        return NextResponse.json(
          { ok: false, error: "Çok fazla kalori hesaplama isteği gönderildi. Lütfen kısa süre sonra tekrar deneyiniz." },
          { status: 429 }
        );
      }
      rateEntry.count += 1;
    } else {
      aiCaloriesRateMap.set(rateKey, { count: 1, resetAt: now + AI_CALORIES_WINDOW_MS });
    }

    const body = (await req.json()) as CalorieRequest;
    const kahvalti = typeof body?.kahvalti === "string" ? body.kahvalti.slice(0, 2000) : "";
    const aksam = typeof body?.aksam === "string" ? body.aksam.slice(0, 2000) : "";

    const geminiResult = await tryGeminiCalories(kahvalti, aksam);
    if (geminiResult) {
      return NextResponse.json({
        ok: true,
        engine: geminiResult.engine,
        kahvalti: geminiResult.kahvalti,
        aksam: geminiResult.aksam,
      });
    }

    return NextResponse.json({
      ok: true,
      engine: "local_estimator",
      kahvalti: estimateLocalMealCalories(kahvalti, "kahvalti"),
      aksam: estimateLocalMealCalories(aksam, "aksam"),
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Kalori hesaplama hatası";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
