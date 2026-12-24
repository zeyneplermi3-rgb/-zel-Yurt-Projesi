# Risk Management Plan, Risk Register & Fishbone Root-Cause Analysis
**Course:** SENG211 Software Project Management • AYBU Software Engineering  
**Project Name:** Yurtify - Dormitory Management System and Student Portal (DMS)  
**Date:** 24.12.2026  
**Authors:** Zeynep Lermi, Anna Demkiv

---

## 1. Risk Management Methodology
Risks were identified during Week 1 Charter planning, prototype reviews, and security audits. Each risk is scored on a **1–5 Probability** and **1–5 Impact** scale (`Risk Score = Probability × Impact`):
- **Critical / High (`12–25`):** Immediate architectural mitigation required.
- **Medium (`6–11`):** Monitored with contingency actions.
- **Low (`1–5`):** Accepted or handled through routine checks.

---

## 2. Detailed Risk Register Table

| Risk ID | Category | Risk Description | Prob (1-5) | Impact (1-5) | Score | Severity | Mitigation Strategy (Proactive) | Contingency Plan (Reactive) | Current Status |
| :--- | :--- | :--- | :---: | :---: | :---: | :---: | :--- | :--- | :--- |
| **RSK-01** | Security (OWASP A01) | Unauthenticated access to APIs or direct `Anon Key` reading/modifying Supabase tables (`yurtlar`, `ogrenciler`). | 4 | 5 | **20** | Critical | Migrate all DB access to server APIs (`/api/portal/*`), enforce HMAC `HttpOnly` cookies, and apply `supabase_rls_hardening.sql`. | Rotate `SUPABASE_SERVICE_ROLE_KEY`, check audit logs, and re-verify `HTTP 401` lockdown. | **Mitigated & Verified Live** |
| **RSK-02** | Scope Creep | Client requests complex out-of-scope modules (online fee collection / virtual POS) threatening the 4-week deadline. | 4 | 4 | **16** | High | Define strict Out-of-Scope boundaries in Project Charter (`01.11.2026`) and require formal change review. | Defer payment modules to post-course Phase 2 roadmap; communicate legal/BDDK constraints. | **Controlled (Rejected Out-of-Scope)** |
| **RSK-03** | Concurrency / Logic | Two students book the same washing machine and time slot simultaneously causing double-booking disputes. | 4 | 4 | **16** | High | Overlap interval validation (`parseSlotMinutes`) plus automatic `Yedek Sıra (#N)` standby queue. | Manager cancels duplicate slot; system auto-promotes Waitlist `#1` and sends push alert. | **Mitigated** |
| **RSK-04** | Data Integrity (AI) | AI meal planner returns fabricated menu items or estimated TL prices when kitchen stock is `0 kg`. | 3 | 4 | **12** | High | Reject empty active stock (`HTTP 400`) and enforce `0 TL` for unstocked ingredients; disable sample stock seeding. | Manager enters real stock items/prices before planning; recalculate cost summary. | **Mitigated & Verified Live** |
| **RSK-05** | Operational (Push) | Students fail to receive laundry turn/completion notifications when browser tabs are closed. | 3 | 4 | **12** | High | Register Firebase FCM Service Worker + run 5-minute GitHub Actions cron with `CRON_SECRET`. | Fallback to in-app live status badges (`Sırada`, `Yıkanıyor`, `Tamamlandı`) and browser toasts. | **Mitigated** |
| **RSK-06** | Schedule / Delay | Delays in receiving real student/room lists from dormitory administration during Week 1. | 3 | 3 | **9** | Medium | Provide structured data onboarding and allow manager self-service room/student CRUD forms. | Launch pilot with partial room batch and import remaining residents incrementally. | **Resolved (21 Students Active)** |
| **RSK-07** | Usability / Adoption | Mobile overflow, tiny typography, or inability to cancel a newly booked laundry slot discourages student adoption. | 3 | 3 | **9** | Medium | Enforce mobile-first `320px+` layout, `44x44px` touch targets, and unified live React/`localStorage` state sync. | Deploy rapid UI hotfix via Vercel and verify on mobile viewports. | **Mitigated** |
| **RSK-08** | Cost / Free Tier | Exceeding Supabase Free Tier (500 MB) or Vercel Hobby execution limits during growth. | 2 | 3 | **6** | Medium | Scope queries strictly by `yurt_id`, prune invalid FCM tokens automatically, and rate-limit AI endpoints. | Upgrade shared multi-tenant plan using per-dorm subscription fee (~$25/mo Supabase Pro). | **Monitored** |

---

## 3. Root-Cause Analysis: Fishbone (Ishikawa) Diagrams

### 3.1 Course Case Study: University Cafeteria Queue Problem
This Ishikawa diagram analyzes the root causes of long waiting queues at a university dining hall across the **6M framework** (Manpower, Method, Machine/Technology, Material, Measurement, Environment):

```mermaid
flowchart LR
  HEAD["Effect: Long University Cafeteria Dining Queues"]
  MAN["Manpower (Insufficient serving staff during peak 12:00-13:00 rush; slow manual cashier)"] --> HEAD
  MET["Method (Single serving line for all meals; no pre-order or digital meal ticket)"] --> HEAD
  MAC["Machine & System (Slow card reader POS; no live crowd/wait-time visibility)"] --> HEAD
  MAT["Material (Popular main dish runs out early causing serving pauses & tray shortages)"] --> HEAD
  MEA["Measurement (No attendance forecasting; kitchen guesses daily headcount)"] --> HEAD
  ENV["Environment (Overlapping lecture breaks at 12:00; narrow tray-pickup corridor)"] --> HEAD
```

### 3.2 Yurtify Application Case: Dormitory Meal & Laundry Bottlenecks Solved
Applying the same Ishikawa lens to **Özel Ankara Karahan Kız Öğrenci Yurdu** shows how each Yurtify module eliminates a specific root-cause branch:

| Fishbone Branch | Pre-Yurtify Root Cause | Yurtify Technical Countermeasure |
| :--- | :--- | :--- |
| **Manpower** | Manager spends hours answering repeated menu, laundry, and repair questions. | Self-service role-separated Student & Manager portals (`https://www.yurtify.com.tr`). |
| **Method** | Paper laundry sign-up sheets and informal WhatsApp announcements. | Digital 70-minute time slots with standby queue + editable/prioritized Announcement Board. |
| **Machine / System** | No automated reminder when wash cycles start or finish -> idle machines. | Firebase FCM Service Worker + 5-minute cron (`/api/cron/laundry-notifications`). |
| **Material** | Kitchen cooks blind portions or lacks visibility into critical ingredient shortages. | Kitchen Stock Inventory (`mutfak_stok`) + Critical Threshold Alarms + AI Menu/Cost Planner. |
| **Measurement** | Daily meal attendance headcount unknown before service hours. | Daily "Varım / Yokum" (`yemek_katilim`) live attendance tally + Google Analytics 4 logs. |
| **Environment** | Narrow evening service window (`18:00–19:00`) and shared room noise. | Dark Mode mobile-first UI + real-time dining status and calorie display. |
