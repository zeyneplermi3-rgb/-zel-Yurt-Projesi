# Project Plan, WBS, Critical Path (CPM) & Budget Analysis
**Course:** SENG211 Software Project Management • AYBU Software Engineering  
**Project Name:** Yurtify - Dormitory Management System and Student Portal (DMS)  
**Project Duration:** 4 Weeks Core Delivery (01.11.2026 – 01.12.2026) + December Hardening Sprint  
**Prepared By:** Zeynep Lermi, Anna Demkiv

---

## 1. Project Plan Overview
The project followed an iterative hybrid lifecycle combining a 4-week milestone plan (Project Charter baseline) with rapid post-demo feedback cycles in December 2026.

| Phase | Dates | Primary Objectives | Owners |
| :--- | :--- | :--- | :--- |
| **Phase 1: Initiation & Requirements** | 01.11 – 07.11.2026 | Charter endorsement, sponsor interviews, room/machine data collection, prototype UI & usability tests | Zeynep Lermi, Anna Demkiv |
| **Phase 2: Core Architecture** | 08.11 – 14.11.2026 | Supabase PostgreSQL schema, multi-tenant auth, Dining Menu & Announcements | Zeynep Lermi, Anna Demkiv |
| **Phase 3: Operational MVP** | 15.11 – 21.11.2026 | Conflict-free Laundry scheduling + Standby queue, Maintenance ticketing, mobile-first layout polish | Zeynep Lermi, Anna Demkiv |
| **Phase 4: Integration & Launch** | 22.11 – 01.12.2026 | Firebase FCM push notifications, GitHub Actions cron, GA4 analytics, Vercel production launch | Zeynep Lermi, Anna Demkiv |
| **Phase 5: Post-Delivery Enhancements & Security** | 02.12 – 24.12.2026 | AI Kitchen Stock & Cost Planner, calorie estimator, OWASP A01 server auth & RLS hardening, announcement editing | Zeynep Lermi, Anna Demkiv |

---

## 2. Work Breakdown Structure (WBS) with Time & Cost
Because this is a volunteer student engineering project, **direct cash outlay = 0 TL** (free-tier SaaS/PaaS infrastructure). To satisfy engineering project management accounting, each WBS package includes **estimated engineering effort (person-hours)** and **shadow/equivalent engineering cost** benchmarked at a junior software engineering rate of **400 TL / hour**.

| WBS ID | Work Package | Sub-Tasks | Estimated Effort (Hours) | Equivalent Engineering Value (TL) | Actual Cash Cost (TL) |
| :--- | :--- | :--- | :---: | :---: | :---: |
| **1.0** | **Project Initiation & Planning** | | **28 hrs** | **11,200 TL** | **0 TL** |
| 1.1 | Project Charter & Scope Definition | Stakeholder interviews, out-of-scope rules | 10 hrs | 4,000 TL | 0 TL |
| 1.2 | Prototyping & Usability Evaluation | Interactive mockup, 6-student + 1-admin session | 18 hrs | 7,200 TL | 0 TL |
| **2.0** | **Infrastructure & Data Modeling** | | **32 hrs** | **12,800 TL** | **0 TL** |
| 2.1 | Database Schema & Multi-Tenancy | Supabase tables, `yurt_id` isolation | 16 hrs | 6,400 TL | 0 TL |
| 2.2 | Authentication & Security Foundation | Roles, `HttpOnly` signed sessions, forgot-password | 16 hrs | 6,400 TL | 0 TL |
| **3.0** | **Core Functional Modules** | | **88 hrs** | **35,200 TL** | **0 TL** |
| 3.1 | Dining Menu, Attendance & Past Menus | Menu CRUD, calorie API, Varım/Yokum, ratings | 28 hrs | 11,200 TL | 0 TL |
| 3.2 | Laundry Scheduling & Waitlist Engine | Conflict check, 70-min slots, waitlist promotion, cancellation fix | 32 hrs | 12,800 TL | 0 TL |
| 3.3 | Maintenance, Rooms, Students & Announcements | Fault lifecycle, room capacity, announcement CRUD/edit | 28 hrs | 11,200 TL | 0 TL |
| **4.0** | **Automation, AI & Analytics** | | **48 hrs** | **19,200 TL** | **0 TL** |
| 4.1 | Firebase FCM Push & Cron Job | Service worker, admin SDK, 5-min GitHub cron | 20 hrs | 8,000 TL | 0 TL |
| 4.2 | AI Kitchen Stock & Cost Planner | Real DB stock integration, cost summary, low-stock alerts | 18 hrs | 7,200 TL | 0 TL |
| 4.3 | Google Analytics 4 & SuperAdmin Dashboard | Live activity logging, GA4 event hooks | 10 hrs | 4,000 TL | 0 TL |
| **5.0** | **QA, Security Hardening & Closure** | | **44 hrs** | **17,600 TL** | **0 TL** |
| 5.1 | OWASP A01 Audit & Server Migration | Move queries to `/api/portal/*`, revoke `anon` RLS | 24 hrs | 9,600 TL | 0 TL |
| 5.2 | Documentation, UAT & Presentation | SRS, Budget, Risk, QA, UML, Slide Deck | 20 hrs | 8,000 TL | 0 TL |
| **TOTAL** | **All WBS Packages** | | **240 hrs** | **96,000 TL** | **0 TL** |

---

## 3. Critical Path Method (CPM) Schedule Analysis

### 3.1 Activity Dependency Table (4-Week Core Baseline = 28 Days)

| Task ID | Activity | Predecessor | Duration (Days) | ES | EF | LS | LF | Slack (TF) | On Critical Path? |
| :---: | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **A** | Charter, Requirements & Prototype Interviews | - | 5 | 0 | 5 | 0 | 5 | **0** | **YES** |
| **B** | Database Schema & Server Auth Architecture | A | 5 | 5 | 10 | 5 | 10 | **0** | **YES** |
| **C** | Dining Menu, Announcements & Student/Room CRUD | B | 6 | 10 | 16 | 10 | 16 | **0** | **YES** |
| **D** | Maintenance Ticketing & Rating Workflow | B | 4 | 10 | 14 | 12 | 16 | 2 | No |
| **E** | Laundry Scheduling Engine & Standby Waitlist | C, D | 5 | 16 | 21 | 16 | 21 | **0** | **YES** |
| **F** | Firebase Push Notifications & GA4 Integration | C | 3 | 16 | 19 | 18 | 21 | 2 | No |
| **G** | Integration, OWASP A01 Security Testing & UAT | E, F | 5 | 21 | 26 | 21 | 26 | **0** | **YES** |
| **H** | Production Deployment, Handover & Closure | G | 2 | 26 | 28 | 26 | 28 | **0** | **YES** |

**Critical Path:** `A -> B -> C -> E -> G -> H`  
**Minimum Total Project Duration:** `5 + 5 + 6 + 5 + 5 + 2 = 28 Days` (Zero schedule float on critical activities).

### 3.2 Critical Path Network Diagram

```mermaid
flowchart LR
  A["A: Charter & Req (5d)"] --> B["B: DB & Auth (5d)"]
  B --> C["C: Dining & Admin (6d)"]
  B --> D["D: Maintenance (4d)"]
  C --> E["E: Laundry Engine (5d)"]
  D --> E
  C --> F["F: FCM & GA4 (3d)"]
  E --> G["G: QA & Security (5d)"]
  F --> G
  G --> H["H: Go-Live & Handover (2d)"]
```

---

## 4. Cost Modeling Methodology (Exam & Defense Rationale)

### 4.1 Selected Estimation Methods
To ensure accurate and defensible estimation, two complementary software engineering cost models were applied:

1. **Primary Method — Bottom-Up WBS Estimation:**
   - Every feature was decomposed into granular WBS sub-tasks (`1.1` through `5.2`), estimated in engineering person-hours by the two developers, and rolled up to **240 person-hours** (`2` developers × `~30 hours/week` over the sprint cycle).
   - **Why chosen:** Small, well-defined scope with an experienced full-stack team makes bottom-up work-package summation significantly more accurate than coarse top-down analogies.
2. **Cross-Check Method — Basic COCOMO (Organic Mode):**
   - For small teams building familiar web applications, Basic COCOMO Organic formula is:
     - $Effort = 2.4 \times (KLOC)^{1.05}$ person-months
     - Assuming ~`5.5 KLOC` of original handwritten application logic (excluding generated lockfiles/dependencies):
     - $Effort \approx 2.4 \times (5.5)^{1.05} \approx 14.35$ person-months (industry baseline) — adjusted via Productivity Factor (AI-assisted scaffolding + Next.js/Supabase managed PaaS reuse factor of `~0.105`) yields **~1.5 person-months** (`240 hours`), aligning closely with our Bottom-Up WBS estimate.

---

## 5. Detailed Budget Plan & Cost Breakdown

### 5.1 Actual Cash Budget (`0 TL` Constraint Compliance)

| Expense Item | Provider / Tier | Monthly Fee (TL) | Project Period Cost | Notes |
| :--- | :--- | :---: | :---: | :--- |
| Web Hosting & Serverless API | Vercel Hobby Tier | 0 TL | 0 TL | Automated GitHub deploys |
| Relational Database & Storage | Supabase Free Tier | 0 TL | 0 TL | Up to 500 MB DB, sufficient for 20–40 bed dorms |
| Push Notification Delivery | Firebase Spark Plan | 0 TL | 0 TL | Unlimited FCM messages |
| Scheduled Cron Automation | GitHub Actions Public/Free | 0 TL | 0 TL | 5-minute interval cron workflow |
| Analytics & Monitoring | Google Analytics 4 | 0 TL | 0 TL | Standard event tracking |
| **Total Direct Cash Budget** | | **0 TL** | **0 TL** | Domain renewal (`yurtify.com.tr`) funded externally outside software fee |

### 5.2 Commercialization / Post-Course Operating Cost Estimate (Per Dormitory)
For commercial scaling beyond a single pilot dormitory (e.g., onboarding 5+ private dormitories of 20–40 beds each):
- **Infrastructure Upgrade Trigger:** Only needed if concurrent traffic exceeds Vercel Hobby or Supabase Free limits (~$25/mo Supabase Pro + $20/mo Vercel Pro shared across tenants).
- **Development Amortization (96,000 TL equivalent value):** Recoverable at ~1,500 TL/month per dormitory over 12–16 months across 5 client dormitories.
