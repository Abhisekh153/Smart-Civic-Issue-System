# Civic Lens — Implementation Status

**Project:** Civic Lens – AI-Powered Civic Infrastructure Reporting System (Tezpur University MCA 3rd Semester Minor Project)  
**Branch:** `feature/supabase-integration`  
**Last Updated:** 2026-12-14

---

## 1. Completed Components

### A. Shared Supabase Backend (`backend/shared_app.py`)
- Connects Flask directly to Supabase Auth, PostgREST, and Private Storage using `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` (no service-role key required).
- Enforces `civic_admins` table check on all `/api/admin/*` routes (except `GET /api/admin/categories`).
- Stores JWT access tokens in `HttpOnly`, `SameSite=Lax` cookies (`civic` scoped to `/api`) and enforces `Origin` validation on `POST` requests.
- Supports:
  - Dedicated Admin Login (`/api/admin/login`), Session Check (`/api/admin/me`), and Logout (`/api/admin/logout`)
  - Citizen Registration (`/api/citizen/register`), Login (`/api/citizen/login`), and Logout (`/api/citizen/logout`)
  - Dashboard KPIs, Chart.js datasets, and Recent Activity (`/api/admin/dashboard/stats`, `/charts`, `/activity`, `/recent-complaints`)
  - Complaint Listing, Filtering, Search, Sorting, and Map Coordinates (`/api/admin/complaints`, `/locations`)
  - Complaint Details, Private Image Proxy (`/api/photo/<uuid:rid>`), Status Updates via `civic_change` RPC, and Status History (`/api/admin/complaints/<id>`, `/status`, `/history`)
  - Citizen Directory & Submission History via `civic_people` RPC (`/api/admin/citizens`, `/citizens/<id>`)
  - Analytics & Formula-Safe CSV Export (`/api/admin/reports/stats`, `/export-csv`)

### B. Web Frontend (`admin_dashboard/`)
- Updated for Supabase UUID complaint IDs, `'Rejected'` status support, `'Location unavailable'` handling when GPS coordinates are null, and clean Supabase email/password authentication (demo credential autofill removed).
- Preserves the existing Civic Intelligence visual design across Admin Dashboard and Citizen Web Portal.

### C. Incremental Supabase SQL Migration (`mobile/supabase/migrations/002_shared.sql`)
- Safe, idempotent migration designed for the existing Supabase schema (does **not** drop or recreate `civic_reports`, `civic_report_images`, or the `civic-reports` bucket):
  - Adds `civic_admins` (role-based admin registry) and `civic_events` (status audit log + admin remarks).
  - Applies least-privilege RLS policies on `civic_admins`, `civic_report_images`, `civic_events`, and admin read access on `civic_reports` & `storage.objects` (`civic-reports` bucket).
  - Adds `SECURITY DEFINER` RPCs `civic_people()` and `civic_change(rid, next_status, note)` plus triggers `civic_start()` and `civic_cover_image_sync`.

### D. Mobile Application (`mobile/`)
- Uses Supabase Auth (`LoginScreen.tsx`, `SignupScreen.tsx`, `ProfileScreen.tsx`) with AsyncStorage session persistence.
- `ReportScreen.tsx`: Camera & gallery multi-image upload (up to 5 photos) to private `civic-reports` bucket, GPS capture, category & severity selection, and `civic_reports` + `civic_report_images` insertion. Updated to supply `"Photo report"` description fallback for photo-only submissions and avoid failing on legacy `image_path` updates when RLS restricts citizen `UPDATE`.
- `ReportsScreen.tsx`: Fetches user reports from `civic_reports` + `civic_report_images` and generates 1-hour signed URLs for private photo viewing.

---

## 2. AI Edge Function Status (`mobile/supabase/functions/analyze_report/index.ts`)
- **Implementation Status:** Code is written to authenticate the user via Bearer token, validate up to 5 image paths, download images from private `civic-reports` storage using `SUPABASE_SERVICE_ROLE_KEY`, and send them to Google Gemini (`generateContent`) for structured JSON classification (`summary`, `suggestedDescription`, `category`, `severity`, `recommendedAction`, `confidence`).
- **Fixes Applied:** Added fallback to `Deno.env.get("SUPABASE_URL")` (standard Edge Function env var) and updated the invalid model string `gemini-3.8-flash` to `gemini-2.5-flash`.
- **Verification Status:** **Not yet tested live.** Requires deploying the Edge Function (`supabase functions deploy analyze_report`) and setting `GEMINI_API_KEY` in Supabase Edge Function secrets.

---

## 3. Pending Manual Steps (User Action Required)
1. Execute `mobile/supabase/migrations/002_shared.sql` in the Supabase SQL Editor.
2. Insert your designated Administrator user UUID into `public.civic_admins`.
3. Run `civic_setup/check.sql` in the Supabase SQL Editor to verify RLS and RPC behavior.
4. Set `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` in `.env` (and `mobile/.env` for Expo).
5. Verify live end-to-end mobile submission -> web admin status update -> mobile refresh, and optionally deploy `analyze_report` with `GEMINI_API_KEY`.
