# Database & System Setup Guide (Supabase + Flask + Expo)

**Project:** SMART CIVIC ISSUE SYSTEM (Civic Lens) — Tezpur University MCA 3rd Semester

---

## 1. Which SQL Files to Run (and Which to Skip)

Your live Supabase project already has `public.civic_reports`, `public.civic_report_images`, the private `civic-reports` bucket, and citizen RLS/storage policies.

- **SKIP** `001_civic_lens.sql` (base tables already exist)
- **SKIP** `002_shared.sql` (superseded by `05_Complete_Integration.sql`)
- **SKIP** `04_Final_Integration.sql` (superseded by `05_Complete_Integration.sql`)
- **RUN FIRST:** `mobile/supabase/migrations/05_Complete_Integration.sql`
- **RUN SECOND:** `mobile/supabase/migrations/06_Assign_Roles.sql` (after replacing UUID placeholders)
- **RUN THIRD (OPTIONAL TEST):** `mobile/supabase/migrations/07_Verify_Integration.sql` (uses `rollback;` so no test rows remain)

---

## 2. Step-by-Step Supabase Setup

### Step 1: Run `05_Complete_Integration.sql`
1. Open **Supabase Dashboard → SQL Editor → New query**.
2. Paste the full contents of `mobile/supabase/migrations/05_Complete_Integration.sql` and click **Run**.
3. This safely:
   - Checks for duplicate `(report_id, sort_order)` in `civic_report_images` and creates the unique index.
   - Updates `civic_reports` with `assigned_department_id`, `assigned_at`, `updated_at`, `resolved_at`, and the 7-status CHECK constraint.
   - Creates `departments` (7 seeded departments), `civic_admins`, `department_officers`, `complaint_assignments`, `resolution_proofs`, and extends `civic_events`.
   - Creates the private `civic-resolutions` storage bucket (10 MB limit; JPEG, PNG, WebP) and least-privilege RLS/storage policies.
   - Creates role-enforced RPC functions and triggers.

### Step 2: Create Staff Accounts & Assign Roles (`06_Assign_Roles.sql`)
1. In **Supabase Dashboard → Authentication → Users**, create/confirm:
   - Your **Administrator** account (or use the account you already created).
   - At least one **Department Officer** account (e.g., for `public-works`).
2. Copy each user's UUID from the **Users** table.
3. Open `mobile/supabase/migrations/06_Assign_Roles.sql`, replace `'ADMIN-USER-UUID-HERE'` and `'OFFICER-USER-UUID-HERE'`, set the desired department slug (`'public-works'`, `'sanitation'`, `'water-supply'`, `'electrical'`, `'drainage'`, `'public-safety'`, `'general-admin'`), and run it in the **SQL Editor**.

### Step 3: Verify Tables & Resolution Storage
Run in SQL Editor to confirm everything is created:
```sql
select table_name from information_schema.tables where table_schema = 'public' order by table_name;
select id, name, public, file_size_limit from storage.buckets where id in ('civic-reports', 'civic-resolutions');
```

---

## 3. Configure `.env` & Start Flask (PowerShell Terminal 1)

```powershell
cd "c:\Users\asus\Desktop\MCA\MCA sem 3\Smart-Civic-Issue-System"
.\venv\Scripts\python.exe -m pip install -r backend\requirements.txt
$env:SUPABASE_URL = "https://YOUR-PROJECT-REF.supabase.co"
$env:SUPABASE_PUBLISHABLE_KEY = "sb_publishable_REPLACE"
.\venv\Scripts\python.exe backend\shared_app.py
```
- **Staff Sign In (Admin & Department Officer):** `http://127.0.0.1:5000/admin`
- **Citizen Web Portal:** `http://127.0.0.1:5000/citizen`

---

## 4. Start Expo Mobile App (PowerShell Terminal 2)

```powershell
cd "c:\Users\asus\Desktop\MCA\MCA sem 3\Smart-Civic-Issue-System\mobile"
$env:EXPO_PUBLIC_SUPABASE_URL = "https://YOUR-PROJECT-REF.supabase.co"
$env:EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_REPLACE"
npm.cmd ci
npx.cmd expo start --clear
```

---

## 5. End-to-End Presentation Demonstration Workflow
1. **Citizen (Mobile):** Sign in → Capture/pick photo + GPS → Optional Gemini AI analysis → Submit complaint (`Submitted`).
2. **Administrator (Web `/admin`):** Open complaint → Inspect original photo & map → Confirm/override recommended department → Click **Assign Department** (`Assigned`).
3. **Department Officer (Web `/admin` with officer account):** Auto-redirects to `department-dashboard.html` → Open assigned complaint → Click **Mark as In Progress** (`In Progress`) → Upload resolution photo + completion remarks → Submit (`Pending Verification`).
4. **Administrator (Web):** Compare Original Photo vs Resolution Photo → Click **Approve Resolution** (`Resolved`) or **Return for Rework** (`In Progress`).
5. **Citizen (Mobile):** Pull to refresh **My Reports** → See assigned department, `Resolved` status, timeline remarks, and approved resolution proof photo.
