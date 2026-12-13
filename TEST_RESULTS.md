# Civic Lens — Test Results

**Branch:** `feature/supabase-integration`  
**Test Date:** 2026-12-14  
**Environment:** Windows PowerShell, Python 3.12 (`.\venv\Scripts\python.exe`)

---

## 1. Automated Mocked Supabase Backend Suite (`civic_setup/test_app.py`)
**Command:**
```powershell
.\venv\Scripts\python civic_setup\test_app.py
```
**Result:** **PASSED** (`Mock web checks passed`, exit code `0`)

Verified with mocked Supabase HTTP transport (`call` patched):
- Unauthenticated `GET /api/admin/me` returns `401`.
- Non-admin citizen `POST /api/admin/login` and `GET /api/admin/complaints` return `403`.
- Citizen `POST /api/citizen/login` returns `200` and sets `civic` cookie.
- Cross-citizen access `GET /api/citizen/complaints/user/<other_uuid>` returns `403`.
- Own citizen report listing returns `200` with HTML-escaped description (`&lt;test&gt;`).
- Citizen `POST /api/citizen/complaints` enforces `g.user['id']` ownership (ignores spoofed `user_id` form field).
- Admin login returns `200` and unlocks `dashboard/stats`, `dashboard/charts`, `reports/stats`, `complaints`, `complaints/<id>`, `categories`, `citizens`, `reports/export-csv`, and status transition (`POST /api/admin/complaints/<id>/status`).
- Admin logout clears cookie so subsequent `GET /api/admin/me` returns `401`.

---

## 2. TypeScript, Expo & Python Syntax Checks (Passed)
- **Python Syntax Check (`.\venv\Scripts\python.exe -m py_compile backend\shared_app.py civic_setup\test_app.py`):** **PASSED** (exit code `0`).
- **TypeScript Check (`npx.cmd tsc --noEmit` in `mobile/`):** **PASSED** (`TSC_EXIT:0`, zero errors after `npm.cmd ci`).
- **Expo Dependency Check (`npx.cmd expo install --check` in `mobile/`):** **PASSED** (`Dependencies are up to date`, `EXPO_CHECK_EXIT:0`).

---

## 3. Untested in This Environment (Requires Live Supabase Credentials)
- **Live Supabase SQL & RLS (`04_Final_Integration.sql` & `civic_setup/check.sql`):** Not executed automatically against production Supabase; must be reviewed and run manually in Supabase SQL Editor.
- **Live Web-to-Supabase & Mobile-to-Supabase E2E Flow:** Requires setting `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` in `.env` (currently `.env` contains legacy MySQL variables) and running `backend/shared_app.py` + Expo with your live project.
- **Supabase Edge Function (`analyze_report`):** Not deployed or invoked live; requires `supabase functions deploy analyze_report` and `GEMINI_API_KEY` secret.
