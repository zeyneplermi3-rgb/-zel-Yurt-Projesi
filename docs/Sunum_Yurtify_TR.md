# Yurtify - Yurt Yönetim & Öğrenci Bilgi Sistemi
**SENG211 Software Project Management • Final Proje Sunumu (Türkçe)**

- **Proje Adı:** Yurtify (Dormitory Management System and Student Portal - DMS)
- **Hazırlayanlar:** Zeynep Lermi, Anna Demkiv (Bölüm: Yazılım Mühendisliği, AYBÜ)
- **Müşteri / Sponsor:** Özel Ankara Karahan Yükseköğrenim Kız Öğrenci Yurdu (Yurt Müdürü: Aybüke Karahan)
- **Canlı Sistem Adresi:** https://www.yurtify.com.tr
- **Sunum Dili:** Türkçe (Teslim edilen proje dokümantasyonu İngilizcedir)

> **Sunum Kuralı Hatırlatması:** Her grup üyesi kendi konusunu bölünmeden tek parça halinde sunar; teknik terimler, kaynak kod akışı ve proje kararları gerekçeleriyle açıklanır.

---

## SLAYT 1: Kapak ve Problem Tanımı (Konuşmacı: Zeynep Lermi)

### Çözülen Problem
Özel yurtlarda günlük operasyonların kağıt listeler, duyuru panoları ve düzensiz WhatsApp grupları üzerinden yürütülmesi şu tıkanıklıklara yol açıyordu:
1. **Yemekhane İletişimsizliği:** Menü değişiklikleri geç duyuruluyor, kaç öğrencinin yemeğe katılacağı bilinemediği için israf veya eksik porsiyon çıkıyordu.
2. **Çamaşırhane Sıra Çakışmaları:** Kağıt defter üzerinden sıra yazılırken çifte rezervasyonlar oluyor, makineler boş kaldığında sıradaki diğer öğrenciler haberdar olamıyordu.
3. **Arıza Takipsizliği:** Sözlü bildirilen oda arızaları unutuluyor, öğrenci talebinin "İnceleniyor" mu "Çözüldü" mü olduğunu göremiyordu.
4. **Yönetim Yükü:** Yurt müdürü her gün tekrarlayan aynı soruları yanıtlamak zorunda kalıyordu.

---

## SLAYT 2: Kullanılan Uygulamalar, Teknolojiler ve Araçlar (Konuşmacı: Zeynep Lermi)

| Katman | Teknoloji / Araç | Projede Kullanım Amacı |
| :--- | :--- | :--- |
| **Frontend & Framework** | Next.js 16.4.6 (App Router), React 19.3, TypeScript 5 | Mobil öncelikli, hızlı, SSR destekli tam yığın web uygulaması |
| **Arayüz & Tasarım** | Tailwind CSS 4 | Karanlık/Aydınlık tema, responsive kartlar, minimum 44x44px dokunmatik butonlar |
| **Veritabanı & Güvenlik** | Supabase (PostgreSQL + RLS) | Çoklu-yurt (`multi-tenant`) veri izolasyonu ve güvenli sunucu erişimi |
| **Anlık Bildirim** | Firebase Cloud Messaging (FCM Web + Admin SDK) | Uygulama kapalıyken bile telefona düşen yemek, duyuru ve çamaşırhane bildirimleri |
| **Yapay Zeka & Akıllı Motor** | Gemini API + Akıllı Yerel Mutfak & Kalori Motoru | Gerçek stokla uyumlu menü/tarif önerisi, katılım sayısına göre gider ve kalori tahmini |
| **Otomasyon (Cron)** | GitHub Actions (`laundry-cron.yml`) | 5 dakikada bir çamaşır sırası kontrolü ve otomatik hatırlatma bildirimi |
| **İzleme & Analitik** | Google Analytics 4 (`G-97S16X4ECZ`) + Aktivite Günlüğü | Süper Admin panelinde gerçek zamanlı kullanım ve aktiflik kanıtı |
| **E-posta & Sıfırlama** | Nodemailer + Crypto CSPRNG | Süreli geçici şifre üretimi ve e-posta bildirim altyapısı |
| **Yayın & Sürüm Kontrol** | Vercel (`www.yurtify.com.tr`), Git & GitHub | Sürekli entegrasyon ve canlı barındırma |
| **Güvenlik Testi** | OWASP Top 10 (A01) + PowerShell Otomatik Doğrulama Paketi | API yetkilendirme, `HttpOnly` çerez ve Supabase RLS kilitleme testleri |

---

## SLAYT 3: Sürüm Evrimi (Önceki Sıkıntılar vs. Sonraki Hali) (Konuşmacı: Anna Demkiv)

Projede yalnızca tek seferlik kod yazılmadı; her geri bildirim ve test sonrası sürümler aşamalı olarak iyileştirildi:

| Sürüm | Önceki Sıkıntı | Yapılan Güncelleme (Sonraki Hali) |
| :--- | :--- | :--- |
| **v1.0 (İlk Prototip)** | Sabit örnek (dummy) veriler tarayıcı `localStorage` içindeydi; farklı cihazlar senkronize olmuyordu. | Tüm veriler Supabase PostgreSQL veritabanına taşındı; sahte başlangıç kayıtları silindi. |
| **v1.5 (Mobil & Menü UI)** | Telefonda menü butonları çift görünüyordu (`hem üstte hem altta`), yemek isimleri okunaksızdı ve taşma oluyordu. | Mobil öncelikli alt gezinme çubuğu tekilleştirildi, tipografi ve kontrast güçlendirildi. |
| **v2.0 (Anlık Bildirim & Cron)** | Öğrenci çamaşır sırası bittiğini veya menü değiştiğini siteyi açmadan öğrenemiyordu. | Firebase FCM + Service Worker + 5 dakikalık GitHub Actions cron otomasyonu kuruldu. |
| **v2.5 (Yemekhane & AI Stok)** | Menüye göre maliyet ve porsiyon hesabı elle yapılıyordu; stok boşken bile yapay zeka sahte fiyat uyduruyordu. | Gerçek veritabanı stoğuna bağlı AI menü/tarif/gider planlayıcı, stok alarmı, kalori hesaplama ve açılır-kapanır **Kapat/Aç** panelleri eklendi; stok boşsa sahte veri üretimi engellendi. |
| **v3.0 (Güvenlik & Kullanılabilirlik)** | Tarayıcıdan doğrudan veritabanı sorguları açıktı, şifreler sunucuda değil istemcide kontrol ediliyordu; duyuru düzenlenemiyor, yeni alınan çamaşır sırası iptal edilemiyordu ve "Beni Hatırla" çıkınca sıfırlanıyordu. | OWASP A01 açıkları kapatıldı (`HttpOnly` HMAC çerez, `/api/portal/*`, Supabase RLS `HTTP 401` kilidi); duyuru düzenleme, çamaşır sırası iptali + yedekten otomatik yükseltme ve 30 günlük "Beni Hatırla" düzeltildi. |

---

## SLAYT 4: Görev Dağılımı (Konuşmacı: Anna Demkiv)

*(Not: Sunumda ekip üyelerinin gerçek katkıları bölünmeden net anlatılacaktır.)*

| Ekip Üyesi | Ana Sorumluluk Alanları |
| :--- | :--- |
| **Zeynep Lermi** | Sistem mimarisi, veritabanı şeması ve Supabase entegrasyonu, sunucu API rotaları (`/api/auth/*`, `/api/portal/*`, `/api/ai/*`, `/api/notifications/*`), Firebase FCM bildirim altyapısı, Google Analytics 4 entegrasyonu, OWASP A01 güvenlik testleri ve Vercel canlı dağıtımı. |
| **Anna Demkiv** | Yemekhane geçmiş menüler paneli (`PastMenusPanel`), çamaşırhane ve bildirim etiket iyileştirmeleri, kullanıcı arayüzü (UI/UX) tasarımları ve mobil uyumluluk kontrolleri, prototip kullanıcı görüşmeleri, dokümantasyon (Charter, SRS, UML, Risk & QA) hazırlığı. |

---

## SLAYT 5: Haftalık Çalışma Planı - Hangi Hafta Neyi Tasarladık? (Konuşmacı: Anna Demkiv)

| Dönem | Yapılan Tasarım ve Geliştirmeler | Çıktı / Kilometre Taşı |
| :--- | :--- | :--- |
| **1. Hafta (01.11 – 07.11.2026)** | Proje Başlatma Belgesi (Project Charter) imzası, müşteri (Aybüke Karahan) gereksinim görüşmeleri, oda/makine envanterinin çıkarılması, Supabase veritabanı şeması ve ilk mobil prototipin hazırlanması. | Onaylı Charter & DB Şeması |
| **2. Hafta (08.11 – 14.11.2026)** | Rol tabanlı giriş altyapısı (Öğrenci, Yurt Müdürü, Süper Admin), yurt bazlı çoklu-kiracı izolasyonu, Günlük Yemek Menüsü ve Duyurular panosu tasarımı. | Çekirdek Altyapı & Yemek Modülü |
| **3. Hafta (15.11 – 21.11.2026)** | Çamaşırhane çakışma önleyici randevu motoru, yedek bekleme sırası (Standby Queue), Arıza talep akışı (`Açık -> İnceleniyor -> Çözüldü`), 6 öğrenci + 1 yönetici ile prototip testleri. | MVP Teslimi & Kullanılabilirlik Testi |
| **4. Hafta (22.11 – 01.12.2026)** | Firebase FCM anlık bildirimler, Vercel canlı domain (`www.yurtify.com.tr`) yayını, Google Analytics 4 aktivite takibi ve kullanım kılavuzlarının teslimi. | Canlı Yayın & İlk Teslim |
| **Canlı Sonrası İterasyonlar (Aralık 2026)** | Yapay zeka mutfak stok ve maliyet planlayıcı, kalori tahmini, OWASP A01 güvenlik testleri (6 bulgunun 6'sı kapatıldı), duyuru düzenleme, çamaşır iptali ve "Beni Hatırla" düzeltmeleri. | Üretim Sürümü (v3.0) & Güvenlik Raporu |

---

## SLAYT 6: Projemiz Nasıl Kullanılıyor? (Ekran Akışları & Görseller) (Konuşmacı: Anna Demkiv)

Sunum slaytlarında kullanılacak gerçek ekran görüntüleri (`screenshots/` klasörü ve canlı `www.yurtify.com.tr` akışları):

1. **Giriş Ekranı (Öğrenci & Yurt Müdürü):** Rol seçimi, güvenli `HttpOnly` oturum, "Beni Hatırla" ve "Şifremi Unuttum" (`screenshots/screenshot_3.png`, `screenshots/screenshot_4.png`). *(Not: Süper Admin sekmesi yalnızca özel yetkili URL parametresi `?role=superadmin` ile açılır.)*
2. **Öğrenci Ana Sayfası (Yemek Menüsü, Kalori, Katılım & Duyurular):** Öğrenci günün kahvaltı/akşam menüsünü ve tahmini kalorisini görür, "Varım / Yokum" seçerek yemekhaneye katılım bildirir, menüyü puanlar ve yurt duyurularını okur (`screenshots/screenshot_5.png`, `screenshots/screenshot_6.png`).
3. **Öğrenci Çamaşırhane Modülü:** Makine doluluğunu canlı görür, saat seçer. Saat doluysa otomatik **Yedek Sıra (#1, #2)** alır. Asil kişi randevuyu iptal ettiğinde yedekteki ilk öğrenci otomatik olarak asil randevuya yükselir ve telefona bildirim gider (`screenshots/screenshot_7.png`, `screenshots/screenshot_8.png`).
4. **Öğrenci Arıza Bildirimi:** Kategori (`Tesisat`, `Elektrik`, `İnternet`, `Mobilya`, `Diğer`) ve oda seçerek arıza kaydı açar, durumu canlı izler ve çözülünce memnuniyet bildirir (`screenshots/screenshot_9.png`, `screenshots/screenshot_10.png`).
5. **Yurt Müdürü Yönetim Paneli:** Oda/öğrenci CRUD, geçmiş menüler, yapay zeka stok-maliyet-tarif planlayıcı, çamaşır makine limiti ve duyuru ekleme/düzenleme/silme (`screenshots/screenshot_11.png`).

---

## SLAYT 7: Epic ve User Story Yapısı (Sınav İçin Anlatım Rehberi) (Konuşmacı: Zeynep Lermi)

**Sınav Formülü (3 Zorunlu Parça):**
> **Bir `[ROL]` olarak, `[AMAÇ / DEĞER]` elde etmek için `[FONKSİYON / ÖZELLİK]` istiyorum.**

| Epic | User Story Örneği (Rol + Fonksiyon + Amaç) |
| :--- | :--- |
| **Epic 1: Yemekhane & Stok Yönetimi** | Bir **Yurt Müdürü** olarak, gerçek mutfak stoğuna ve öğrenci katılım sayısına göre israfı önleyip bütçe planlayabilmek için **yapay zeka destekli menü ve maliyet hesaplama aracı** istiyorum. |
| **Epic 2: Çamaşırhane Sıra Yönetimi** | Bir **Öğrenci** olarak, makinelerin önünde bekleyip zaman kaybetmemek ve adil kullanım sağlamak için **çakışma engelli saat rezervasyonu, iptal etme ve yedek sıraya girme özelliği** istiyorum. |
| **Epic 3: Duyuru ve İletişim** | Bir **Yurt Müdürü** olarak, hatalı veya değişen duyuruları tekrar yazmadan hızlıca düzeltebilmek için **duyuru düzenleme ve öncelik belirleme ekranı** istiyorum. |
| **Epic 4: Güvenlik ve Erişim** | Bir **Sistem Yöneticisi** olarak, öğrencilerin kişisel verilerini ve şifrelerini korumak için **yetki doğrulamalı sunucu API'leri ve kısıtlı veritabanı erişimi (RLS)** istiyorum. |

---

## SLAYT 8: Gereksinim Doğrulama (Validation) ve Gereksinim Yönetimi (Konuşmacı: Anna Demkiv)

- **Gereksinim Doğrulama (Requirement Validation):**
  1. **Prototip Görüşmeleri:** 6 yurt öğrencisi ve 1 yurt yöneticisi (Aybüke Karahan) ile canlı prototip testleri ve ses kayıtlı görüşmeler yapıldı.
  2. **Kabul Testi (UAT):** Canlı sistemde 21 gerçek öğrenci hesabı oluşturuldu, yurt müdürü tarafından doğrulandı.
  3. **Tutarsızlık Kontrolü:** Yapay zeka planlayıcıda stok boşken sahte fiyat çıkması tespit edilip gerçek veritabanı doğrulamasına çekildi.
- **Gereksinim Yönetimi (Requirement Management):**
  - Değişiklik talepleri GitHub üzerinden izlenebilir commit'ler ve sürüm notlarıyla takip edildi.
  - Her değişiklik için "Kapsam İçi mi / Dışı mı?", "Zaman ve Maliyet Etkisi" analiz edildi.

---

## SLAYT 9: Demo Sonrası Müşteri Talepleri & "Hayır" Dediklerimiz (Konuşmacı: Zeynep Lermi)

### Müşterinin Demoyu Gördükten Sonra Değiştirmek İstedikleri ve Nedenleri
| İstenen Değişiklik | Müşteri Gerekçesi (Neden?) | Uygulanan Çözüm |
| :--- | :--- | :--- |
| **Süper Admin butonunun ana girişten gizlenmesi** | Öğrencilerin giriş ekranında yönetim/süper admin seçeneğini görerek kafa karışıklığı yaşamaması ve güvenlik. | Yalnızca `?role=superadmin` parametresi ile açılır hale getirildi. |
| **Anlık Push Bildirimleri (Site kapalıyken de)** | Öğrenciler siteye bakmadığı anlarda yemek değişikliği, acil duyuru ve çamaşır bitişini kaçırıyordu. | Firebase FCM + Service Worker + 5 dakikalık cron otomasyonu kuruldu. |
| **Stokta olmayan ürün için sahte maliyet çıkmaması** | Stok `0 kg` iken yapay zeka önerisi ve fiyat görmenin gerçek muhasebeyi yanıltması. | Boş stokta HTTP 400 uyarısı ve eksik ürüne `0 TL` atanması sağlandı. |
| **Duyuru düzenleme ve çamaşır sırası iptali** | Yanlış yazılan duyuruyu silip yeniden açmak ve alınan çamaşır sırasını iptal edebilmek gerekiyordu. | Duyuru Düzenle modalı ve çamaşır iptalinde state/localStorage senkronizasyonu düzeltildi. |

### Projemizde "HAYIR" Dediğimiz Nokta (Kapsam Dışı / Out of Scope)
- **Reddedilen Talep:** **Online Aidat / Yurt Ödeme ve Sanal POS Tahsilat Sistemi**
- **Neden "Hayır" Dedik? (Sınavda Vurgulanacak Gerekçeler):**
  1. **Zaman ve Kapsam Kontrolü (Scope Creep):** 4 haftalık proje takviminde ödeme entegrasyonu ana problemlerin (yemek, çamaşır, arıza) önüne geçip teslimi riske atacaktı.
  2. **Hukuki & Mali Mevzuat (BDDK / PCI-DSS):** Ödeme kartı işlemek ve muhasebe mutabakatı ayrı yasal izin, şirketleşme ve vergi entegrasyonu gerektirir.
  3. **Bütçe Kısıtı (0 TL):** Sanal POS komisyonları ve ticari entegrasyonlar gönüllü mühendislik projesi bütçesiyle uyumlu değildi.

---

## SLAYT 10: Proje Planı, WBS, Kritik Yol (CPM), Maliyet ve Risk Özeti (Konuşmacı: Zeynep Lermi)

*(Detaylı tablolar İngilizce dokümanlarda yer almaktadır.)*
- **İş Kırılım Yapısı (WBS):** 5 ana iş paketi (1. Başlatma & Analiz, 2. Altyapı & Veritabanı, 3. Çekirdek Modüller, 4. Bildirim/AI/Güvenlik, 5. Test & Canlı Yayın).
- **Kritik Yol (Critical Path):** `A (Charter & Gereksinim) -> B (DB Şeması & Auth) -> C (Çamaşır & Yemek Modülleri) -> E (Entegrasyon & Güvenlik Testi) -> F (Canlı Yayın)` = **28 Gün (0 Gün Bolluk / Slack)**.
- **Maliyet Modellemesi Yöntemi:** **Bottom-Up WBS Tahmini** (İş paketlerinin saat cinsinden eforunun toplanması) + **Sıfır Lisans Maliyeti Yaklaşımı** (Free-tier bulut servisleri). Gönüllü öğrenci projesi olduğu için gerçek nakit bütçe **0 TL**; teorik mühendislik değerlemesi ise **240 adam-saat** üzerinden hesaplanmıştır.
- **Başlıca Riskler:** Kapsam kayması, eşzamanlı çamaşır çakışması, anonim veritabanı erişim açığı (`OWASP A01-03` — sunucu API'leri ve RLS ile tamamen kapatıldı).

---

## SLAYT 11: Balık Kılçığı (Fishbone / Ishikawa) Analizi (Konuşmacı: Anna Demkiv)

Hocanın ders örneği olan **Üniversite Yemekhane Sırası** problemi üzerinden kök neden analizi (6M modeli: İnsan, Metot, Makine/Sistem, Malzeme, Ölçüm, Çevre):

```mermaid
flowchart LR
  P["Problem: Yemekhane ve Camasirhane Kuyrukları"]
  H["Insan (Personel azligi, ayni saatte yigilma)"] --> P
  M["Metot (Manuel kagit liste, on kayit olmamasi)"] --> P
  T["Sistem (Anlik bildirim ve stok takibi yok)"] --> P
  E["Cevre (Kisitli servis saati 18:00-19:00)"] --> P
  O["Olcum (Katilim sayisinin bilinmemesi)"] --> P
  L["Malzeme (Eksik stok/porsiyon hesap hatasi)"] --> P
```

**Yurtify'ın Çözümü:** "Varım/Yokum" katılım ölçümü + Yedek sıralı dijital rezervasyon + Anlık push bildirimi ile kuyruk ve belirsizlik ortadan kaldırılmıştır.

---

## SLAYT 12: Başarı Kriterleri (Success Criteria) ve Kapanış (Konuşmacı: Zeynep Lermi & Anna Demkiv)

| Başarı Kriteri | Hedef | Gerçekleşen Durum |
| :--- | :--- | :--- |
| Eşzamanlı çamaşır çakışması | `%0` hata | Çakışma kontrolü ve yedek sırası ile `%0` çakışma sağlandı. |
| Canlı kullanıma geçiş | 20-40 kişilik gerçek yurtta aktif kullanım | `https://www.yurtify.com.tr` üzerinde **21 aktif öğrenci**, `14` çamaşır randevusu ve `10` kayıtlı bildirim cihazı ile canlıda. |
| Güvenlik doğrulaması | Yetkisiz erişimin engellenmesi | OWASP A01 testinde **6/6 bulgu** (`HTTP 401` API + RLS kilidi) kapatıldı. |
| Bütçe ve Süre | 0 TL nakit gider, plan dahilinde teslim | 0 TL altyapı maliyeti ile tamamlandı. |
| **Müşteri Onayı / Teşekkür Belgesi** | Yurt yönetiminden resmi onay ve teşekkür belgesi | **Özel Ankara Karahan Kız Öğrenci Yurdu — Teşekkür Belgesi** *(Sunumda belge görseli bu alana eklenecektir).* |
