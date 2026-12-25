# UML Architecture & Behavioral Diagrams - Yurtify (DMS)
**Course:** SENG211 Software Project Management • AYBU Software Engineering  
**Project Name:** Yurtify - Dormitory Management System and Student Portal  
**Date:** 24.12.2026  
**Authors:** Zeynep Lermi, Anna Demkiv

---

## 1. System Use-Case Overview (Actor Responsibilities)

```mermaid
flowchart LR
  S["Student (ogrenci)"]
  M["Dormitory Manager (yonetici)"]
  SA["Super Admin (superadmin)"]

  UC1(["Sign In / Remember Me / Reset Password"])
  UC2(["View Daily Menu, Calories & Rate Meal"])
  UC3(["Submit Meal Attendance (Varim / Yokum)"])
  UC4(["Book / Cancel Laundry Slot or Join Waitlist"])
  UC5(["Report & Rate Maintenance Fault"])
  UC6(["Manage Dorm Students, Rooms & Machines"])
  UC7(["Run AI Kitchen Stock & Cost Planner"])
  UC8(["Create, Edit & Delete Announcements"])
  UC9(["Provision Dorms & View GA4 Analytics"])

  S --> UC1
  S --> UC2
  S --> UC3
  S --> UC4
  S --> UC5

  M --> UC1
  M --> UC6
  M --> UC7
  M --> UC8
  M --> UC4
  M --> UC5

  SA --> UC1
  SA --> UC9
```

---

## 2. Domain / Class Diagram (Core Entities & Relationships)

```mermaid
classDiagram
  class Yurt {
    +UUID id
    +String ad
    +String sehir
    +Integer kapasite
    +Integer mevcut_ogrenci
    +String yetkili_ad
    +String yetkili_eposta
    +Integer camasirhane_gunluk_limit
    +Integer camasirhane_yurt_gunluk_limit
  }

  class Ogrenci {
    +String id
    +UUID yurt_id
    +String ad_soyad
    +String kullanici_adi
    +String eposta
    +String oda_no
    +String yatak_no
    +Boolean gecici_sifre_mi
  }

  class Oda {
    +String id
    +UUID yurt_id
    +String oda_no
    +String blok
    +Integer kat
    +Integer kapasite
    +Integer dolu_yatak
  }

  class CamasirhaneRandevu {
    +String id
    +UUID yurt_id
    +String ogrenci_ad
    +String makine_no
    +String tarih
    +String saat_araligi
    +String durum
    +String not_bilgisi
  }

  class Ariza {
    +String id
    +UUID yurt_id
    +String oda_no
    +String baslik
    +String kategori
    +String oncelik
    +String durum
    +String bildiren
  }

  class Duyuru {
    +String id
    +UUID yurt_id
    +String baslik
    +String icerik
    +String oncelik
    +String tarih
  }

  class MutfakStok {
    +String id
    +UUID yurt_id
    +String malzeme_adi
    +String kategori
    +Number miktar
    +String birim
    +Number kritik_esik
    +Number birim_fiyat
  }

  Yurt "1" --> "0..*" Ogrenci : houses
  Yurt "1" --> "0..*" Oda : contains
  Yurt "1" --> "0..*" CamasirhaneRandevu : schedules
  Yurt "1" --> "0..*" Ariza : tracks
  Yurt "1" --> "0..*" Duyuru : publishes
  Yurt "1" --> "0..*" MutfakStok : stocks
```

---

## 3. Sequence Diagrams

### 3.1 Secure Login & Server Data Fetch (`HttpOnly` Cookie + RLS)

```mermaid
sequenceDiagram
  actor User
  participant Browser as "Browser UI (page.tsx)"
  participant AuthAPI as "POST /api/auth/login"
  participant DataAPI as "GET /api/portal/data"
  participant DB as "Supabase PostgreSQL (RLS)"

  User->>Browser: Enter credentials + Remember Me
  Browser->>AuthAPI: POST { role, identifier, password, rememberMe }
  AuthAPI->>DB: Query user via service_role key
  DB-->>AuthAPI: User record verified
  AuthAPI-->>Browser: 200 OK + Set-Cookie (HttpOnly HMAC token)
  Browser->>DataAPI: GET /api/portal/data (includes HttpOnly cookie)
  DataAPI->>DataAPI: Verify HMAC signature & role/yurt_id
  DataAPI->>DB: Fetch yurt-scoped data (passwords stripped)
  DB-->>DataAPI: Sanitized rows
  DataAPI-->>Browser: 200 OK (JSON without plaintext passwords)
```

### 3.2 Laundry Reservation Cancellation & Auto-Promotion

```mermaid
sequenceDiagram
  actor PrimaryStudent as "Primary Student"
  participant UI as "StudentPortalView"
  participant MutateAPI as "POST /api/portal/mutate"
  participant NotifAPI as "POST /api/notifications/send"
  participant DB as "Supabase (camasirhane_randevular)"

  PrimaryStudent->>UI: Click "Iptal Et" -> "Evet, Iptal Et"
  UI->>MutateAPI: action="laundry_cancel" (id, promotedSlot)
  MutateAPI->>DB: DELETE cancelled slot WHERE yurt_id & ogrenci_ad
  MutateAPI->>DB: UPDATE Waitlist #1 -> "Asil Randevu"
  DB-->>MutateAPI: Updated
  MutateAPI-->>UI: 200 OK
  UI->>NotifAPI: Notify promoted student (FCM Push)
  NotifAPI-->>PrimaryStudent: Toast "Randevu silindi, yedek #1 yukseltildi"
```

### 3.3 AI Kitchen Stock & Attendance Cost Planning

```mermaid
sequenceDiagram
  actor Manager as "Dormitory Manager"
  participant PlannerUI as "KitchenAiPlanner"
  participant AIAPI as "POST /api/ai/menu-planner"
  participant MutateAPI as "POST /api/portal/mutate"

  Manager->>PlannerUI: Set attendance & click "Stokla Menu & Tarif Oner"
  PlannerUI->>AIAPI: POST { stockItems, attendeeCount, mealType }
  AIAPI->>AIAPI: Verify Manager HttpOnly Session + Rate Limit
  alt Empty active stock (miktar <= 0)
    AIAPI-->>PlannerUI: 400 Bad Request ("Stokta urun bulunmuyor")
  else Active stock exists
    AIAPI-->>PlannerUI: 200 OK (Recipes, Cost Summary, Critical Alerts)
    Manager->>PlannerUI: Click "Pisirildi (Stoktan Dus)"
    PlannerUI->>MutateAPI: action="stock_deduct_bulk"
  end
```

---

## 4. State Machine Diagram: Maintenance Ticket Lifecycle

```mermaid
stateDiagram-v2
  [*] --> Acik: Student submits fault ticket
  Acik --> Inceleniyor: Manager reviews & assigns technician
  Inceleniyor --> Cozuldu: Repair completed by staff
  Cozuldu --> Acik: Issue re-opened if unresolved
  Cozuldu --> [*]: Student rates satisfaction (Evet / Hayir)
```
