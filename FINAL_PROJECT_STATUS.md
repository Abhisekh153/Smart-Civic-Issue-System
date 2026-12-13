# SMART CIVIC ISSUE SYSTEM (Civic Lens) — Final Project Status

**Institution:** Tezpur University — Master of Computer Applications (MCA 3rd Semester Minor Project)  
**Branch:** `feature/supabase-integration`  
**Date:** 2026-12-14

---

## 1. Actual Implemented Features

### Mobile Application (React Native + Expo, `mobile/`)
- **Supabase Authentication:** Citizen registration (`SignupScreen.tsx`), login (`LoginScreen.tsx`), persistent session (`AsyncStorage` in `mobile/app/config/supabase.ts`), profile view, and logout (`ProfileScreen.tsx`).
- **Civic Issue Reporting (`ReportScreen.tsx`):**
  - Multi-image capture and gallery selection (up to 5 JPEG/PNG/WebP images, 10 MB limit) using `expo-image-picker` and `expo-file-system/legacy` (`ArrayBuffer` upload).
  - GPS coordinate capture (`expo-location`).
  - Category selection (`Road damage`, `Garbage`, `Water supply`, `Streetlights`, `Drainage`, `Public safety`, `Other`) and severity selection (`low`, `medium`, `high`, `critical`).
  - Optional AI-assisted image + description analysis (`analyze_report` Supabase Edge Function) with manual review/edit before submission and automatic temporary image cleanup.
  - Photo-first upload and server-side trigger synchronization (`civic_start` / `civic_cover_image_sync`) to prevent orphaned reports or storage objects.
- **Citizen Report Tracking (`ReportsScreen.tsx`):** Lists authenticated citizen's own reports with private signed image URLs and real-time status badges.

### Web Admin Dashboard & Citizen Web Portal (`admin_dashboard/` + `backend/shared_app.py`)
- **Dedicated Admin Login (`/admin`, `login.html`):** Authenticates via Supabase Auth and verifies administrator membership in `public.civic_admins`.
- **Citizen Web Portal (`/citizen`, `citizen-login.html`, `citizen-portal.html`, `report-issue.html`):** Citizen registration, login, report submission with photo and Leaflet map pin, and status timeline tracking.
- **Dashboard Overview (`dashboard.html`):** Live KPI cards (`Total`, `Submitted`, `Under Review`, `In Progress`, `Resolved`, `Rejected`), Chart.js category & status charts, recent complaints, and recent activity feed.
- **Complaint Management (`complaints.html`, `complaint-details.html`):** Search, filter by category/status, sort by date, inspect private photographs via Flask proxy (`/api/photo/<uuid>`), view GPS pins on Leaflet.js + OpenStreetMap, update status (`civic_change` RPC), add admin remarks, and view immutable status timeline (`civic_events`).
- **Citizen Directory (`citizens.html`):** Admin-only citizen list and per-citizen complaint history via `civic_people()` RPC.
- **Reports & Analytics (`reports.html`):** Category, status, and monthly trend charts + formula-injection-safe CSV export (`/api/admin/reports/export-csv`).

---

## 2. Remaining Incomplete Features
- **Live End-to-End Staging Run:** Needs manual execution of `04_Final_Integration.sql`, admin UUID insertion into `civic_admins`, `.env` / `mobile/.env` configuration with your Supabase credentials, and live verification across mobile + web.
- **Live Gemini AI Invocation:** `analyze_report` Edge Function must be deployed to Supabase with `GEMINI_API_KEY` secret configured to run live AI image analysis.
- **Mobile Timeline Remarks View:** `ReportsScreen.tsx` currently displays the live `status` from `civic_reports`; displaying detailed `civic_events` remarks on mobile can be added after the core demo if desired.

---

## 3. Database Tables & Relationships (Supabase PostgreSQL)
- **`auth.users`** *(Supabase managed)*: Authenticated citizen and administrator accounts.
- **`public.civic_admins`**: `user_id (PK, FK → auth.users.id)`, `created_at`. Distinguishes administrators from citizens.
- **`public.civic_reports`**: `id (PK, uuid)`, `user_id (FK → auth.users.id)`, `description`, `image_path`, `latitude`, `longitude`, `address`, `category`, `severity`, `status`, `created_at`.
- **`public.civic_report_images`**: `id (PK, uuid)`, `report_id (FK → civic_reports.id)`, `user_id (FK → auth.users.id)`, `image_path`, `sort_order`, `created_at`.
- **`public.civic_events`**: `id (PK, bigint)`, `report_id (FK → civic_reports.id)`, `old_status`, `new_status`, `admin_remark`, `updated_at`.
- **Storage (`civic-reports` private bucket):** Stores citizen-uploaded JPEG/PNG/WebP images up to 10 MB under `<user_id>/...`.

---

## 4. Technology Stack
- **Mobile Frontend:** React Native `0.88.2`, Expo `~58.1.3`, TypeScript `~6.0.3`, `@supabase/supabase-js`
- **Web Frontend:** HTML5, CSS3, Vanilla JavaScript, Chart.js 4.4, Leaflet.js 1.9 + OpenStreetMap, Font Awesome 6
- **Backend Server:** Python 3.12, Flask 3.0.3, `requests`
- **Database, Auth & Storage:** Supabase (PostgreSQL with Row Level Security, Supabase Auth, Supabase Private Storage)
- **AI Edge Function:** Deno / TypeScript Supabase Edge Function calling Google Gemini (`gemini-2.5-flash`)

---

## 5. Actual AI Model & Integration Status
- **Implementation:** `mobile/supabase/functions/analyze_report/index.ts` authenticates the citizen Bearer token, downloads up to 5 images from the private `civic-reports` bucket using server-side credentials, and calls `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent` with `responseMimeType: "application/json"`.
- **Fixes Applied:** Resolved duplicate `supabaseUrl` / `publishableKey` declarations, added compatibility for both `SUPABASE_PUBLISHABLE_KEYS`/`SUPABASE_SECRET_KEYS` and `SUPABASE_ANON_KEY`/`SUPABASE_SERVICE_ROLE_KEY`, and updated the invalid `gemini-3.8-flash` model string to `gemini-2.5-flash`.
- **Fallback Behavior:** If Gemini is unavailable or not deployed, `ReportScreen.tsx` alerts the user and still allows manual editing and submission without fake AI responses.
- **Live Status:** **Not yet tested live**; requires `supabase functions deploy analyze_report` and setting `GEMINI_API_KEY` in Supabase Edge Function secrets.

---

## 6. Actual Testing Results
- **Python Syntax Check (`py_compile` on `backend/shared_app.py`, `civic_setup/test_app.py`):** **PASSED** (exit code `0`)
- **Consolidated SQL Migration (`05_Complete_Integration.sql`):** Adds `departments` (7 seeded departments), `department_officers`, `civic_admins`, `complaint_assignments`, `resolution_proofs`, extended `civic_events`, `civic-resolutions` private storage bucket, and role-enforced RPCs.
- **Role-Based Web Portals:** Dedicated Admin Console (`dashboard.html`, `departments.html`, `complaints.html`, `complaint-details.html`) and Department Officer Portal (`department-dashboard.html`, `department-complaints.html`, `department-complaint-details.html`).
- **Mocked Supabase Flask Suite (`.\venv\Scripts\python.exe civic_setup\test_app.py`):** **PASSED** (`Mock web checks passed`, exit code `0`)
- **Web JS Syntax Check (`node --check` on `admin_dashboard/js/*.js`):** **PASSED** (`JS_SYNTAX_OK`, exit code `0`)
- **TypeScript Check (`npx.cmd tsc --noEmit` in `mobile/`):** **PASSED** (`TSC_EXIT:0`)
- **Expo Dependency Check (`npx.cmd expo install --check` in `mobile/`):** **PASSED** (`Dependencies are up to date`, `EXPO_CHECK_EXIT:0`)
- **Live Supabase / Mobile E2E Tests:** **Pending** (requires `SUPABASE_URL` & `SUPABASE_PUBLISHABLE_KEY` in `.env`, `04_Final_Integration.sql` execution in Supabase SQL Editor, and live Expo runtime).

---

## 7. Screenshot Requirements for Project Report
1. Supabase Table Editor (`civic_reports`, `civic_report_images`, `civic_admins`, `civic_events`) and `civic-reports` Storage bucket policies.
2. Mobile App — Sign Up / Login screen.
3. Mobile App — Report Issue screen (photo selected, GPS captured, optional AI analysis / manual fields).
4. Mobile App — My Reports screen (showing submitted report, photo, and updated status).
5. Web Admin Login (`/admin`) and Citizen Portal (`/citizen`).
6. Web Admin Dashboard (`dashboard.html`) with live KPI cards and Chart.js visualizations.
7. Web Complaint Details (`complaint-details.html`) showing private evidence photo, Leaflet.js map pin, status update, and timeline remarks.
8. Web Citizens (`citizens.html`) and Reports (`reports.html`) with CSV export.

---

## 8. Exact Windows PowerShell Commands to Run Everything

**Terminal 1 — Flask Backend & Web Dashboard:**
```powershell
cd "c:\Users\asus\Desktop\MCA\MCA sem 3\Smart-Civic-Issue-System"
.\venv\Scripts\python.exe -m pip install -r backend\requirements.txt
.\venv\Scripts\python.exe civic_setup\test_app.py
$env:SUPABASE_URL = "https://YOUR-PROJECT-REF.supabase.co"
$env:SUPABASE_PUBLISHABLE_KEY = "sb_publishable_REPLACE"
.\venv\Scripts\python.exe backend\shared_app.py
```

**Terminal 2 — Expo Mobile App:**
```powershell
cd "c:\Users\asus\Desktop\MCA\MCA sem 3\Smart-Civic-Issue-System\mobile"
$env:EXPO_PUBLIC_SUPABASE_URL = "https://YOUR-PROJECT-REF.supabase.co"
$env:EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_REPLACE"
npm.cmd ci
npx.cmd expo start --clear
```

---

## 9. Manual Supabase Steps Remaining
1. Run `mobile/supabase/migrations/04_Final_Integration.sql` in Supabase SQL Editor.
2. Insert your admin user UUID into `public.civic_admins`:
   ```sql
   insert into public.civic_admins(user_id)
   values ('ADMIN-UUID-HERE')
   on conflict do nothing;
   ```
3. Run `civic_setup/check.sql` in Supabase SQL Editor to verify RLS and RPCs.
4. (Optional for AI) Deploy `analyze_report` and set `GEMINI_API_KEY` in Supabase Edge Function secrets.

---

## 10. Known Limitations
- Web dashboard KPIs and CSV export aggregate rows in Flask memory (suitable for university/pilot scale).
- Legacy local SQLite/MySQL data in `backend/app.py` is separate from Supabase and not auto-migrated.
- `civic-reports` private images are proxied through Flask (`/api/photo/<uuid>`) for web admins and via 1-hour signed URLs on mobile.
