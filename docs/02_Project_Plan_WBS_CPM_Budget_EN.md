# Project Plan, WBS, Critical Path (CPM) & Budget Analysis
**Course:** SENG211 Software Project Management • AYBU Software Engineering  
**Project Name:** Yurtify - Dormitory Management System and Student Portal (DMS)  
**Official Milestone Dates:** 30.09.2026 – 21.12.2026 (Charter Signed: 10.11.2026) + Post-Completion Security/AI Sprint (22.12 – 24.12.2026)  
**Project Manager:** Zeynep Lermi • **Team:** Zeynep Lermi, Anna Demkiv

---

## 1. High-Level Project Plan & Actual Milestone Alignment

| Phase / Milestone | Official Dates | Activities Completed | Lead Responsibilities |
| :--- | :--- | :--- | :--- |
| **M1: Team & Client Engagement** | 30.09 – 12.10.2026 | Field brainstorming, pivot to Dormitory DMS, initial sponsor agreement with Aybüke Karahan | Zeynep Lermi, Anna Demkiv |
| **M2: Analysis & Design Creation** | 17.10 – 26.10.2026 | 6 student + 2 staff interviews, Residents' Survey, Interface Analysis, Dark/Light mobile UI design | Anna Demkiv (Survey/Login/UI), Zeynep Lermi (PM/Menu/Maint/Settings) |
| **M3: Backend & Core Development** | 27.10 – 17.11.2026 | Signed Charter (`10.11.2026`), Supabase schema (`yurt_id` multi-tenancy), auth, dining, laundry, maintenance, announcements | Zeynep Lermi, Anna Demkiv |
| **M4: Testing, Prototyping & Issues** | 18.11 – 30.11.2026 | Prototype usability evaluation (6 students + 1 admin), Firebase FCM push integration, defect fixes | Anna Demkiv, Zeynep Lermi |
| **M5: Completion & Security Sprint** | 01.12 – 24.12.2026 | Live domain (`www.yurtify.com.tr`), GA4 analytics, AI kitchen stock planner, OWASP A01 server auth & RLS hardening, announcement edit, Remember Me fix | Zeynep Lermi, Anna Demkiv |

---

## 2. Work Breakdown Structure (WBS) with Time & Cost
Per Project Charter, this is a volunteer undergraduate engineering project with **0 TL cash fee**. To reflect true engineering effort in project management accounting, each WBS package records both **Person-Hours** and **Equivalent Engineering Cost** (`400 TL / hour` benchmark) alongside **0 TL Actual Cash Outlay**.

| WBS ID | Work Package | Sub-Tasks | Effort (Hours) | Equivalent Value (TL) | Actual Cash Cost (TL) |
| :--- | :--- | :--- | :---: | :---: | :---: |
| **1.0** | **Initiation, Field Research & Analysis** | | **36 hrs** | **14,400 TL** | **0 TL** |
| 1.1 | Brainstorming & Stakeholder Matrix | Field visits, Scope Statement, Charter endorsement (`10.11.2026`) | 12 hrs | 4,800 TL | 0 TL |
| 1.2 | Interviews, Survey & Interface Design | 6+2 interviews, quantitative survey graphs, Figma/UI dark-light mockups | 24 hrs | 9,600 TL | 0 TL |
| **2.0** | **Database & Security Architecture** | | **34 hrs** | **13,600 TL** | **0 TL** |
| 2.1 | Multi-Tenant PostgreSQL Schema | Supabase tables, `yurt_id` isolation, realtime config | 16 hrs | 6,400 TL | 0 TL |
| 2.2 | Role-Based Auth & Server Sessions | Student/Manager/SuperAdmin login, `HttpOnly` HMAC cookies, forgot-password | 18 hrs | 7,200 TL | 0 TL |
| **3.0** | **Core Functional Modules** | | **86 hrs** | **34,400 TL** | **0 TL** |
| 3.1 | Dining Menu, Attendance & Past Menus | Menu CRUD, calorie API, Varım/Yokum RSVPs, ratings, PastMenusPanel | 28 hrs | 11,200 TL | 0 TL |
| 3.2 | Laundry Scheduling & Waitlist | Conflict blocking, quotas, standby queue promotion, cancellation fix | 32 hrs | 12,800 TL | 0 TL |
| 3.3 | Maintenance, Rooms, Students & Announcements | Fault lifecycle, room capacity, student CRUD, announcement add/edit/delete | 26 hrs | 10,400 TL | 0 TL |
| **4.0** | **Automation, AI & Analytics** | | **44 hrs** | **17,600 TL** | **0 TL** |
| 4.1 | Firebase FCM Push & Cron Automation | Web/Admin SDK, service worker, 5-min GitHub Actions cron | 18 hrs | 7,200 TL | 0 TL |
| 4.2 | AI Kitchen Stock & Cost Planner | Real DB stock binding, recipe/cost planner, critical threshold alerts | 16 hrs | 6,400 TL | 0 TL |
| 4.3 | Google Analytics 4 & SuperAdmin View | GA4 tracking & live SuperAdmin activity monitoring | 10 hrs | 4,000 TL | 0 TL |
| **5.0** | **QA, OWASP Hardening & Handover** | | **40 hrs** | **16,000 TL** | **0 TL** |
| 5.1 | OWASP A01 Audit & Server Migration | `/api/portal/*` data proxy, Supabase `Anon Key` RLS revocation (`HTTP 401`) | 22 hrs | 8,800 TL | 0 TL |
| 5.2 | Documentation & Final Presentation | English SRS, WBS/CPM, Risk/Fishbone, QA, UML, Turkish Slide Deck | 18 hrs | 7,200 TL | 0 TL |
| **TOTAL** | **Complete Project Scope** | | **240 hrs** | **96,000 TL** | **0 TL** |

---

## 3. Critical Path Method (CPM) Analysis
Examining the core engineering schedule (`82` total elapsed days from `30.09.2026` to `21.12.2026`):

| ID | Activity | Predecessor | Duration (Days) | ES | EF | LS | LF | Slack (TF) | Critical? |
| :---: | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **A** | Team Selection & Client Engagement | - | 12 | 0 | 12 | 0 | 12 | **0** | **YES** |
| **B** | Requirements Analysis, Interviews, Survey & UI Design | A | 14 | 12 | 26 | 12 | 26 | **0** | **YES** |
| **C** | Database Schema, Auth & Core Portal Modules | B | 22 | 26 | 48 | 26 | 48 | **0** | **YES** |
| **D** | Prototype Evaluation & Dual-Theme UI Refinements | B | 12 | 26 | 38 | 36 | 48 | 10 | No |
| **E** | Prototype & System Testing, FCM Push & Defect Fixing | C, D | 14 | 48 | 62 | 48 | 62 | **0** | **YES** |
| **F** | Google Analytics 4 & Documentation Packaging | C | 10 | 48 | 58 | 52 | 62 | 4 | No |
| **G** | AI Stock Planner, OWASP A01 Security & Live Launch (`www.yurtify.com.tr`) | E, F | 20 | 62 | 82 | 62 | 82 | **0** | **YES** |

**Critical Path:** `A -> B -> C -> E -> G` (`82 Days`, `0` days slack). Any delay along `A, B, C, E, G` directly delays final project delivery.

```mermaid
flowchart LR
  A["A: Client & Team (12d)"] --> B["B: Analysis & UI Design (14d)"]
  B --> C["C: Core Backend & Modules (22d)"]
  B --> D["D: Prototype Testing (12d)"]
  C --> E["E: Integration, FCM & QA (14d)"]
  D --> E
  C --> F["F: GA4 & Docs (10d)"]
  E --> G["G: AI, OWASP A01 & Go-Live (20d)"]
  F --> G
```

---

## 4. Cost Modeling Methodology & Budget Analysis
1. **Primary Estimation Method — Bottom-Up WBS Summation:** Decomposed the system into 12 granular sub-packages (`1.1`–`5.2`), summed to **240 person-hours** (`96,000 TL` theoretical engineering value).
2. **Cross-Check Method — Basic COCOMO (Organic Mode):**
   - $Effort = 2.4 \times (KLOC)^{1.05}$ person-months
   - For `~5.5 KLOC` of original TypeScript/React/SQL logic, raw baseline `14.35` person-months adjusted by managed-PaaS + AI-assisted productivity factor (`~0.105`) yields `~1.5 person-months` (`240 hours`), validating the Bottom-Up estimate.
3. **Actual Cash Budget (`0 TL` Software Fee):**
   - Hosting (`Vercel Hobby`), Database (`Supabase Free`), Push (`Firebase Spark`), Cron (`GitHub Actions Free`), and Analytics (`GA4`) all incur **0 TL** recurring software cost; custom domain (`www.yurtify.com.tr`) was provisioned separately per Charter assumptions (`client/management provides domain resource`).
