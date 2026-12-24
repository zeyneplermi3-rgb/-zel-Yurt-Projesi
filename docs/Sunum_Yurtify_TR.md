# Yurtify - Yurt Yönetim & Öğrenci Bilgi Sistemi
**SENG211 Software Project Management • Final Proje Sunumu (Türkçe)**

- **Proje Adı:** Yurtify (Dormitory Management System and Student Portal - DMS)
- **Proje Yöneticisi:** Zeynep Lermi
- **Proje Ekibi:** Zeynep Lermi, Anna Demkiv (AYBÜ Yazılım Mühendisliği)
- **Müşteri / Sponsor:** Özel Ankara Karahan Yükseköğrenim Kız Öğrenci Yurdu (Yurt Müdürü: Aybüke Karahan — Resmi İmza Tarihi: 10.11.2026)
- **Canlı Sistem Adresi:** https://www.yurtify.com.tr
- **Sunum Dili:** Türkçe (Teslim edilen proje dokümantasyonu İngilizcedir)

> **Sunum Kuralı Hatırlatması:** Her grup üyesi kendi konusunu bölünmeden tek parça halinde sunar; kaynak kod akışı, müşteri geri bildirimleri ve teknik kararlar gerekçeleriyle açıklanır.

---

## SLAYT 1: Projenin Doğuş Hikayesi & Problem Tanımı (Konuşmacı: Zeynep Lermi)

### Fikir Nasıl Ortaya Çıktı? (Brainstorming & Saha Araştırması)
- **İlk 12 Gün (Saha Ziyaretleri):** Diş klinikleri, güzellik merkezleri, dil kursları ve bir hukuk bürosuyla görüşüldü; hukuk bürosu bütçe ayırmadığı için fikir elendi. Ardından **Tuğrul Bey** ile yapılan görüşmede gelen **2D'den 3D'ye görüntü dönüştürme yazılımı** fikri 2 kişilik lisans ekibi için yüksek riskli/kapsam dışı görülerek bilinçli olarak elendi.
- **Kıvılcım Anı:** Kendi yurdumuzda çarşaf değişimi için yarım saat kağıt defter sırası beklerken *"Bunun dijital, hızlı bir sistemi olmalı"* fikri doğdu. Anna Demkiv'in özel yurtta yaşadığı gerçek sorunlarla (yemek listesi belirsizliği, çamaşırhane kuyruğu, sözlü arıza takipsizliği) birleşerek **Yurtify** fikrine dönüştü ve **Aybüke Karahan** ile doğrulandı.

### Çözülen Temel Problemler & Anket Bulguları
6 öğrenci + 2 personel mülakatı ve yurt sakinleri anketine göre:
- Katılımcıların **%68.4'ü** çamaşırhaneye inip tüm makineleri dolu görmekten şikayetçi; **%92.1'i** doluluğu uzaktan görmek, **%89.5'i** çamaşır bitince bildirim almak istiyor.
- **%92.2'si** günlük menü yayınlandığında bildirim, **%86.9'u** su/elektrik kesintisi ve arıza duyurusu bildirimi talep ediyor.
- **%84.2'si** bu web uygulamasının yurt yaşamını ciddi ölçüde kolaylaştıracağını belirtti.

---

## SLAYT 2: Kullanılan Uygulamalar, Teknolojiler ve Araçlar (Konuşmacı: Zeynep Lermi)

| Katman | Teknoloji / Araç | Projede Kullanım Amacı |
| :--- | :--- | :--- |
| **Frontend & Framework** | Next.js 16.4.6 (App Router), React 19.3, TypeScript 5 | Mobil öncelikli, hızlı, sunucu destekli tam yığın web uygulaması |
| **Arayüz & Tasarım** | Tailwind CSS 4 | Karanlık/Aydınlık tema, responsive kartlar, minimum 44x44px dokunmatik butonlar |
| **Veritabanı & Güvenlik** | Supabase (PostgreSQL + RLS) | `yurt_id` bazlı çoklu-yurt izolasyonu ve `service_role` sunucu erişimi |
| **Anlık Bildirim** | Firebase Cloud Messaging (FCM Web + Admin SDK) | Uygulama kapalıyken bile telefona düşen yemek, duyuru ve çamaşırhane bildirimleri |
| **Yapay Zeka & Akıllı Motor** | Gemini API + Akıllı Yerel Mutfak & Kalori Motoru | Gerçek stokla uyumlu menü/tarif önerisi, katılım sayısına göre gider ve kalori tahmini |
| **Otomasyon (Cron)** | GitHub Actions (`laundry-cron.yml`) | 5 dakikada bir çamaşır sırası kontrolü ve otomatik hatırlatma bildirimi |
| **İzleme & Analitik** | Google Analytics 4 (`G-97S16X4ECZ`) + Aktivite Günlüğü | Süper Admin panelinde gerçek zamanlı kullanım ve aktiflik kanıtı |
| **E-posta & Sıfırlama** | Nodemailer + Crypto CSPRNG | Süreli geçici şifre üretimi ve e-posta bildirim altyapısı |
| **Yayın & Sürüm Kontrol** | Vercel (`www.yurtify.com.tr`), Git & GitHub | Sürekli entegrasyon ve canlı barındırma |
| **Güvenlik Testi** | OWASP Top 10 (A01) + Otomatik Doğrulama Paketi | API yetkilendirme, `HttpOnly` çerez ve Supabase RLS (`HTTP 401`) testleri |

---

## SLAYT 3: Sürüm Evrimi (Önceki Sıkıntılar vs. Sonraki Hali) (Konuşmacı: Anna Demkiv)

| Sürüm | Önceki Sıkıntı | Yapılan Güncelleme (Sonraki Hali) |
| :--- | :--- | :--- |
| **v1.0 (İlk Prototip)** | Sabit örnek veriler tarayıcı `localStorage` içindeydi; telefonlar ve cihazlar arası senkronizasyon yoktu. | Tüm veriler Supabase PostgreSQL veritabanına taşındı; sahte başlangıç kayıtları silindi. |
| **v1.5 (Mobil & Menü UI)** | Telefonda menü butonları çift görünüyordu (`hem üstte hem altta`), yemek yazıları okunaksızdı ve prototip testinde fontların küçüklüğü eleştirildi. | Mobil alt gezinme çubuğu tekilleştirildi, tipografi ve Koyu/Açık mod kontrastı büyütüldü. |
| **v2.0 (Anlık Bildirim & Cron)** | Anketin %89.5–%92.2 oranında istediği yemek, kesinti ve çamaşır bitiş bildirimleri site kapalıyken ulaşmıyordu. | Firebase FCM + Service Worker + 5 dakikalık GitHub Actions cron otomasyonu kuruldu. |
| **v2.5 (Yemekhane & AI Stok)** | Menüye göre maliyet ve porsiyon hesabı elle yapılıyordu; stok boşken bile AI sahte fiyat uyduruyordu. | Gerçek veritabanı stoğuna bağlı AI menü/tarif/gider planlayıcı, stok alarmı, kalori hesaplama ve **Kapat/Aç** kontrolleri eklendi; boş stokta HTTP 400 uyarısı zorunlu kılındı. |
| **v3.0 (Güvenlik & İyileştirme)** | Doğrudan `Anon Key` tablo sorguları açıktı, şifreler istemcide kontrol ediliyordu; duyuru düzenlenemiyor, yeni çamaşır sırası iptal edilemiyordu ve "Beni Hatırla" çıkınca sıfırlanıyordu. | OWASP A01 açıkları tamamen kapatıldı (`HttpOnly` HMAC çerez, `/api/portal/*`, Supabase RLS `HTTP 401`); duyuru düzenleme, çamaşır iptali + yedekten yükseltme ve 30 günlük "Beni Hatırla" düzeltildi. |

---

## SLAYT 4: Görev Dağılımı (Konuşmacı: Anna Demkiv)

Resmi **Stakeholder Analysis & Task Distribution** dokümanıyla birebir uyumlu görev dağılımı:

| Ekip Üyesi | Resmi Rol ve Sorumluluk Alanları |
| :--- | :--- |
| **Zeynep Lermi** *(Proje Yöneticisi)* | Proje yönetimi, zaman planı ve paydaş koordinasyonu (`Aybüke Karahan`); Günlük Yemek Menüsü modülü (kalori, katılım, yapay zeka stok/maliyet planlayıcı), Arıza Talep & Takip modülü, Ayarlar modülü, sunucu API katmanı ve Vercel canlı dağıtımı. |
| **Anna Demkiv** *(Geliştirici & Analist)* | Rol tabanlı giriş ekranı (Öğrenci, Yurt Müdürü, Beni Hatırla), Çamaşırhane sıra/randevu ve yedek kuyruk modülü, Güvenlik kontrolleri (OWASP A01 testleri ve doğrulama), Geçmiş Menüler paneli, öğrenci anketleri ve arayüz analizi. |

---

## SLAYT 5: Proje Takvimi - Hangi Hafta Neyi Tasarladık? (Konuşmacı: Anna Demkiv)

Resmi proje takvimi (**30.09.2026 – 21.12.2026**, Sponsor İmza Tarihi: **10.11.2026**):

| Tarih Aralığı | Yapılan Çalışmalar ve Tasarımlar | Kilometre Taşı |
| :--- | :--- | :--- |
| **30.09 – 12.10.2026** | Ekip kurulumu, saha görüşmeleri ve müşteri (**Özel Karahan Kız Öğrenci Yurdu**) ile ilk kapsam anlaşması. | Ekip Seçimi & Müşteri Bağlantısı |
| **17.10 – 26.10.2026** | Mülakatlar (6 öğrenci + 2 personel), anket analizi, arayüz analizi ve mobil Aydınlık/Karanlık prototip tasarımı. | Analiz & Prototip Tasarımı |
| **27.10 – 17.11.2026** | Charter imzası (`10.11.2026`), Supabase çoklu-yurt veritabanı, giriş ekranı, yemek/duyuru/arıza/çamaşırhane modüllerinin kodlanması. | Çekirdek Backend & MVP |
| **18.11 – 30.11.2026** | Prototip kullanıcı testleri (6 öğrenci + 1 yönetici), hata giderme, Firebase FCM bildirimler ve GA4 entegrasyonu. | Sistem Testi & UAT |
| **01.12 – 24.12.2026** | `www.yurtify.com.tr` canlı yayını, AI mutfak stok/maliyet planlayıcı, OWASP A01 güvenlik sertleştirmesi (6/6 `GEÇTİ`), duyuru düzenleme ve "Beni Hatırla" düzeltmeleri. | Proje Teslimi & Güvenlik Kapanışı |

---

## SLAYT 6: Projemiz Nasıl Kullanılıyor? (Ekran Akışları & Görseller) (Konuşmacı: Anna Demkiv)

*(Sunum slaytlarında `screenshots/` klasöründeki arayüz görselleri ve canlı `https://www.yurtify.com.tr` ekranları gösterilecektir.)*

1. **Giriş Ekranı (`screenshots/screenshot_3.png` Koyu / `screenshot_4.png` Açık Mod):** Öğrenci ve Yurt Müdürü sekmeleri, `HttpOnly` güvenli oturum, "Beni Hatırla" (30 gün) ve "Şifremi Unuttum". Süper Admin yalnızca `?role=superadmin` ile açılır.
2. **Öğrenci Ana Sayfası (`screenshot_5.png` / `screenshot_6.png`):** Kahvaltı ve akşam menüsü, servis saatleri, tahmini kaloriler, "Varım/Yokum" yemek katılım bildirimi, 1–5 yıldız menü puanlama ve yurt duyuruları.
3. **Öğrenci Çamaşırhane (`screenshot_7.png` / `screenshot_8.png`):** Makine doluluk özeti (çalışan vs. müsait), tarih/saat seçimi, çakışma durumunda **Yedek Sıra (#1, #2)** ve iptal halinde #1'in otomatik asil sıraya yükseltilmesi.
4. **Öğrenci Arıza Takibi (`screenshot_9.png` / `screenshot_10.png`):** Oda gizliliğine sahip arıza kategorisi (`Tesisat`, `Elektrik`, `İnternet`, `Mobilya`, `Diğer`), canlı durum rozeti (`Açık` -> `İnceleniyor` -> `Çözüldü`) ve çözüm memnuniyeti.
5. **Yurt Müdürü Paneli (`screenshot_11.png`):** Kayıtlı öğrenci/oda kapasite yönetimi, geçmiş menü düzenleme, AI mutfak stok & maliyet planlayıcı, çamaşırhane kişi/yurt limiti ve duyuru ekleme/düzenleme/silme.

---

## SLAYT 7: Epic ve User Story Yapısı (Sınav İçin Anlatım Rehberi) (Konuşmacı: Zeynep Lermi)

**User Story Şablonu (3 Zorunlu Bileşen):**
> **Bir `[ROL]` olarak, `[AMAÇ]` için `[FONKSİYON]` istiyorum.**

| Epic | User Story (Rol + Fonksiyon + Amaç) |
| :--- | :--- |
| **Epic 1: Yemekhane & Stok Yönetimi** | Bir **Yurt Müdürü** olarak, gerçek mutfak stoğuna ve öğrenci katılım sayısına göre israfı önleyip bütçe planlayabilmek için **yapay zeka destekli menü, tarif ve maliyet hesaplama aracı** istiyorum. |
| **Epic 2: Çamaşırhane Sıra Yönetimi** | Bir **Öğrenci** olarak, makinelerin önünde bekleyip zaman kaybetmemek için **makine doluluğunu canlı görme, saat rezervasyonu, iptal ve yedek sıraya girme özelliği** istiyorum. |
| **Epic 3: Duyuru ve Arıza İletişimi** | Bir **Yurt Müdürü** olarak, hatalı veya değişen duyuruları silmeden hızlıca güncelleyebilmek için **duyuru düzenleme ve öncelik seçme ekranı** istiyorum. |
| **Epic 4: Güvenlik ve Erişim Kontrolü** | Bir **Sistem Yöneticisi** olarak, öğrencilerin oda ve şifre verilerini korumak için **yetki doğrulamalı sunucu API'leri ve Supabase RLS kilidi** istiyorum. |

---

## SLAYT 8: Gereksinim Doğrulama (Validation) ve Gereksinim Yönetimi (Konuşmacı: Anna Demkiv)

- **Requirement Validation (Gereksinim Doğrulama):**
  - **Ön Anket & Mülakatlar:** 6 öğrenci + 2 personel mülakatı (Google Drive ses kayıtları) ve anket istatistikleri (`%84.2` fayda onayı).
  - **Etkileşimli Prototip Testi:** 6 öğrenci ve 1 yönetici (Aybüke Karahan) üzerinde gerçek ekran prototipleri test edilerek eksikler yakalandı.
  - **Canlı Kabul Testi (UAT) & Güvenlik Doğrulaması:** 21 aktif öğrenciyle canlı kullanım ve OWASP A01 (`HTTP 401` / `HTTP 200`) doğrulaması yapıldı.
- **Requirement Management (Gereksinim Yönetimi):**
  - Tüm değişiklikler GitHub commit geçmişiyle izlendi; onaylanmayan ek talepler kapsam yönetimiyle ayrıldı.

---

## SLAYT 9: Demo Sonrası Müşteri Değişiklikleri & "Hayır" Dediklerimiz (Konuşmacı: Zeynep Lermi)

### Kullanıcı / Müşteri Demoyu Gördükten Sonra Ne Değişmek İstedi ve Neden?
| Değişiklik Talebi | Neden İstendi? | Uygulanan Çözüm |
| :--- | :--- | :--- |
| **Herkese Açık Kayıt (Sign-Up) Kaldırılması & Süper Admin Gizlenmesi** | Öğrencilerin çift/sahte hesap açmasını ve yönetim panellerine tıklamasını önleyip yurt güvenliğini sağlamak için. | Öğrenci kayıtları yalnızca yöneticiye bağlandı; Süper Admin `?role=superadmin` arkasına alındı. |
| **Yazı Boyutlarının Büyütülmesi & Koyu/Açık Mod** | Prototip ses kayıtlarında kullanıcılar etiketlerin mobilde küçük kaldığını ve gece koyu tema gerektiğini bildirdi. | Tipografi büyütüldü, kontrast artırıldı ve Koyu/Açık mod eklendi. |
| **Anlık Push Bildirimleri + "Beni Hatırla"** | Site kapalıyken menü/kesinti/çamaşır bitişini kaçırmamak ve her girişte şifre girmemek için. | Firebase FCM + 5 dk cron + 30 gün `HttpOnly` "Beni Hatırla" eklendi. |
| **Arıza Kapatmanın Yalnızca Yöneticiye Verilmesi** | Teknik onarım bittikten sonra sürecin tek merkezden net kapatılması için; öğrenciye ise memnuniyet oylaması bırakıldı. | Durum ilerletme yöneticiye, Evet/Hayır memnuniyet onayı öğrenciye verildi. |
| **Boş Stokta Sahte Fiyat Üretilmemesi & Duyuru Düzenleme / Çamaşır İptali** | Stok `0 kg` iken AI'ın tahmini fiyat göstermesi muhasebeyi yanıltıyordu; ayrıca duyuru düzenleme ve çamaşır iptali günlük operasyonda şarttı. | Boş stokta HTTP 400 uyarısı, `announcement_update` ve çamaşır state/storage birleşimi yapıldı. |

### Projemizde "HAYIR" Dediğimiz / Ertelediğimiz Noktalar
1. **Online Aidat / Sanal POS Ödeme Sistemi (Kesin Hayır):** 4 haftalık takvim, 0 TL bütçe, scope creep riski ve BDDK / PCI-DSS mali mevzuat gereksinimleri nedeniyle kapsam dışı bırakıldı.
2. **2D'den 3D'ye Görüntü Dönüştürme (Tuğrul Bey Fikri):** Lisans 2 kişilik ekip kapasitesini ve takvimi aştığı için reddedildi.
3. **Etüt Odası Doluluk Takibi & Anonim Şikayet Kutusu:** Ankette talep edilse de temel kapsam (yemek, çamaşır, arıza, duyuru) önceliklendirilerek Faz 2'ye ertelendi.

---

## SLAYT 10: Proje Planı, WBS, Kritik Yol (CPM), Maliyet ve Risk Özeti (Konuşmacı: Zeynep Lermi)

- **WBS & Maliyet Modellemesi:** **Bottom-Up WBS** yöntemiyle tüm modüller 5 ana iş paketine ayrıldı (~**240 adam-saat**). Çapraz kontrol için **Basic COCOMO (Organic Mode)** uygulandı. Gerçek nakit bütçe Vercel/Supabase/Firebase ücretsiz katmanlarıyla **0 TL**; teorik mühendislik değerlemesi ise **96.000 TL** (`400 TL/saat`) olarak modellendi.
- **Kritik Yol (CPM):** `A (Analiz & Tasarım 5g) -> B (DB & Auth 5g) -> C (Yemek & Duyuru 6g) -> E (Çamaşırhane Motoru 5g) -> G (QA, OWASP Güvenlik & UAT 5g) -> H (Canlı Yayın & Teslim 2g)` = **28 Gün (0 Gün Bolluk)**.
- **Risk Yönetimi:** Orijinal Charter'daki 6 operasyonel/teknik risk + güvenlik açıkları olasılık×etki matrisiyle yönetildi (`OWASP A01` `6/6` kapatıldı).

---

## SLAYT 11: Balık Kılçığı (Fishbone / Ishikawa) Analizi (Konuşmacı: Anna Demkiv)

Hocanın ders örneği (**Üniversite Yemekhane Sırası**) ve Yurtify çözüm eşleştirmesi (6M modeli):

```mermaid
flowchart LR
  P["Problem: Yemekhane ve Camasirhane Kuyruklari"]
  H["Insan (Tek gorevli, yogun saatlerde yigilma)"] --> P
  M["Metot (Manuel kagit liste, on kayit ve duyuru olmamasi)"] --> P
  T["Sistem (Anlik bildirim ve makine doluluk ekrani yok)"] --> P
  E["Cevre (Kisıtli servis saati 18:00-19:00 ve kucuk alan)"] --> P
  O["Olcum (Katilim sayisinin ve stokun bilinmemesi)"] --> P
  L["Malzeme (Eksik yemek porsiyonu veya bozuk makine)"] --> P
```

---

## SLAYT 12: Başarı Kriterleri (Success Criteria) ve Kapanış (Konuşmacı: Zeynep Lermi & Anna Demkiv)

| Başarı Kriteri | Hedef (Charter / Scope Statement) | Gerçekleşen Canlı Sonuç |
| :--- | :--- | :--- |
| Çamaşırhane çakışma önleme | `%0` çifte rezervasyon hatası | Aralık çakışma kontrolü + `Yedek Sıra (#N)` ile `%0` çakışma. |
| Canlı yayın & aktif kullanım | Gerçek yurtta öğrenciler ve müdür tarafından aktif kullanım | `https://www.yurtify.com.tr` üzerinde **21 öğrenci**, `14` randevu, `10` push cihazı ile aktif. |
| Kullanıcı memnuniyeti & UAT | `%80+` olumlu geri bildirim ve müdür onayı | Ankette **%84.2** olumlu değerlendirme + canlı UAT onayı. |
| Sistem güvenliği | Rol ayrımı ve tüm güvenlik testlerinden geçmesi | OWASP A01 testinde **6/6 bulgu (`HTTP 401` + Supabase RLS)** kapatıldı. |
| **Resmi Sponsor Onayı** | **Teşekkür Belgesi ve Charter Onayı** | **Özel Ankara Karahan Yükseköğrenim Kız Öğrenci Yurdu — Teşekkür Belgesi** *(Sunuma görsel olarak eklenecektir).* |
