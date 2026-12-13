# Civic Lens – AI-Powered Civic Infrastructure Reporting System
### Tezpur University Minor Project • Master of Computer Applications (MCA)

---

## Project Overview

**Civic Lens** is a unified civic grievance reporting and resolution platform built for Tezpur University:
- **Citizen Mobile App (`mobile/`):** React Native + Expo application for capturing geo-tagged civic issue photos, optional Gemini AI report analysis, and tracking status updates.
- **Web Admin Dashboard & Citizen Web Portal (`admin_dashboard/`):** Responsive HTML5/CSS3/JS interface with Chart.js analytics, Leaflet.js + OpenStreetMap GIS pins, private evidence inspection, status timeline, citizen directory, and CSV exports.
- **Shared Backend (`backend/shared_app.py`):** Python Flask server connecting the web interface directly to **Supabase** (PostgreSQL, Auth, PostgREST, and Private Storage) so web and mobile share one central database.

---

## Architecture & Key Files

```
Smart-Civic-Issue-System/
├── backend/
│   ├── shared_app.py              # Flask + Supabase server (Auth, PostgREST, Private Storage proxy)
│   ├── app.py                     # Legacy local SQLite/MySQL Flask server
│   └── requirements.txt           # Python dependencies
├── admin_dashboard/               # Web Admin Dashboard & Citizen Web Portal
├── mobile/                        # Expo React Native TypeScript app
│   ├── app/config/supabase.ts     # Supabase client config
│   ├── app/screens/               # Welcome, Login, Signup, Home, Report, Reports, Profile
│   └── supabase/
│       ├── migrations/            # 001_civic_lens.sql & 002_shared.sql
│       └── functions/analyze_report/index.ts  # Gemini AI Edge Function
├── civic_setup/
│   ├── check.sql                  # Non-destructive RLS & RPC verification script
│   └── test_app.py                # Automated Flask + Supabase mocked backend tests
├── .env.example                   # Environment variables template (no secrets)
├── IMPLEMENTATION_STATUS.md       # Current implementation & AI function status
└── TEST_RESULTS.md                # Recorded test runs & verification scope
```

---

## Setup & Installation (Windows PowerShell)

### 1. Prepare Supabase (Run Manually in Supabase SQL Editor)
1. Ensure your base tables (`public.civic_reports`, `public.civic_report_images`) and private `civic-reports` storage bucket exist (from `mobile/supabase/migrations/001_civic_lens.sql`).
2. Run **`mobile/supabase/migrations/05_Complete_Integration.sql`** in the Supabase SQL Editor (skip `001`, `002`, and `04` — `05_Complete_Integration.sql` includes everything).
3. Run **`mobile/supabase/migrations/06_Assign_Roles.sql`** after replacing the Administrator and Department Officer UUID placeholders.
4. Optionally run **`mobile/supabase/migrations/07_Verify_Integration.sql`** to verify all 12 RLS/workflow scenarios in a rolled-back transaction.

See [DATABASE_SETUP_GUIDE.md](DATABASE_SETUP_GUIDE.md), [FINAL_PROJECT_STATUS.md](FINAL_PROJECT_STATUS.md), and [docs/diagrams/ARCHITECTURE_DIAGRAMS.md](docs/diagrams/ARCHITECTURE_DIAGRAMS.md) for full details.

### 2. Configure Environment Variables
Copy `.env.example` to `.env` in the project root (and `mobile/.env` for Expo) with your actual Supabase URL and publishable key (**never** commit `.env` or use service-role keys in client/web code):

```env
SUPABASE_URL=https://YOUR-PROJECT-REF.supabase.co
SUPABASE_PUBLISHABLE_KEY=sb_publishable_REPLACE_WITH_YOUR_KEY
```

### 3. Run the Flask Backend & Web Dashboard (PowerShell)
```powershell
cd "c:\Users\asus\Desktop\MCA\MCA sem 3\Smart-Civic-Issue-System"
python -m venv venv
.\venv\Scripts\python.exe -m pip install -r backend\requirements.txt
.\venv\Scripts\python.exe civic_setup\test_app.py
.\venv\Scripts\python.exe backend\shared_app.py
```
- **Admin Sign In:** `http://127.0.0.1:5000/admin` (or `/login.html`)
- **Citizen Web Portal:** `http://127.0.0.1:5000/citizen` (or `/citizen-login.html`)

### 4. Run the Expo Mobile App (Second PowerShell Terminal)
```powershell
cd "c:\Users\asus\Desktop\MCA\MCA sem 3\Smart-Civic-Issue-System\mobile"
$env:EXPO_PUBLIC_SUPABASE_URL = "https://YOUR-PROJECT-REF.supabase.co"
$env:EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_REPLACE_WITH_YOUR_KEY"
npm.cmd ci
npx.cmd expo start --clear
```

---

## Testing
Run the mocked Flask + Supabase verification suite without network calls:
```powershell
.\venv\Scripts\python.exe civic_setup\test_app.py
```
See [TEST_RESULTS.md](TEST_RESULTS.md) and [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md) for full verification details.
