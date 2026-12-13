# Civic Lens | Shared Supabase pilot

This overlay targets local merge 6d647a7. Keep your original project. No Git push, hosted changes or historical data import is performed by copying these files.

## 1. Apply in a separate working folder

Save CivicLens-Supabase.zip in Downloads. In PowerShell at the original project root run these commands individually. Use an unused branch and folder name. Stop if a command fails or if HEAD differs from 6d647a7.

    git rev-parse --short HEAD
    git worktree add -b shared-supabase "../Civic-Lens-Shared" HEAD
    Set-Location "../Civic-Lens-Shared"
    Expand-Archive -LiteralPath "$HOME\Downloads\CivicLens-Supabase.zip" -DestinationPath . -Force
    git status --short

Only the new worktree needs the overlay. The original worktree retains your documents, uploads, database and local settings. Do not start backend/app.py for this pilot.

## 2. Prepare Supabase

Get access to the teammate's project. Start with a separate test project or a backed-up staging copy. Confirm both apps point to that same test project before submitting data. Do not paste secrets into chat. The app uses only the project URL and publishable key. Never enter a secret or service role key.

In Supabase SQL Editor run the following files individually as full scripts.

1. On an empty project run mobile/supabase/migrations/001_civic_lens.sql. Skip it when the existing base table, policies and private civic-reports bucket are already configured.
2. Review mobile/supabase/migrations/002_shared.sql against the actual schema, grants, triggers and policies. It changes client privileges on civic tables, adds staff access to the report bucket and requires the columns and foreign keys from 001. If civic_report_images already exists it must have id, report_id referencing civic_reports.id, user_id, image_path and sort_order. Check for conflicting triggers or broader existing policies. Run 002 once. Stop on any error.
3. Create three confirmed email/password test accounts through Supabase Authentication. Choose a separate admin account. Copy its UUID and replace the placeholder in this SQL before running it once.

    insert into public.civic_admins(user_id) values ('ADMIN-UUID-HERE') on conflict do nothing;

4. Run civic_setup/check.sql as one block. It simulates two citizens and an administrator and rolls back the test report. Stop on any error. It does not test Storage or the HTTP API.

## 3. Run the web app

In the new worktree, with Python 3.10 or newer, use PowerShell. Replace the example values with the test project's settings.

    python -m venv .venv
    .\.venv\Scripts\python.exe -m pip install "Flask>=3,<4" "requests>=2.32,<3"
    .\.venv\Scripts\python.exe civic_setup\test_app.py
    $env:SUPABASE_URL = "https://PROJECT-REF.supabase.co"
    $env:SUPABASE_PUBLISHABLE_KEY = "sb_publishable_REPLACE"
    .\.venv\Scripts\python.exe backend\shared_app.py

Open http://127.0.0.1:5000/admin and http://127.0.0.1:5000/citizen in separate browser profiles or normal and private windows. Use email and password. Confirm signup by email if prompted. A session expires with its access token. Sign in again when needed. Logout clears the local cookie.

## 4. Run mobile and verify

In a second PowerShell terminal at the new worktree root, set both Expo variables explicitly. The existing mobile client contains fallback values. Do not rely on those for staging.

    Set-Location mobile
    $env:EXPO_PUBLIC_SUPABASE_URL = "https://PROJECT-REF.supabase.co"
    $env:EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_REPLACE"
    npm.cmd ci
    npx.cmd expo start --clear

Use a fresh app session. Sign in as citizen A on mobile. Submit a report with a JPEG. Check that the admin sees the same report and photo. Change the status to In Progress and add a remark. Reopen My Reports on mobile and verify the status. Sign in as A on the web and check the timeline. Submit a web report with a photo and check it on mobile. Sign in as B and verify A's reports and images are inaccessible. Repeat on the shared project only after review, backup and successful staging tests.

## Scope and rollback

The new Flask entry point serves the existing web interface using Supabase Auth, PostgREST and private Storage. It does not run the old database, demo Google login, old mobile Flask API, or AI analysis. The mobile submission screen now supplies a description for image-only reports to meet the base constraint. Web shows the first image. Mobile image uploads use separate requests. A failed upload can leave an incomplete report because the baseline schema disallows citizen deletes. Check for orphaned uploads before rollout. Dashboard aggregates are designed for a small pilot. Existing web accounts, passwords, uploads and local complaints are not automatically imported. Map legacy IDs to confirmed Supabase users before any real import.

Stop the pilot with Ctrl+C and return to the original folder to run the original Flask app. Switching folders does not undo hosted SQL changes. Use the staging copy or your pre-change database backup for database rollback. Review git diff and untracked files before selectively committing. Do not commit environment files or the virtual environment.
