# Software Requirements Specification (SRS) & Glossary
**Course:** SENG211 Software Project Management • AYBU Software Engineering  
**Project Name:** Yurtify - Dormitory Management System and Student Portal (DMS)  
**Version:** 3.0 (Production Baseline)  
**Date:** 24.12.2026  
**Authors:** Zeynep Lermi, Anna Demkiv  
**Client / Sponsor:** Özel Ankara Karahan Yükseköğrenim Kız Öğrenci Yurdu (Aybüke Karahan)

---

## 1. Introduction & Purpose
This Software Requirements Specification (SRS) defines the functional requirements, non-functional requirements, epics, user stories, requirement validation practices, change history after customer demonstrations, explicitly rejected scope items, and a domain glossary for the **Yurtify** web platform (`https://www.yurtify.com.tr`).

---

## 2. System Scope & User Roles
The platform enforces strict role-based separation across three actors:
1. **Student (`ogrenci`):** Views daily menus and calorie estimates, submits meal attendance ("Varım/Yokum"), rates daily meals, books/cancels laundry slots or joins standby waitlists, reports and rates maintenance issues, and manages profile/notification preferences.
2. **Dormitory Manager (`yonetici`):** Manages rooms, student records, daily and archived meal menus, kitchen stock inventory and AI meal/cost planner, laundry machines and daily quotas, maintenance ticket statuses, and announcements (create/edit/delete).
3. **Super Administrator (`superadmin`):** Provisions and manages multi-tenant dormitories, reviews live usage analytics (Google Analytics 4 and user activity logs), and oversees platform operations. Access is intentionally hidden from the default student/manager login tabs (`?role=superadmin`).

---

## 3. Epics & User Stories (Role + Function + Goal)

| ID | Epic | User Story (`As a [Role], I want [Function] so that [Goal]`) | Acceptance Criteria |
| :--- | :--- | :--- | :--- |
| `US-01` | Authentication & Session | As a **Student or Manager**, I want a **Remember Me option with secure server-side login**, so that **I do not need to retype my username and password every visit while keeping my account secure**. | Signed `HttpOnly` cookie issued for 30 days when checked; client session restored securely. |
| `US-02` | Authentication & Recovery | As a **User**, I want a **temporary password reset flow via email**, so that **I can regain access within 30 minutes if I forget my credentials**. | Temporary 8-character CSPRNG password expires in 30 min; neutral HTTP 200 response prevents user enumeration. |
| `US-03` | Dining & Attendance | As a **Student**, I want to **view today's breakfast/dinner menu with estimated calories and declare my attendance**, so that **I know meal times and help the kitchen cook the right quantity**. | Calories displayed cleanly; attendance upserts per student per day without duplicates. |
| `US-04` | AI Kitchen Planner | As a **Dormitory Manager**, I want an **AI menu, recipe, and cost planner driven strictly by real database stock and student headcount**, so that **I reduce food waste and avoid unexpected procurement costs**. | Rejects empty stock (`HTTP 400`); missing stock items show `0 TL` instead of fabricated prices; supports one-click stock deduction and critical threshold alerts. |
| `US-05` | Laundry Scheduling | As a **Student**, I want to **book an available washer/dryer slot, cancel my slot, or enter a standby queue when full**, so that **conflicts are avoided and empty slots are filled fairly**. | Overlapping time slots block duplicate primary bookings and assign `Yedek Sıra (#N)`; cancellation promotes `#1` automatically and sends push alerts. |
| `US-06` | Maintenance Tracking | As a **Student**, I want to **submit categorized room fault tickets and track their live progress**, so that **I know when repairs are under review or resolved**. | Tickets progress `Açık` -> `İnceleniyor` -> `Çözüldü`; satisfaction rating recorded upon resolution. |
| `US-07` | Announcements | As a **Dormitory Manager**, I want to **create, edit, prioritize (`Normal`, `Önemli`, `Acil`), and delete announcements**, so that **students always see accurate up-to-date notices**. | Updates sync to database immediately and appear on both manager and student portals. |
| `US-08` | Push Notifications | As a **Student**, I want **real-time push notifications even when the website tab is closed**, so that **I never miss my laundry turn, urgent notice, or menu update**. | Firebase FCM Service Worker + 5-minute GitHub Actions cron delivers background alerts. |

---

## 4. Detailed Functional & Non-Functional Requirements

### 4.1 Functional Requirements (`FR`)
- **FR-01 (Multi-Tenant Isolation):** All database queries and mutations must scope records strictly by `yurt_id`. Students and managers of Dorm A cannot view or alter Dorm B data.
- **FR-02 (Server-Side Auth & RBAC):** Login, logout, session validation, data fetching (`/api/portal/data`), and mutations (`/api/portal/mutate`) must verify signed `HttpOnly` cookies on the server.
- **FR-03 (Real-Data Integrity):** All dashboards, analytics, and AI plans must derive values solely from Supabase tables; fallback hardcoded arrays or mock prices are forbidden.
- **FR-04 (Laundry Queue Automation):** Automated background jobs (`/api/cron/laundry-notifications`) must transition scheduled slots (`Sırada` -> `Yıkanıyor` -> `Tamamlandı`) using Europe/Istanbul time and notify owners 15 minutes before start and upon completion.
- **FR-05 (Collapsible AI & Inventory UI):** Managers must be able to collapse/expand AI planner controls, close AI outputs, and toggle inventory cards cleanly on mobile and desktop screens.

### 4.2 Non-Functional Requirements (`NFR`)
- **NFR-01 (Mobile-First Responsiveness):** All views must support `320px–480px` mobile viewports with zero horizontal overflow and minimum `44x44px` touch targets.
- **NFR-02 (Security - OWASP A01):** Unauthenticated requests to private APIs and direct `Anon Key` database access must fail closed (`HTTP 401`). Plaintext passwords (`sifre`, `admin_sifre`) must never be returned in data payloads.
- **NFR-03 (Availability & Deployment):** Hosted on Vercel with automated GitHub CI deployments; target API response latency under `500 ms` for standard CRUD operations.
- **NFR-04 (Zero Emoji UI Policy):** System UI and deliverables use crisp vector SVGs and clean typography without emojis.

---

## 5. Requirement Validation & Requirement Management

### 5.1 Requirement Validation Process
1. **Interactive Prototype Walkthrough:** Evaluated with **6 private dormitory students and 1 dormitory administrator** (Aybüke Karahan) using structured questions and recorded usability feedback.
2. **Pilot Production UAT:** Verified live on `https://www.yurtify.com.tr` with **21 active student accounts**, room inventories, laundry schedules, and menu publications.
3. **Security & Data Audit:** Automated probes verified that empty stock never produces fabricated recipes/prices and unauthenticated calls receive `HTTP 401`.

### 5.2 Requirement Management & Post-Demo Change Log
All post-demo requirement changes were traced via Git commits and validated before production deployment:

| Change Request | Trigger / Client Reason | Resulting System Change |
| :--- | :--- | :--- |
| Hide Super Admin button on default login screen | Prevented student confusion and reduced unnecessary exposure of administrative entry. | Restricted Super Admin login selector to `?role=superadmin`. |
| Add Push Notifications when site is closed | Students missed urgent water/power announcements and laundry completion times. | Integrated Firebase FCM, Service Worker, and 5-minute cron scheduling. |
| Remove fallback pricing in AI planner | Empty kitchen stock (`0 kg`) produced simulated costs (`150.20 TL`), distorting accounting. | Enforced strict DB stock check (`HTTP 400` when empty) and `0 TL` for unstocked items. |
| Enable Announcement Editing & Fix Laundry Cancellation | Typographical corrections were cumbersome and newly booked laundry slots could not cancel cleanly due to stale storage reads. | Added `announcement_update` API + Edit modal; unified live state/storage laundry persistence. |
| Fix "Remember Me" Persistence | Logging out or switching roles cleared remembered usernames on mobile/web. | Added role-scoped username persistence and 30-day `HttpOnly` cookie session restoration. |

---

## 6. Out-of-Scope Decisions (Features We Said "No" To)
During scope governance, the team explicitly rejected the following customer-discussed feature:
- **Rejected Feature:** **Online Dormitory Fee Payment & Virtual POS Collection**
- **Rationale:**
  1. **Scope & Schedule Protection:** Integrating payment gateways within a 4-week timeline risked delaying core operational modules (dining, laundry, maintenance).
  2. **Regulatory & Legal Compliance:** Handling financial transactions requires PCI-DSS compliance, BDDK-licensed payment intermediaries, and legal tax reconciliation outside an academic project's authority.
  3. **0 TL Budget Constraint:** Virtual POS transaction fees and merchant onboarding costs conflict with the volunteer 0 TL budget charter.

---

## 7. Glossary (Domain & Technical Terminology)

| Term | Definition |
| :--- | :--- |
| **Asil Randevu (Primary Slot)** | Confirmed primary laundry reservation holding exclusive machine access for a 70-minute (or 90-minute configured) window. |
| **Yedek Sıra (Standby Waitlist)** | Ordered waiting queue (`#1`, `#2`) formed when a desired laundry slot is already occupied; `#1` auto-promotes upon primary cancellation. |
| **Kritik Eşik (Critical Threshold)** | Minimum stock quantity configured per kitchen ingredient; triggers a low-stock alert when stock falls at or below this limit. |
| **Multi-Tenant Isolation** | Architectural pattern isolating each dormitory's students, rooms, menus, and stocks by `yurt_id` on shared infrastructure. |
| **RLS (Row Level Security)** | PostgreSQL security mechanism restricting table access by role/policy; hardened to deny direct anonymous (`anon`) REST queries. |
| **HttpOnly Cookie** | Server-set browser cookie inaccessible to client-side JavaScript (`document.cookie`), protecting signed session tokens from XSS theft. |
| **User Enumeration** | Vulnerability where login/password-reset error differences (`404` vs `200`) reveal whether an email exists in the database. |
| **Scope Creep** | Uncontrolled expansion of project requirements beyond approved charter boundaries without corresponding time or budget adjustments. |
| **WBS (Work Breakdown Structure)** | Hierarchical decomposition of total project scope into manageable work packages with time and effort estimates. |
| **CPM (Critical Path Method)** | Scheduling technique identifying the longest sequence of dependent tasks (`0` slack) that determines minimum project duration. |
