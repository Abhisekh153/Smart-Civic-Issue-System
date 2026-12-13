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

## 2. Untested in This Environment (Requires Live Credentials / Node.js)
- **Live Supabase SQL & RLS (`002_shared.sql` & `civic_setup/check.sql`):** Not executed automatically against production Supabase; must be reviewed and run manually in Supabase SQL Editor.
- **Live Web-to-Supabase & Mobile-to-Supabase Flow:** Requires configuring real `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` in `.env` and `mobile/.env` and running `backend/shared_app.py` + Expo on a Node.js-equipped machine.
- **Expo / TypeScript Check (`npx tsc --noEmit`):** Not run on this host because Node.js is not installed in this environment.
- **Supabase Edge Function (`analyze_report`):** Not deployed or invoked live; requires `supabase functions deploy analyze_report` and `GEMINI_API_KEY` secret.
