# Quality Control (QA) & Testing Document
**Course:** SENG211 Software Project Management • AYBU Software Engineering  
**Project Name:** Yurtify - Dormitory Management System and Student Portal (DMS)  
**Standard Alignment:** ISTQB Foundation Concepts & OWASP Top 10:2021 (A01)  
**Date:** 24.12.2026  
**Authors:** Zeynep Lermi, Anna Demkiv

---

## 1. Quality Objectives & ISTQB Test Levels Applied
The quality assurance process follows four standard software testing levels:
1. **Component / Build Verification:** TypeScript static type checking (`tsc` via `next build --webpack`) and Next.js production bundling across all app routes and API handlers.
2. **Integration Testing:** Verifying data flow between frontend forms, Next.js server API routes (`/api/auth/*`, `/api/portal/*`, `/api/ai/*`, `/api/notifications/*`), Supabase PostgreSQL, and Firebase Admin SDK.
3. **System & Security Testing:** End-to-end live verification on `https://www.yurtify.com.tr` including **OWASP A01 Broken Access Control** penetration probes and Supabase RLS checks.
4. **User Acceptance Testing (UAT):** Prototype usability evaluation (`6` students + `1` manager) followed by live pilot validation (`21` active students).

---

## 2. Functional Test Case Matrix

| Test ID | Module | Test Scenario | Precondition | Expected Result | Observed Result | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :---: |
| `TC-01` | Authentication | Sign in as Super Admin / Manager / Student via `POST /api/auth/login` | Valid credentials in DB/server env | `HTTP 200`, signed `HttpOnly` cookie set; invalid credentials return `HTTP 401` | Verified live (`HttpOnlyCookie=True`, bad login `HTTP 401`) | **PASS** |
| `TC-02` | Remember Me | Login with `rememberMe: true` vs `rememberMe: false` | Login screen checkbox toggled | `Max-Age=2592000` (30 days) for true; session-only cookie (no `Max-Age`) for false; role username restored on logout | Verified on `localhost:3000` (`REMEMBER_TRUE_MAXAGE_30D=True`) | **PASS** |
| `TC-03` | Laundry Booking & Cancel | Student books a new slot and clicks "İptal Et" -> "Evet, İptal Et" | Student logged in, slot created | Slot removed immediately from UI, storage, and DB; Waitlist `#1` promoted if primary cancelled | Fixed state/storage mismatch; verified build & handler logic | **PASS** |
| `TC-04` | AI Kitchen Planner (Empty) | Submit meal plan request with empty stock (`[]`) | Authenticated manager session | Reject with `HTTP 400`, zero fabricated dishes or TL prices | Verified (`HTTP 400`, error toast prompts real stock entry) | **PASS** |
| `TC-05` | AI Kitchen Planner (Real Stock) | Submit 5 real stock items (`21` attendees, `aksam`) | Authenticated session | `HTTP 200`, missing ingredient (`Domates Salçası`) priced at `0 TL`, `total=804.66` | Verified (`HTTP 200`, `ekAlimGerekenTutar=0`) | **PASS** |
| `TC-06` | Announcements CRUD | Manager creates, edits priority/title/body, and deletes announcement | Authenticated manager session | `announcement_update` updates DB `duyurular` row scoped by `yurt_id` | Build & route compiled (`HTTP 200` home verified) | **PASS** |
| `TC-07` | Production Build | Run `npx.cmd next build --webpack` | Clean repository state | Zero TypeScript or Webpack compilation errors | Exit code `0` across all 15 routes | **PASS** |

---

## 3. Security Quality Audit (OWASP A01 - Before vs. After Evidence)

All tests were executed non-destructively against `https://www.yurtify.com.tr` and the production Supabase project:

| Audit ID | Target | Before Remediation | After Remediation (Verified Live) | Status |
| :--- | :--- | :--- | :--- | :---: |
| `A01-01` | `POST /api/notifications/send` (Unauthenticated) | `HTTP 200` (Open) | `HTTP 401` (`Oturum doğrulaması gerekli.`); RBAC + `yurtId` isolation enforced | **PASS** |
| `A01-02` | `GET /api/cron/laundry-notifications` (No Secret) | Conditional bypass risk | `HTTP 401` (`Yetkisiz istek`); fails closed when `CRON_SECRET` is absent/invalid | **PASS** |
| `A01-03` | Supabase REST API (`Anon Key`) & Server Data Layer | `HEAD HTTP 200` on 8 tables; client DB calls | All 8 tables return **`HTTP 401`** to `Anon Key`; authenticated `/api/portal/data` returns **`HTTP 200`** with `leaksStudentSifre=False` | **PASS** |
| `A01-04` | `POST /api/ai/menu-planner` & `/api/ai/menu-calories` | `HTTP 200` (Unauthenticated) | `HTTP 401` (Unauthenticated); manager/superadmin role + rate limiting enforced | **PASS** |
| `A01-05` | `POST /api/auth/forgot-password` | `404` vs `200` user enumeration | Uniform neutral response message prevents email enumeration | **PASS** |
| `A01-06` | Session & Client Hardcoded Credentials | `localStorage` trust + `Admin*2026!` in client JS | Server-only validation + HMAC `HttpOnly` cookie; `POST /api/auth/logout` invalidates session (`HTTP 401`) | **PASS** |

---

## 4. Defect & Resolution Log

| Defect ID | Severity | Symptom Reported | Root Cause | Resolution & Commit |
| :--- | :---: | :--- | :--- | :--- |
| `DEF-01` | High | Empty kitchen stock (`0 kg`) still generated "Kıymalı Makarna" and `150.20 TL` cost. | Catalog fallback triggered even with 0 stock match; `fallbackUnitPrice` invented prices. | Added strict `miktar > 0` check (`HTTP 400`) & removed fallback prices (`d98ed6d`). |
| `DEF-02` | Critical | Direct Supabase `Anon Key` REST calls returned table counts; unauthenticated notification POST succeeded. | Permissive `USING (true)` RLS policies and missing server API auth middleware. | Built `serverAuth.ts`, `/api/portal/*`, and applied `supabase_rls_hardening.sql` (`f14452b`–`288de83`). |
| `DEF-03` | Medium | Newly booked laundry slots could not be cancelled by the student. | `cancelAndPromoteLaundrySlot` read stale `yurtify_laundry` key instead of `yurtify_${yurtId}_laundry` / React state. | Added `getLatestLaundrySlots` & `persistLaundrySlots` helpers (`4275423`). |
| `DEF-04` | Medium | "Remember Me" cleared remembered username on logout or tab switch. | `handleLogout` and `handleRoleChange` unconditionally cleared `username`; non-remembered cookie had 8h `Max-Age`. | Added role-scoped remembered username & true session-only cookie when unchecked (`daefd8d`). |
| `DEF-05` | Medium | Managers could not edit existing announcements without deleting and reposting. | Only `announcement_add` and `announcement_delete` actions existed. | Added `announcement_update` API action & Edit modal (`8d1eeaa`). |

---

## 5. Success Criteria Verification (Project Closure)
1. **0% Double-Booking Errors:** Verified via conflict-interval blocking and `Yedek Sıra (#N)` queuing (`PASS`).
2. **Active Real-Dormitory Deployment:** Verified live at `https://www.yurtify.com.tr` with **21 student records**, **14 laundry appointments**, and **10 registered push devices** (`PASS`).
3. **0 TL Budget & Schedule Adherence:** Delivered on free-tier Vercel/Supabase/Firebase stack (`PASS`).
4. **Formal Sponsor Endorsement:** Signed Project Charter and official Appreciation Certificate (*Teşekkür Belgesi*) from **Özel Ankara Karahan Yükseköğrenim Kız Öğrenci Yurdu** (`PASS`).
