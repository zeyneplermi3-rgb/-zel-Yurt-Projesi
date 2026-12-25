# SENG211 Final Sınavı Çalışma Notu ve Soru Havuzu (Yurtify)
**Hazırlayanlar:** Zeynep Lermi, Anna Demkiv  
**Not:** Ders hocasının sınav formatına (`10 Çoktan Seçmeli` + `3 Klasik` soru ve proje savunması) göre hazırlanmıştır.

---

## BÖLÜM 1: Ders Kavramları Hızlı Tekrar

### 1. User Story ve Epic (Slayt + Sözlü Sınav Odaklı)
- **Epic:** Tek seferde bitirilemeyen, birden fazla küçük kullanıcı hikayesini kapsayan büyük iş modülü (Örn: *"Çamaşırhane Sıra ve Bildirim Yönetimi"*).
- **User Story (3 Zorunlu Parça):**
  - **Rol:** Bir `[Öğrenci / Yurt Müdürü / Sistem Yöneticisi]` olarak
  - **Fonksiyon:** `[... özelliği / ekranı]` istiyorum
  - **Amaç:** `[... faydayı / hedefi]` sağlayabilmek için.

### 2. Güneş Dil Teorisi Nedir? (Hocanın Ders Anısına Not)
- **Kısa Tanım:** 1930'lu yıllarda Türkiye'de ortaya atılan, dünya dillerindeki tüm kelimelerin ortak bir kökten (Türkçeden) türediğini savunan tarihî dilbilim kuramıdır.
- **Ders / Proje Bağlamı:** Hocanın bunu anlatma sebebi yazılım projelerinde **"Ortak Dil (Ubiquitous Language) / Sözlük (Glossary)"** vurgusudur: Müşteri, proje yöneticisi ve yazılımcılar aynı kavramı ("Asil Randevu", "Yedek Sıra", "Kritik Eşik", "RLS") aynı anlamla konuşmazsa yanlış yazılım geliştirilir. Bu yüzden SRS dökümanımıza **Glossary (Sözlük)** eklenmiştir.

---

## BÖLÜM 2: 10 Adet Çoktan Seçmeli Soru (Soru Havuzu)

**Soru 1:** Yurtify'da aşağıdaki ifadelerden hangisi bir User Story'nin 3 zorunlu bileşenini (Rol, Fonksiyon, Amaç) eksiksiz içerir?  
A) Uygulama Next.js 16 ve Tailwind CSS ile geliştirilmelidir.  
B) **Bir Öğrenci olarak, çamaşırhaneye boşuna inip zaman kaybetmemek için makinelerin doluluğunu canlı görüp saat rezervasyonu yapmak istiyorum.**  
C) Veritabanında `yurtlar` tablosu UUID birincil anahtar kullanır.  
D) Güvenlik testleri Aralık ayında yapılmalıdır.  
**Doğru Cevap:** B

**Soru 2:** Yurtify ekibi proje fikri arayışı ve kapsam yönetimi sırasında aşağıdakilerden hangisine "HAYIR" diyerek projeye almamıştır?  
A) Koyu ve Açık Tema Seçeneği  
B) **Hukuk bürosu muhasebe sistemi, 2D'den 3D'ye dönüşüm yazılımı ve Yurt Aidatı Online Ödeme / Sanal POS sistemi (yüksek risk, 0 TL bütçe ve BDDK/zaman kısıtı nedeniyle)**  
C) Yemek menüsü saatlerinin gösterilmesi  
D) Yedek çamaşırhane sırası özelliği  
**Doğru Cevap:** B

**Soru 3:** Yurt sakinleri anketi (`Residents' Survey`) sonuçlarına göre, öğrencilerin **%92.1** ve **%89.5** oranlarıyla en yüksek talep gösterdiği çamaşırhane özellikleri hangileridir?  
A) Öğrencilerin birbirinin arıza kayıtlarını görebilmesi  
B) **Makinelerin müsaitliğini uzaktan görebilme (%92.1) ve çamaşır bittiğinde bildirim alma (%89.5)**  
C) Ücretli deterjan satış ekranı  
D) Sadece kağıt defter kullanılmaya devam edilmesi  
**Doğru Cevap:** B

**Soru 4:** Yurtify'da **Herkese Açık Kayıt Ol (Public Sign-Up)** butonunun kaldırılıp hesapların yönetici tarafından tanımlanmasına karar verilmesinin temel sebebi nedir?  
A) E-posta doğrulamasının gereksiz görülmesi  
B) **Özel yurtta kalmayan kişilerin sahte/çift hesap açmasını önlemek ve yurt güvenliğini sağlamak**  
C) Veritabanında yer kalmaması  
D) Öğrencilerin şifre kullanmak istememesi  
**Doğru Cevap:** B

**Soru 5:** Maliyet modellemesinde Yurtify ekibi hangi yöntemi esas almıştır?  
A) Yalnızca rakiplerin aylık abonelik fiyatını kopyalama  
B) **Bottom-Up WBS (Alt-Üst İş Paketi Saat Toplamı = 240 adam-saat) ve Basic COCOMO (Organic) çapraz doğrulaması; 0 TL nakit bütçe**  
C) Yalnızca donanım gideri üzerinden amortisman hesabı  
D) Rastgele tahmini bütçe atama  
**Doğru Cevap:** B

**Soru 6:** Kritik Yol (Critical Path Method - CPM) üzerindeki bir görev 3 gün gecikirse ne olur?  
A) Sadece o modülün rengi değişir, teslim tarihi değişmez.  
B) **Kritik yolda bolluk süresi (Slack) 0 gün olduğu için projenin toplam teslim süresi doğrudan 3 gün gecikir.**  
C) Bütçe yarıya düşer.  
D) Sadece kritik olmayan görevler iptal edilir.  
**Doğru Cevap:** B

**Soru 7:** Yurtify projesinde Requirement Validation (Gereksinim Doğrulama) nasıl gerçekleştirilmiştir?  
A) Müşteriye hiç göstermeden doğrudan yayınlanarak  
B) **6 öğrenci + 2 personel mülakatı, yurt sakinleri anketi, 6 öğrenci + 1 yöneticiyle ses kayıtlı prototip testi ve 21 öğrencili canlı UAT ile**  
C) Yalnızca ders kitabındaki teorik kuralları okuyarak  
D) Sadece kod derlemesi çalıştırılarak  
**Doğru Cevap:** B

**Soru 8:** Demo sonrası müşterinin ve kullanıcıların geri bildirimine göre değiştirilen/eklenen özelliklere hangi örnek doğrudur?  
A) Çamaşırhanede kurutma makinelerinin kaldırılması  
B) **Stok boşken (`0 kg`) yapay zekanın sahte fiyat üretmesinin engellenmesi, yazı boyutlarının büyütülmesi, FCM bildirimleri ve duyuru düzenleme/çamaşır iptali**  
C) Tüm veritabanı şifrelerinin açık ekranda gösterilmesi  
D) Aydınlık modun silinmesi  
**Doğru Cevap:** B

**Soru 9:** Bir üniversite yemekhanesi veya yurt yemek/çamaşır sırasındaki gecikmenin nedenlerini 6 ana başlıkta (İnsan, Metot, Makine, Malzeme, Ölçüm, Çevre) inceleyen araç hangisidir?  
A) Class Diagram  
B) **Balık Kılçığı (Fishbone / Ishikawa) Diyagramı**  
C) State Diagram  
D) Burndown Chart  
**Doğru Cevap:** B

**Soru 10:** Yurtify'da müşteri ayrımı (Multi-Tenancy) ve OWASP A01 veri güvenliği teknik olarak nasıl sağlanmıştır?  
A) Farklı yurtlar aynı listeyi görerek  
B) **Tüm tablolarda `yurt_id` izolasyonu, `HttpOnly` HMAC imzalı sunucu oturumu (`/api/portal/*`) ve Supabase `Anon Key` erişiminin RLS ile `HTTP 401` olarak engellenmesiyle**  
C) Tüm verilerin yalnızca `localStorage` içinde saklanmasıyla  
D) Süper Admin butonunun ana ekrana sabitlenmesiyle  
**Doğru Cevap:** B

---

## BÖLÜM 3: 3 Adet Klasik Sınav Sorusu ve Cevap Çerçeveleri

### Klasik Soru 1: Maliyet Modellemesi, WBS ve Kritik Yol (CPM)
**Soru:** Projenizin maliyet modellemesini hangi yöntemle yaptınız? WBS ve Kritik Yol analizini projeniz üzerinden açıklayınız.  
**Cevap Anahtarı:**
- **Yöntem:** Birincil yöntem **Bottom-Up WBS** (`5` ana iş paketi, `240` adam-saat) + çapraz kontrol **Basic COCOMO Organic** ($Effort = 2.4 \times KLOC^{1.05}$).
- **Bütçe:** Vercel Hobby, Supabase Free, Firebase Spark ve GitHub Actions ile gerçek nakit gider **0 TL**; teorik mühendislik değeri `400 TL/saat` üzerinden **96.000 TL**.
- **Kritik Yol:** `Ekip/Müşteri (12g) -> Analiz & Tasarım (14g) -> Çekirdek Geliştirme (22g) -> Test & FCM (14g) -> AI, Güvenlik & Canlı Yayın (20g)` = **82 Gün**, bolluk (`slack`) = **0 gün**.

### Klasik Soru 2: Demo Sonrası Değişiklikler, Requirement Validation ve "Hayır" Dediklerimiz
**Soru:** Müşteri/kullanıcı görüşmeleri ve demo sonrasında hangi değişiklikleri kabul ettiniz, nelere "Hayır" dediniz? Nedenleriyle açıklayınız.  
**Cevap Anahtarı:**
- **Validation:** 6 öğrenci + 2 personel mülakatı, anket (`%84.2` onay) ve 6 öğrenci + 1 yönetici prototip testi.
- **Kabul Edilen Değişiklikler & Nedenleri:** Herkese açık kayıt kapatıldı (yurt güvenliği), yazılar büyütüldü (okunabilirlik), site kapalıyken çalışan FCM bildirimleri eklendi (`%89.5–%92.2` talep), arıza kapatma yöneticiye merkezileştirildi (süreç netliği), boş stokta AI sahte fiyat üretimi kapatıldı (doğru muhasebe), duyuru düzenleme ve çamaşır iptali düzeltildi.
- **"Hayır" Dediklerimiz:** 2D-to-3D yazılımı (yüksek teknik risk), hukuk bürosu muhasebesi (bütçe yok), Online Aidat / Sanal POS (4 haftalık takvim, 0 TL bütçe ve BDDK/PCI-DSS mevzuatı).

### Klasik Soru 3: Balık Kılçığı (Üniversite Yemek Sırası) ve Teknik Güvenlik/Müşteri Ayrımı
**Soru:** Üniversite yemekhane sırası problemini Balık Kılçığı diyagramıyla analiz ediniz ve projenizde farklı yurtların (müşterilerin) verilerini birbirinden nasıl ayırdığınızı açıklayınız.  
**Cevap Anahtarı:**
- **Balık Kılçığı (6M):** İnsan (yoğunluk, az kasiyer), Metot (tek hat, ön kayıt olmaması), Sistem (yavaş POS, canlı yoğunluk göstergesi olmaması), Malzeme (yemeğin bitmesi), Ölçüm (katılım sayısının bilinmemesi), Çevre (aynı saatte çıkan dersler). Yurtify bunu "Varım/Yokum" katılım sayacı, yedek sıralı randevu ve FCM push bildirimi ile çözer.
- **Müşteri Ayrımı & OWASP A01:** Her tabloda `yurt_id` izolasyonu vardır. Tüm okumalar/yazmalar `/api/portal/data` ve `/api/portal/mutate` rotalarından `HttpOnly` imzalı çerez doğrulamasıyla geçer; Supabase `Anon Key` erişimi RLS ile `HTTP 401` seviyesinde engellenmiştir.
