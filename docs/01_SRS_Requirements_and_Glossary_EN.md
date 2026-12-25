# Software Requirements Specification (SRS) & Glossary
**Course:** SENG211 Software Project Management • AYBU Software Engineering  
**Project Name:** Yurtify - Dormitory Management System and Student Portal (DMS)  
**Version:** 3.0 (Production Baseline)  
**Date:** 24.12.2026  
**Project Manager:** Zeynep Lermi  
**Team Members:** Zeynep Lermi, Anna Demkiv  
**Client / Sponsor:** Özel Ankara Karahan Yükseköğrenim Kız Öğrenci Yurdu (Dormitory Manager: Aybüke Karahan, Signed: 10.11.2026)

---

## 1. Introduction, Elicitation Background & Purpose
This Software Requirements Specification (SRS) consolidates all functional requirements, non-functional requirements, epics, user stories, requirement validation methods (interviews, quantitative survey, interactive prototype testing), requirement change history, rejected out-of-scope features, and the shared domain glossary for **Yurtify** (`https://www.yurtify.com.tr`).

### 1.1 Requirements Elicitation Evidence
1. **Field Exploration & Concept Pivot:** After initial rejections from local businesses and discarding high-risk proposals (law firm accounting, 2D-to-3D conversion software), the team pivoted from a standalone digital linen ledger to a complete dormitory management portal validated with **Aybüke Karahan**.
2. **Qualitative Interviews:** Conducted with **6 dormitory students and 2 administration staff** (Audio Archive: `https://drive.google.com/drive/folders/1gz_u1kSIhjP9OqFS0W-65LUwib6vrbdQ?usp=sharing`).
3. **Quantitative Residents' Survey:** Captured measurable demand from dormitory residents (Survey Sheet: `https://docs.google.com/spreadsheets/d/1hEcsWn9Vu0FUvuFrm2yvbDt_R0OgL2kvYxHgXLgr0q8/edit?usp=sharing`):
   - `81.6%` aged 18–21; majority residing in dormitories for over 1 year.
   - `68.4%` frustrated by discovering full laundry rooms in person; `92.1%` want remote availability tracking.
   - `89.5%` want laundry completion push alerts; `92.2%` want daily menu push alerts; `86.9%` want power/water outage alerts.
   - `84.2%` confirmed the portal would directly improve daily dormitory life.
4. **Prototyping Usability Sessions:** Evaluated dual-theme (Dark & Light) mobile mockups with **6 students and 1 administrator** (Audio Archive: `https://drive.google.com/drive/folders/1y_hTtv_18_4nIFN2hXSmXhLT-kO0Bi4w?usp=sharing`).

---

## 2. System Scope & User Roles
1. **Student (`ogrenci`):** Views daily menus and calorie estimates, submits meal attendance ("Varım/Yokum"), rates daily meals (1–5 stars), views machine occupancy, books/cancels laundry slots or joins standby queues, submits/tracks room-private maintenance tickets, rates repairs, and customizes username/email/password/theme.
2. **Dormitory Manager (`yonetici`):** Manages residents (`ad_soyad`, `kullanici_adi`, room/floor), rooms, daily & archived menus, kitchen stock & AI menu/cost planner, laundry machines & per-person/per-dorm daily limits, maintenance ticket progression (`Açık` -> `İnceleniyor` -> `Çözüldü`), and announcements (create/edit/prioritize/delete).
3. **Super Administrator (`superadmin`):** Provisions multi-tenant dormitories and monitors GA4 analytics / live activity logs. Access is intentionally hidden behind `?role=superadmin`.

---

## 3. Epics & User Stories (Role + Function + Goal)

| ID | Epic | User Story (`As a [Role], I want [Function] so that [Goal]`) | Acceptance Criteria |
| :--- | :--- | :--- | :--- |
| `US-01` | Auth & Session | As a **Student or Manager**, I want a **Remember Me option with server-side authentication**, so that **I can access my portal rapidly without re-typing credentials while keeping accounts protected**. | Signed `HttpOnly` cookie issued for 30 days when checked; role-scoped username restored after logout. |
| `US-02` | Account Security | As a **Dormitory Administrator**, I want **student accounts to be pre-provisioned by management rather than public self-registration**, so that **unauthorized outsiders cannot register into the dormitory**. | Public sign-up omitted; manager creates accounts with initial temporary password. |
| `US-03` | Dining & Attendance | As a **Student**, I want to **view breakfast/dinner menus with meal times and submit my presence ("Varım/Yokum")**, so that **I know meal schedules and help the dining hall estimate daily headcounts**. | Attendance upserts per student per date without duplicates; 1–5 star meal ratings stored. |
| `US-04` | AI Kitchen Planner | As a **Dormitory Manager**, I want an **AI menu, recipe, and cost planner driven strictly by real database stock and student attendance**, so that **I minimize waste and control meal costs**. | Empty active stock rejected (`HTTP 400`); missing ingredients default to `0 TL` (no fabricated prices); low-stock threshold alerts triggered. |
| `US-05` | Laundry Scheduling | As a **Student**, I want to **check real-time washer/dryer availability, reserve or cancel a slot, and join a standby queue if full**, so that **I avoid wasted trips and scheduling disputes**. | Zero overlapping primary bookings; cancellation removes slot and promotes `Yedek Sıra (#1)` automatically with push alert. |
| `US-06` | Maintenance Tracking | As a **Student**, I want to **submit categorized, room-private repair tickets and view live progress badges**, so that **requests are not forgotten and I know when technicians resolve them**. | Only roommates and admins see room fault details; manager advances status and student confirms satisfaction. |
| `US-07` | Announcements | As a **Dormitory Manager**, I want to **create, edit, prioritize (`Normal`, `Önemli`, `Acil`), and delete announcements**, so that **urgent notices reach residents reliably without getting lost in WhatsApp chats**. | Updates persist via `announcement_update` and trigger urgent push notifications on creation. |
| `US-08` | Push Notifications | As a **Student**, I want **automated background push alerts when menus update, my laundry turn starts/finishes, or utilities fail**, so that **I stay informed even when the web app is closed**. | Firebase FCM Service Worker + 5-minute cron dispatches background alerts. |

---

## 4. Detailed Functional & Non-Functional Requirements

### 4.1 Functional Requirements (`FR`)
- **FR-01 (Multi-Tenant Isolation):** All database queries and mutations enforce `yurt_id` scoping on the server so each dormitory's data remains strictly isolated.
- **FR-02 (Server-Side Auth & RBAC):** Authentication (`/api/auth/login`), session verification (`/api/auth/session`), data queries (`/api/portal/data`), and mutations (`/api/portal/mutate`) enforce HMAC-signed `HttpOnly` cookies and role permissions.
- **FR-03 (Real-Data Integrity):** Dashboards, analytics, and AI planner computations rely strictly on real Supabase data (`0` mock activities or hardcoded prices).
- **FR-04 (Laundry Queue & Limit Rules):** Enforce configurable per-student (`camasirhane_gunluk_limit`) and per-dorm (`camasirhane_yurt_gunluk_limit`) daily quotas, conflict checks, standby queue promotion, and 5-minute background status transitions.
- **FR-05 (Collapsible AI & Stock Controls):** Provide explicit Expand/Collapse and Close controls for AI planner sections and inventory panels.

### 4.2 Non-Functional Requirements (`NFR`)
- **NFR-01 (Mobile-First & Dual Theme):** Responsive across `320px–480px` mobile viewports, zero horizontal overflow, minimum `44x44px` touch targets, Dark & Light modes.
- **NFR-02 (OWASP A01 Security):** Private endpoints and anonymous Supabase `Anon Key` REST calls fail closed (`HTTP 401`). Plaintext passwords (`sifre`, `admin_sifre`) are stripped from client responses.
- **NFR-03 (Cost & Availability):** `0 TL` cloud tier budget (Vercel Hobby, Supabase Free, Firebase Spark, GitHub Actions); target response latency `< 500 ms`.
- **NFR-04 (Clean Visual Policy):** Zero emojis in interface text, alerts, or documentation; vector SVGs used consistently.

---

## 5. Requirement Validation & Post-Demo Change History

| Change Request | Origin / Rationale | Implemented Solution |
| :--- | :--- | :--- |
| Remove public sign-up & hide SuperAdmin tab | Prevent unauthorized student registrations and UI confusion (Prototyping & Client feedback). | Admin-provisioned student enrollment; SuperAdmin hidden behind `?role=superadmin`. |
| Enlarge typography & dual-theme contrast | Prototype audio feedback flagged small mobile card text (`Prototyping Document`). | Enlarged font hierarchy, dark/light contrast refinement, and unified bottom nav bar. |
| Background Push Notifications (FCM + Cron) | Survey (`89.5%–92.2%`) and prototype users requested alerts when site is closed. | Firebase FCM Service Worker + `/api/cron/laundry-notifications` every 5 minutes. |
| Reject empty stock in AI menu planner | Manager observed fabricated prices (`150.20 TL`) when inventory was `0 kg`. | Enforced `HTTP 400` on empty stock and `0 TL` unit price for unstocked items. |
| Centralize ticket closure under Admin + Rating | Prototype recommendation streamlined repair closure while capturing feedback. | Manager advances `Açık -> İnceleniyor -> Çözüldü`; student provides Evet/Hayır rating. |
| Add Announcement Edit, Fix Laundry Cancel & Remember Me | Operational feedback required editing typos, instant slot cancellation, and persistent usernames. | Added `announcement_update`, fixed stale storage reads in `cancelAndPromoteLaundrySlot`, and fixed 30-day Remember Me. |

---

## 6. Out-of-Scope Decisions (What We Said "No" To)
1. **Online Dormitory Fee Payment / Virtual POS (Rejected):** Excluded due to 4-week timeline, `0 TL` budget constraint, scope creep prevention, and BDDK/PCI-DSS financial regulations.
2. **2D-to-3D Image Conversion Software & Law Firm Accounting (Discarded during Exploration):** High technical risk or lack of client budget commitment (`Brainstorming Document`).
3. **Public Self-Registration (`Sign-Up`) (Discarded):** Violated private dormitory security policy.
4. **Deferred Survey Enhancements (Phase 2):** Anonymous suggestion/complaint box and study room occupancy sensors deferred beyond MVP.

---

## 7. Domain & Technical Glossary

| Term | Definition |
| :--- | :--- |
| **Asil Randevu (Primary Slot)** | Confirmed laundry reservation holding exclusive machine access during a scheduled slot. |
| **Yedek Sıra (Standby Waitlist)** | Ordered standby queue (`#1`, `#2`) triggered when a slot is occupied; `#1` auto-promotes when primary cancels. |
| **Kritik Eşik (Critical Threshold)** | Minimum ingredient inventory threshold triggering kitchen stock shortage alerts. |
| **Multi-Tenant Isolation** | Logical separation of each dormitory's records via `yurt_id` across shared database tables. |
| **RLS (Row Level Security)** | PostgreSQL row/table security policies blocking direct anonymous (`anon`) access (`HTTP 401`). |
| **HttpOnly Cookie** | Server-signed session cookie unreachable via client JavaScript (`document.cookie`), mitigating XSS token theft. |
| **User Enumeration** | Authentication/reset flaw where response status (`404` vs `200`) reveals whether an email exists. |
| **Scope Creep** | Unapproved addition of features beyond the signed Project Charter boundaries. |
| **WBS / CPM** | Work Breakdown Structure and Critical Path Method (`0` slack longest path) used for schedule & cost control. |
