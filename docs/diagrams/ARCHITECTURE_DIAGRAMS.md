# Architecture Diagrams — SMART CIVIC ISSUE SYSTEM (Civic Lens)

## 1. Entity-Relationship Diagram (Mermaid `erDiagram`)

```mermaid
erDiagram
    AUTH_USERS ||--o| CIVIC_ADMINS : "has admin role"
    AUTH_USERS ||--o| DEPARTMENT_OFFICERS : "has officer role"
    DEPARTMENTS ||--o{ DEPARTMENT_OFFICERS : "employs"
    AUTH_USERS ||--o{ CIVIC_REPORTS : "submits"
    DEPARTMENTS ||--o{ CIVIC_REPORTS : "assigned to"
    CIVIC_REPORTS ||--o{ CIVIC_REPORT_IMAGES : "has evidence"
    CIVIC_REPORTS ||--o{ COMPLAINT_ASSIGNMENTS : "tracked by"
    DEPARTMENTS ||--o{ COMPLAINT_ASSIGNMENTS : "receives"
    CIVIC_REPORTS ||--o{ RESOLUTION_PROOFS : "verified via"
    DEPARTMENTS ||--o{ RESOLUTION_PROOFS : "uploads"
    CIVIC_REPORTS ||--o{ CIVIC_EVENTS : "audits"

    CIVIC_REPORTS {
        uuid id PK
        uuid user_id FK
        uuid assigned_department_id FK
        text description
        text image_path
        double latitude
        double longitude
        text address
        text category
        text severity
        text status
        timestamptz assigned_at
        timestamptz resolved_at
        timestamptz created_at
    }
    DEPARTMENTS {
        uuid id PK
        text name
        text slug
        text description
        text_arr mapped_categories
        boolean is_active
    }
    DEPARTMENT_OFFICERS {
        uuid user_id PK
        uuid department_id FK
        text title
        boolean is_active
    }
    COMPLAINT_ASSIGNMENTS {
        uuid id PK
        uuid report_id FK
        uuid department_id FK
        uuid assigned_by FK
        text note
        boolean is_current
        timestamptz assigned_at
    }
    RESOLUTION_PROOFS {
        uuid id PK
        uuid report_id FK
        uuid department_id FK
        uuid uploaded_by FK
        text image_path
        text completion_remark
        text verification_status
        uuid verified_by FK
        text verification_remark
    }
    CIVIC_EVENTS {
        bigint id PK
        uuid report_id FK
        text old_status
        text new_status
        text action_type
        uuid actor_id FK
        text actor_role
        uuid department_id FK
        text admin_remark
        boolean citizen_visible
        timestamptz updated_at
    }
```

---

## 2. Level 0 Context DFD

```mermaid
flowchart LR
    Citizen["Citizen (Mobile / Web Portal)"]
    Admin["Administrator (Web Console)"]
    Officer["Department Officer (Department Portal)"]
    System(("Smart Civic Issue System\n(Flask + Supabase + Gemini AI)"))

    Citizen -->|"Complaint, Photos, GPS, Login"| System
    System -->|"AI Suggestions, Status, Dept, Approved Proof"| Citizen

    Admin -->|"Review, Dept Assignment, Verify/Reject, CSV Request"| System
    System -->|"KPIs, All Complaints, Private Photos, Analytics, CSV"| Admin

    Officer -->|"Start Work, Progress Remarks, Resolution Photo"| System
    System -->|"Department Queue, Assigned Details, Evidence"| Officer
```

---

## 3. Level 1 Data Flow Diagram (DFD)

```mermaid
flowchart TD
    C["Citizen"]
    A["Administrator"]
    O["Department Officer"]

    P1["1.0 Authentication & Role Routing\n(Supabase Auth + civic_admins + department_officers)"]
    P2["2.0 Complaint Submission & AI Analysis\n(Expo / Web + Gemini analyze_report)"]
    P3["3.0 Admin Triage & Dept Assignment\n(Category Mapping + civic_assign_department)"]
    P4["4.0 Departmental Field Resolution\n(civic_officer_start + civic_officer_submit_resolution)"]
    P5["5.0 Verification, Audit & Reporting\n(civic_verify_resolution + Chart.js + CSV)"]

    DB[("Supabase PostgreSQL\ncivic_reports, departments,\ncivic_events, resolution_proofs")]
    S1[("Private Bucket:\ncivic-reports")]
    S2[("Private Bucket:\ncivic-resolutions")]

    C --> P1
    A --> P1
    O --> P1
    P1 --> DB

    C -->|"Photos + Description + GPS"| P2
    P2 --> S1
    P2 --> DB

    DB --> P3
    A -->|"Confirm / Override Dept"| P3
    P3 --> DB

    DB --> P4
    S1 --> P4
    O -->|"Progress + Resolution Photo"| P4
    P4 --> S2
    P4 --> DB

    DB --> P5
    S2 --> P5
    A -->|"Approve / Return"| P5
    P5 -->|"Status, Remarks & Approved Proof"| C
```
