export type Role = "superadmin" | "yonetici" | "ogrenci";

export interface CurrentUser {
  role: Role;
  name: string;
  details: string;
  selectedYurtId?: string;
  selectedYurtName?: string;
  rememberMe?: boolean;
  loginAt?: number;
  sessionToken?: string;
}

export interface Yurt {
  id: string;
  ad: string;
  sehir: string;
  ilce: string;
  adres?: string;
  kapasite: number;
  mevcutOgrenci: number;
  yetkiliAd: string;
  yetkiliTel: string;
  yetkiliEposta: string;
  durum: "aktif" | "askida" | "deneme";
  yurtTuru: string;
  kayitTarihi: string;
  admin_kullanici_adi?: string;
  admin_sifre?: string;
  geciciSifreMi?: boolean;
  geciciSifreSonKullanma?: string | null;
}

export interface Student {
  id: string;
  adSoyad: string;
  kullaniciAdi?: string;
  telefon?: string;
  eposta?: string;
  sifre?: string;
  geciciSifreMi?: boolean;
  geciciSifreSonKullanma?: string | null;
  odaNo: string;
  yatakNo: string;
  veliAd?: string;
  veliTel?: string;
  kayitTarihi?: string;
  yurtId?: string;
}

export interface Room {
  id: string;
  odaNo: string;
  blok: string;
  kat: number;
  kapasite: number;
  doluYatak: number;
  odaTipi: string;
  durum: "Aktif" | "Bakımda";
  yurtId?: string;
}

export interface MaintenanceTicket {
  id: string;
  odaNo: string;
  baslik: string;
  kategori: "Tesisat" | "Elektrik" | "İnternet" | "Mobilya" | "Diğer";
  oncelik: "Düşük" | "Orta" | "Acil";
  durum: "Açık" | "İnceleniyor" | "Çözüldü";
  bildiren: string;
  tarih: string;
  yurtId?: string;
  memnuniyet?: "evet" | "hayir";
}

export interface Announcement {
  id: string;
  baslik: string;
  icerik: string;
  oncelik: "Normal" | "Önemli" | "Acil";
  tarih: string;
  yurtId?: string;
}

export interface LaundrySlot {
  id: string;
  ogrenciAd: string;
  odaNo: string;
  makineNo: string;
  tarih: string; // YYYY-MM-DD
  saatAraligi: string;
  program: "Renkli & Karışık" | "Beyazlar & Pamuklu" | "Hızlı Yıkama (30 dk)" | "Kurutma & Havalandırma";
  durum: "Yıkanıyor" | "Sırada" | "Tamamlandı" | "İptal";
  not?: string;
  yurtId?: string;
}

export interface LaundryMachine {
  id: string;
  name: string;
  tip: string;
  tur: "yikama" | "kurutma";
  kapasiteKg?: number;
  yurtId?: string;
}

export interface MealAttendanceRecord {
  id: string;
  studentKey: string;
  studentName: string;
  date: string; // YYYY-MM-DD
  status: "var" | "yok";
  updatedAt: string;
}

export interface MealRatingRecord {
  id: string;
  studentName: string;
  odaNo?: string;
  rating: number; // 1 to 5
  comment: string;
  date: string; // YYYY-MM-DD
  createdAt: string;
  yurtId?: string;
}
