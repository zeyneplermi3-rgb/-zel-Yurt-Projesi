# Risk Management Plan, Risk Register & Fishbone Root-Cause Analysis
**Course:** SENG211 Software Project Management • AYBU Software Engineering  
**Project Name:** Yurtify - Dormitory Management System and Student Portal (DMS)  
**Date:** 24.12.2026  
**Project Manager:** Zeynep Lermi • **Team:** Zeynep Lermi, Anna Demkiv

---

## 1. Risk Scoring Methodology
Risks combine **Charter operational risks** (from the signed Project Charter PDF) with **technical, security, and schedule risks** discovered during development. Score = `Probability (1-5) × Impact (1-5)`.

---

## 2. Detailed Risk Register Table

| Risk ID | Category | Risk Description (Charter & Technical) | Prob | Impact | Score | Severity | Proactive Mitigation Strategy | Reactive Contingency Plan | Status |
| :--- | :--- | :--- | :---: | :---: | :---: | :---: | :--- | :--- | :--- |
| **RSK-01** | Security (OWASP A01) | Unauthenticated API access or open Supabase `Anon Key` REST queries (`USING true`). | 4 | 5 | **20** | Critical | Migrate all queries to `/api/portal/*` with `HttpOnly` HMAC cookies; apply `supabase_rls_hardening.sql`. | Rotate `SUPABASE_SERVICE_ROLE_KEY`, inspect logs, and re-run automated `HTTP 401` audit. | **Closed & Verified Live** |
| **RSK-02** | Scope Creep | Complex out-of-scope requests (Online POS Payment, 2D-to-3D software) threaten deadline. | 4 | 4 | **16** | High | Enforce Charter boundaries; reject high-risk/unfunded proposals during elicitation. | Defer non-core enhancements (study room sensors, anonymous box) to Phase 2 roadmap. | **Controlled** |
| **RSK-03** | Concurrency / Logic | Double bookings in laundry scheduling or failure to cancel newly created reservations. | 4 | 4 | **16** | High | Interval overlap detection (`parseSlotMinutes`) + `Yedek Sıra (#N)` waitlist + unified state/storage cancellation. | Manager overrides/deletes conflicting booking; system auto-promotes Waitlist `#1`. | **Mitigated** |
| **RSK-04** | User Adoption | Residents or administrators may refuse or hesitate to adopt the digital platform (Charter Risk #2, #3). | 3 | 4 | **12** | High | Involve 6 students + 2 staff in early interviews/prototyping (`84.2%` survey approval); add push alerts & Dark/Light UI. | Provide illustrated onboarding guides and simplify sign-in with "Remember Me". | **Mitigated (21 Active Students)** |
| **RSK-05** | Resource / Domain | Delayed approvals or inability to fund custom domain/hosting resources (Charter Risk #5, #6). | 3 | 4 | **12** | High | Use `0 TL` free-tier cloud services (Vercel/Supabase/Firebase) and obtain formal Charter sign-off (`10.11.2026`). | Deploy immediately on `.vercel.app` staging URL while DNS propagates. | **Resolved (`www.yurtify.com.tr` Live)** |
| **RSK-06** | Data Integrity (AI) | AI meal planner outputs simulated recipes/costs when kitchen inventory is empty (`0 kg`). | 3 | 4 | **12** | High | Reject empty active stock (`HTTP 400`); enforce `0 TL` for unstocked items and disable dummy seed buttons. | Prompt manager to populate real `mutfak_stok` entries prior to plan generation. | **Closed & Verified Live** |
| **RSK-07** | Availability / Load | System slowdown or temporary crash under concurrent evening traffic (Charter Risk #4). | 2 | 4 | **8** | Medium | Deploy on Vercel edge/serverless architecture with rate-limiting on AI/auth routes and clean bundle sizing. | Enable instant Vercel rollback or upgrade shared tier if traffic scales beyond 40 beds. | **Monitored** |
| **RSK-08** | Connectivity | Residents or staff temporarily lack smartphone/Wi-Fi access (Charter Risk #1). | 2 | 3 | **6** | Medium | Support any mobile/desktop browser (`320px+` responsive), plus manager ability to book/log on student's behalf. | Dormitory administrator logs laundry or maintenance entries via Manager Panel. | **Controlled** |

---

## 3. Root-Cause Analysis: Fishbone (Ishikawa) Diagrams

### 3.1 Course Assignment Example: University Cafeteria Queue Bottleneck
Root-cause breakdown using the **6M Ishikawa Framework** (Manpower, Method, Machine/System, Material, Measurement, Environment):

```mermaid
flowchart LR
  HEAD["Effect: Long University Cafeteria Dining Queues"]
  MAN["Manpower (Insufficient serving counters at 12:00-13:00 peak; manual cashier bottleneck)"] --> HEAD
  MET["Method (Single serving line; no pre-order or attendance tracking)"] --> HEAD
  MAC["Machine & System (Slow card POS terminal; no live wait-time display)"] --> HEAD
  MAT["Material (Popular main dish runs out early causing line stalls and tray shortages)"] --> HEAD
  MEA["Measurement (No daily meal headcount forecast; kitchen estimates blindly)"] --> HEAD
  ENV["Environment (Simultaneous noon class dismissal; narrow tray-pickup corridor)"] --> HEAD
```

### 3.2 Yurtify Dormitory Mapping: How Each Branch Is Eliminated
- **Measurement:** Solved via Student "Varım/Yokum" (`yemek_katilim`) live attendance count visible to the Dining Hall Manager.
- **Material:** Solved via `mutfak_stok` inventory, critical threshold alerts, and real-stock AI Meal/Cost Planner.
- **Method & Machine:** Solved via conflict-free 70-minute laundry reservations, automatic `Yedek Sıra (#N)` promotion, and Firebase FCM push alerts (`89.5%–92.2%` survey demand).
- **Manpower:** Solved by eliminating manual notebook queue sheets and repeated WhatsApp menu/maintenance inquiries.
