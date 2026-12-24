# SENG211 Final Sınavı Çalışma Notu ve Soru Havuzu (Yurtify)
**Hazırlayanlar:** Zeynep Lermi, Anna Demkiv  
**Not:** Ders hocasının sınav yönergelerine göre hazırlanmış **10 Çoktan Seçmeli** + **3 Klasik** soru havuzu ve sözlü/yazılı savunma notlarıdır.

---

## BÖLÜM 1: Ders Kavramları Kısa Anlatım Rehberi

### 1. User Story ve Epic Nedir? (Sınavda Kesin Sorulur)
- **Epic:** Tek seferde kodlanamayacak kadar büyük, birden fazla küçük kullanıcı hikayesinden oluşan ana modül/hedef (Örn: *"Çamaşırhane Sıra ve Bildirim Yönetimi"*).
- **User Story Formülü (3 Parça Olmak Zorunda):**
  1. **Rol (Who):** Kim istiyor? (*Bir Yurt Müdürü / Öğrenci olarak...*)
  2. **Fonksiyon (What):** Hangi özelliği istiyor? (*...çamaşırhane saat rezervasyonu ve yedek sırası almak istiyorum...*)
  3. **Amaç / Değer (Why):** Bunu neden istiyor? (*...ki çifte rezervasyon olmasın ve makineler boş kalmasın.*)

### 2. Güneş Dil Teorisi Nedir? (Hocanın Ders Anısına Not)
- **Tanım:** 1930'lu yıllarda Türkiye'de ortaya atılan, dünyadaki tüm dillerin kökeninin Türkçe (özellikle Güneş'i gözlemleyen ilk insanların çıkardığı sesler) olduğunu savunan tarihî dilbilim teorisidir.
- **Yazılım Mühendisliği / Ders Bağlamı:** Hoca derste büyük olasılıkla **iletişim, ortak terim dili (Ubiquitous Language / Glossary)** veya **"her şeyi tek bir köke/kaynağa bağlama"** benzetmesi sırasında anlatmıştır: Projede müşteri, geliştirici ve analiz ekibi aynı terimleri ("Asil Randevu", "Yedek Sıra", "Kritik Eşik", "Multi-Tenant") farklı anlamlarla kullanırsa yanlış yazılım çıkar — bu yüzden **SRS içinde Ortak Sözlük (Glossary)** oluşturmak şarttır!

---

## BÖLÜM 2: 10 Adet Çoktan Seçmeli Soru (Multiple Choice Pool)

*(Not: Sınavda İngilizce/Türkçe sorulma durumuna göre hem kavramlar hem Yurtify bağlamı net tutulmuştur.)*

**Soru 1:** Yurtify projesinde aşağıdaki cümlelerden hangisi standart bir User Story'nin 3 temel bileşenini (Rol, Fonksiyon, Amaç) eksiksiz içerir?  
A) Sistemde karanlık mod ve aydınlık mod butonları koyu mavi renkte olmalıdır.  
B) Supabase veritabanında `yurt_id` sütunu yabancı anahtar olarak tanımlanmalıdır.  
C) **Bir Yurt Müdürü olarak, yemek israfını azaltıp maliyeti planlayabilmek için stok ve katılımcı sayısına göre menü öneren bir planlayıcı istiyorum.**  
D) Uygulama Vercel üzerinde barındırılmalı ve 2 saniyenin altında açılmalıdır.  
**Doğru Cevap:** C

**Soru 2:** Müşteri demoyu inceledikten sonra Yurtify ekibinin "HAYIR" diyerek kapsam dışı (Out-of-Scope) bıraktığı özellik ve temel gerekçesi hangisidir?  
A) Çamaşırhane saat limiti — kullanıcıların kafasını karıştırdığı için reddedildi.  
B) **Online Aidat / Sanal POS Ödeme Sistemi — 4 haftalık süre kısıtı, 0 TL bütçe ve BDDK/PCI-DSS yasal mevzuat yükü nedeniyle kapsam dışı bırakıldı.**  
C) Duyuru düzenleme özelliği — öğrencilerin görebilmesi için reddedildi.  
D) Mobil uyumlu tasarım — masaüstü yeterli olduğu için reddedildi.  
**Doğru Cevap:** B

**Soru 3:** Yurtify projesinde maliyet ve efor tahminlemesi (Cost Estimation) yapılırken temel olarak hangi yöntem kullanılmıştır?  
A) Yalnızca piyasadaki benzer rakiplerin satış fiyatına bakma  
B) **İş Kırılım Yapısı (WBS) üzerinden Alt-Üst (Bottom-Up) saat tahmini ve COCOMO Organic çapraz kontrolü**  
C) Delphi uzman anketi ile rastgele bütçe belirleme  
D) Donanım amortismanı üzerinden fiyatlandırma  
**Doğru Cevap:** B

**Soru 4:** Projenin Kritik Yol (Critical Path - CPM) ağında bolluk süresi (Slack / Float) kaç gündür ve neden kritiktir?  
A) 5 gündür; istenildiği kadar geciktirilebilir.  
B) 2 gündür; yalnızca paralel görevleri etkiler.  
C) **0 gündür; bu yoldaki herhangi bir görevde yaşanan gecikme doğrudan projenin bitiş tarihini geciktirir.**  
D) 10 gündür; proje bütçesini belirler.  
**Doğru Cevap:** C

**Soru 5:** Yurtify projesinde Requirement Validation (Gereksinim Doğrulama) aşamasında uygulanan pratik yöntem aşağıdakilerden hangisidir?  
A) Yalnızca yazılımcıların kendi arasında fikir birliğine varması  
B) **6 yurt öğrencisi ve 1 yurt müdürü (Aybüke Karahan) ile etkileşimli prototip testi, geri bildirim kaydı ve UAT onayı**  
C) Kod yazıldıktan 6 ay sonra sadece log kayıtlarına bakılması  
D) Tüm teknik özelliklerin kullanıcıya sorulmadan rastgele eklenmesi  
**Doğru Cevap:** B

**Soru 6:** Aşağıdakilerden hangisi Yurtify'da müşteri (müdür/öğrenci) demoyu gördükten sonra eklenen/değiştirilen bir gereksinime örnektir?  
A) Süper Admin giriş sekmesinin herkese açık ana giriş ekranında kalıcı bırakılması  
B) **Stok boşken (`0 kg`) yapay zekanın sahte fiyat uydurmasının engellenmesi ve site kapalıyken de çalışan Firebase FCM anlık bildirimlerinin eklenmesi**  
C) Veritabanı şifrelerinin tüm kullanıcılara JSON içinde gönderilmesi  
D) Çamaşırhane yedek bekleme sırasının tamamen silinmesi  
**Doğru Cevap:** B

**Soru 7:** Üniversite yemekhane sırası veya yurt yemek/çamaşırhane kuyruğu probleminin kök nedenlerini (İnsan, Metot, Sistem, Malzeme, Ölçüm, Çevre) analiz etmek için hangi kalite aracı kullanılır?  
A) Gantt Şeması  
B) **Balık Kılçığı (Fishbone / Ishikawa) Diyagramı**  
C) PERT Ağaç Şeması  
D) Burndown Grafiği  
**Doğru Cevap:** B

**Soru 8:** Yurtify'da aynı veritabanı altyapısını kullanan farklı yurtların birbirinin verisini görmemesi (müşteri ayrımı / tenant isolation) teknik olarak nasıl sağlanmıştır?  
A) Her öğrenci için ayrı Vercel hesabı açılarak  
B) **Tüm tablolarda `yurt_id` izolasyonu ve sunucu API rotalarında `HttpOnly` imzalı oturum doğrulaması + Supabase RLS uygulanarak**  
C) Verilerin yalnızca tarayıcı `localStorage` içinde tutulmasıyla  
D) Şifrelerin aynı belirlenmesiyle  
**Doğru Cevap:** B

**Soru 9:** OWASP A01 güvenlik testi sonrasında Yurtify sisteminde kapatılan kritik risk aşağıdakilerden hangisidir?  
A) CSS renk paletinin koyu olması  
B) **Oturumsuz dış API çağrıları (`HTTP 401` ile engellendi), istemcide sabit yönetici şifresi bulundurma ve Supabase `Anon Key` açık tablo erişimi (RLS ile `HTTP 401`'e çekildi)**  
C) Yemek kalorilerinin kcal cinsinden yazılması  
D) Ekranda Türkçe karakter kullanılması  
**Doğru Cevap:** B

**Soru 10:** SRS (Software Requirements Specification) belgesine **Glossary (Sözlük)** eklenmesinin temel yazılım mühendisliği amacı nedir?  
A) Sayfa sayısını artırarak raporu uzatmak  
B) **Müşteri (yurt müdürü) ile yazılım ekibinin aynı terimler üzerinde (Asil/Yedek Sıra, Kritik Eşik, RLS vb.) ortak bir anlam birliği sağlaması ve yanlış anlamaları önlemesi**  
C) Veritabanı tablo isimlerini şifrelemek  
D) Sadece İngilizce dil bilgisi kurallarını göstermek  
**Doğru Cevap:** B

---

## BÖLÜM 3: 3 Adet Klasik Sınav Sorusu ve Örnek Tam Puanlık Cevap Çerçevesi

### Klasik Soru 1: Maliyet Modellemesi ve WBS Analizi
**Soru:** Yurtify projesinde maliyet modellemesini hangi yöntemlerle yaptınız? Gerçek bütçenin 0 TL olmasına rağmen mühendislik değerini nasıl hesapladınız? Açıklayınız.  
**Cevap Anahtarı:**
- Birincil yöntem olarak **Bottom-Up WBS (Alt-Üst İş Kırılım Yapısı)** tahmini kullandık. Tüm proje 5 ana iş paketine (1. Başlatma, 2. Altyapı/DB, 3. Çekirdek Modüller, 4. AI/Bildirim/Analitik, 5. Güvenlik/QA/Teslim) ayrıldı ve toplam **240 adam-saat** efor hesaplandı.
- Çapraz doğrulama için **Basic COCOMO (Organic Mode)** formülü (`Effort = 2.4 * KLOC^1.05`) uygulandı; Next.js/Supabase PaaS yeniden kullanım verimliliği dikkate alındığında Bottom-Up saatimizle tutarlı çıktı.
- Nakit bütçe **Vercel Hobby + Supabase Free + Firebase Spark + GitHub Actions Free** kullanımıyla **0 TL** tutuldu; saatlik 400 TL genç mühendis emeği baz alındığında teorik mühendislik değeri **96.000 TL** olarak modellendi.

### Klasik Soru 2: Müşteri Geri Bildirimi, Kapsam Yönetimi ve "Hayır" Dediklerimiz
**Soru:** Müşteri demoyu gördükten sonra hangi değişiklikleri istedi, bunları nasıl yönettiniz ve projede neye "Hayır" dediniz? Nedenleriyle açıklayınız.  
**Cevap Anahtarı:**
- **Kabul Edilen Değişiklikler (Nedenleriyle):**
  1. Giriş ekranında Süper Admin sekmesinin gizlenmesi (öğrenci kafa karışıklığı ve güvenlik nedeniyle).
  2. Uygulama kapalıyken de giden Firebase FCM anlık bildirimleri (acil duyuru ve çamaşır bitişini kaçırmamak için).
  3. Mutfak AI planlayıcıda stok boşken sahte fiyat/menü çıkmaması (gerçek yurt muhasebesinin şaşmaması için).
  4. Duyuru düzenleme ve çamaşır sırası iptali + "Beni Hatırla" düzeltmesi (günlük kullanımda hız için).
- **"Hayır" Dediğimiz Nokta:** Online Aidat / Sanal POS Ödeme Sistemi.
  - **Nedenleri:** 4 haftalık takvimde kapsam kaymasına (Scope Creep) yol açması, 0 TL bütçeye uygun olmaması ve BDDK / PCI-DSS mali mevzuat gereksinimleri.

### Klasik Soru 3: Kök Neden Analizi (Balık Kılçığı) ve Teknik Güvenlik/Müşteri Ayrımı
**Soru:** Bir üniversite veya yurt yemekhanesi/çamaşırhanesindeki sıra problemini Balık Kılçığı (Fishbone) yöntemiyle analiz ediniz ve projenizde müşteri ayrımını (Multi-Tenancy) teknik olarak nasıl güvence altına aldığınızı açıklayınız.  
**Cevap Anahtarı:**
- **Balık Kılçığı (6M):** İnsan (yoğunluk, tek görevli), Metot (kağıt liste, öncelik/katılım bilgisizliği), Sistem/Makine (anlık bildirim ve çakışma kontrolü olmaması), Ölçüm (kaç öğrencinin yemek yiyeceğinin bilinmemesi), Malzeme (stok takipsizliği), Çevre (dar servis saat aralığı). Yurtify bunu "Varım/Yokum", "Yedek Sıralı Rezervasyon" ve "FCM Push Bildirimi" ile çözer.
- **Müşteri Ayrımı ve Güvenlik:** Her tablo `yurt_id` ile izole edilmiştir. Sunucu tarafında HMAC imzalı `HttpOnly` oturum çerezleri (`/api/portal/data`, `/api/portal/mutate`) kullanıcının oturumundaki `yurt_id` dışına çıkmasını engeller; Supabase RLS ile doğrudan `Anon Key` erişimi `HTTP 401` ile kapatılmıştır.
