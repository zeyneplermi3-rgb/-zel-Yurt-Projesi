import { StockCategory, StockUnit } from "../types";

export interface DefaultKitchenStockTemplateItem {
  malzemeAdi: string;
  kategori: StockCategory;
  miktar: number;
  birim: StockUnit;
  kritikEsik: number;
  birimFiyat: number;
}

export const DEFAULT_KITCHEN_STOCK_ITEMS: DefaultKitchenStockTemplateItem[] = [
  // Bakliyat & Tahıl
  { malzemeAdi: "Pirinç", kategori: "Bakliyat & Tahıl", miktar: 25, birim: "kg", kritikEsik: 5, birimFiyat: 65 },
  { malzemeAdi: "Bulgur", kategori: "Bakliyat & Tahıl", miktar: 20, birim: "kg", kritikEsik: 5, birimFiyat: 32 },
  { malzemeAdi: "Makarna", kategori: "Bakliyat & Tahıl", miktar: 25, birim: "kg", kritikEsik: 5, birimFiyat: 35 },
  { malzemeAdi: "Kırmızı Mercimek", kategori: "Bakliyat & Tahıl", miktar: 15, birim: "kg", kritikEsik: 4, birimFiyat: 50 },
  { malzemeAdi: "Yeşil Mercimek", kategori: "Bakliyat & Tahıl", miktar: 10, birim: "kg", kritikEsik: 3, birimFiyat: 68 },
  { malzemeAdi: "Kuru Fasulye", kategori: "Bakliyat & Tahıl", miktar: 15, birim: "kg", kritikEsik: 4, birimFiyat: 95 },
  { malzemeAdi: "Nohut", kategori: "Bakliyat & Tahıl", miktar: 15, birim: "kg", kritikEsik: 4, birimFiyat: 85 },
  { malzemeAdi: "Un", kategori: "Bakliyat & Tahıl", miktar: 25, birim: "kg", kritikEsik: 5, birimFiyat: 28 },
  { malzemeAdi: "Tarhana", kategori: "Bakliyat & Tahıl", miktar: 6, birim: "kg", kritikEsik: 2, birimFiyat: 140 },
  { malzemeAdi: "Tel Şehriye", kategori: "Bakliyat & Tahıl", miktar: 8, birim: "kg", kritikEsik: 2, birimFiyat: 40 },
  { malzemeAdi: "İrmik", kategori: "Bakliyat & Tahıl", miktar: 5, birim: "kg", kritikEsik: 2, birimFiyat: 42 },
  { malzemeAdi: "Ekmek", kategori: "Bakliyat & Tahıl", miktar: 120, birim: "adet", kritikEsik: 30, birimFiyat: 10 },

  // Et & Tavuk
  { malzemeAdi: "Tavuk Göğsü", kategori: "Et & Tavuk", miktar: 25, birim: "kg", kritikEsik: 6, birimFiyat: 165 },
  { malzemeAdi: "Tavuk But", kategori: "Et & Tavuk", miktar: 20, birim: "kg", kritikEsik: 5, birimFiyat: 135 },
  { malzemeAdi: "Dana Kıyma", kategori: "Et & Tavuk", miktar: 15, birim: "kg", kritikEsik: 4, birimFiyat: 460 },
  { malzemeAdi: "Dana Kuşbaşı", kategori: "Et & Tavuk", miktar: 12, birim: "kg", kritikEsik: 3, birimFiyat: 490 },
  { malzemeAdi: "Sucuk", kategori: "Et & Tavuk", miktar: 6, birim: "kg", kritikEsik: 2, birimFiyat: 420 },

  // Sebze & Meyve
  { malzemeAdi: "Patates", kategori: "Sebze & Meyve", miktar: 40, birim: "kg", kritikEsik: 10, birimFiyat: 22 },
  { malzemeAdi: "Kuru Soğan", kategori: "Sebze & Meyve", miktar: 30, birim: "kg", kritikEsik: 8, birimFiyat: 20 },
  { malzemeAdi: "Domates", kategori: "Sebze & Meyve", miktar: 25, birim: "kg", kritikEsik: 6, birimFiyat: 38 },
  { malzemeAdi: "Salatalık", kategori: "Sebze & Meyve", miktar: 20, birim: "kg", kritikEsik: 5, birimFiyat: 35 },
  { malzemeAdi: "Yeşil Biber", kategori: "Sebze & Meyve", miktar: 10, birim: "kg", kritikEsik: 3, birimFiyat: 45 },
  { malzemeAdi: "Havuç", kategori: "Sebze & Meyve", miktar: 12, birim: "kg", kritikEsik: 3, birimFiyat: 25 },
  { malzemeAdi: "Ispanak", kategori: "Sebze & Meyve", miktar: 12, birim: "kg", kritikEsik: 3, birimFiyat: 45 },
  { malzemeAdi: "Patlıcan", kategori: "Sebze & Meyve", miktar: 12, birim: "kg", kritikEsik: 3, birimFiyat: 42 },
  { malzemeAdi: "Kabak", kategori: "Sebze & Meyve", miktar: 12, birim: "kg", kritikEsik: 3, birimFiyat: 38 },
  { malzemeAdi: "Sarımsak", kategori: "Sebze & Meyve", miktar: 3, birim: "kg", kritikEsik: 1, birimFiyat: 140 },
  { malzemeAdi: "Limon", kategori: "Sebze & Meyve", miktar: 8, birim: "kg", kritikEsik: 2, birimFiyat: 40 },
  { malzemeAdi: "Mevsim Meyvesi", kategori: "Sebze & Meyve", miktar: 25, birim: "kg", kritikEsik: 6, birimFiyat: 35 },

  // Süt & Kahvaltılık
  { malzemeAdi: "Yumurta", kategori: "Süt & Kahvaltılık", miktar: 300, birim: "adet", kritikEsik: 60, birimFiyat: 5.5 },
  { malzemeAdi: "Yoğurt", kategori: "Süt & Kahvaltılık", miktar: 25, birim: "kg", kritikEsik: 6, birimFiyat: 48 },
  { malzemeAdi: "Beyaz Peynir", kategori: "Süt & Kahvaltılık", miktar: 15, birim: "kg", kritikEsik: 4, birimFiyat: 240 },
  { malzemeAdi: "Kaşar Peyniri", kategori: "Süt & Kahvaltılık", miktar: 10, birim: "kg", kritikEsik: 3, birimFiyat: 290 },
  { malzemeAdi: "Süt", kategori: "Süt & Kahvaltılık", miktar: 30, birim: "lt", kritikEsik: 8, birimFiyat: 34 },
  { malzemeAdi: "Siyah Zeytin", kategori: "Süt & Kahvaltılık", miktar: 10, birim: "kg", kritikEsik: 3, birimFiyat: 190 },
  { malzemeAdi: "Yeşil Zeytin", kategori: "Süt & Kahvaltılık", miktar: 8, birim: "kg", kritikEsik: 2, birimFiyat: 185 },
  { malzemeAdi: "Tereyağı", kategori: "Süt & Kahvaltılık", miktar: 8, birim: "kg", kritikEsik: 2, birimFiyat: 320 },
  { malzemeAdi: "Reçel", kategori: "Süt & Kahvaltılık", miktar: 8, birim: "kg", kritikEsik: 2, birimFiyat: 160 },
  { malzemeAdi: "Bal", kategori: "Süt & Kahvaltılık", miktar: 5, birim: "kg", kritikEsik: 1.5, birimFiyat: 260 },
  { malzemeAdi: "Tahin Helvası", kategori: "Süt & Kahvaltılık", miktar: 6, birim: "kg", kritikEsik: 2, birimFiyat: 175 },

  // Yağ & Sos
  { malzemeAdi: "Ayçiçek Sıvı Yağ", kategori: "Yağ & Sos", miktar: 30, birim: "lt", kritikEsik: 8, birimFiyat: 72 },
  { malzemeAdi: "Zeytinyağı", kategori: "Yağ & Sos", miktar: 10, birim: "lt", kritikEsik: 3, birimFiyat: 245 },
  { malzemeAdi: "Domates Salçası", kategori: "Yağ & Sos", miktar: 15, birim: "kg", kritikEsik: 4, birimFiyat: 85 },
  { malzemeAdi: "Biber Salçası", kategori: "Yağ & Sos", miktar: 6, birim: "kg", kritikEsik: 2, birimFiyat: 110 },

  // Diğer
  { malzemeAdi: "Siyah Çay", kategori: "Diğer", miktar: 8, birim: "kg", kritikEsik: 2, birimFiyat: 210 },
  { malzemeAdi: "Toz Şeker", kategori: "Diğer", miktar: 15, birim: "kg", kritikEsik: 4, birimFiyat: 42 },
  { malzemeAdi: "Sofra Tuzu", kategori: "Diğer", miktar: 8, birim: "kg", kritikEsik: 2, birimFiyat: 18 },
  { malzemeAdi: "Karabiber", kategori: "Diğer", miktar: 2, birim: "kg", kritikEsik: 0.5, birimFiyat: 280 },
  { malzemeAdi: "Kuru Nane & Kekik", kategori: "Diğer", miktar: 2, birim: "kg", kritikEsik: 0.5, birimFiyat: 220 },
  { malzemeAdi: "Pul Biber", kategori: "Diğer", miktar: 3, birim: "kg", kritikEsik: 1, birimFiyat: 195 },
  { malzemeAdi: "Turşu", kategori: "Diğer", miktar: 10, birim: "kg", kritikEsik: 3, birimFiyat: 65 },
];
