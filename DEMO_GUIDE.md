# AquaTrace — Hackathon Demo Guide

> **Simulated-Data Disclosure:** All network topology, sensor readings, anomaly detections, priority scores, alerts, and inspection records in AquaTrace are **simulated** for demonstration purposes. Do not interpret outputs as live municipal telemetry or confirmed field leaks.

---

## 1. Quick Startup

```powershell
# 1. Install backend dependencies (if not already installed)
.\.venv\Scripts\python.exe -m pip install -r requirements.txt

# 2. Build the production React frontend
npm --prefix frontend install
npm --prefix frontend run build

# 3. Provision an initial admin user (one-time, idempotent)
$env:APP_BOOTSTRAP_ADMIN_USERNAME="admin"
$env:APP_BOOTSTRAP_ADMIN_EMAIL="admin@aquatrace.local"
$env:APP_BOOTSTRAP_ADMIN_PASSWORD="DemoPassword123!"

# 4. Start the single-origin server (API + UI + SQLite)
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Open **http://127.0.0.1:8000** in a browser.

*(Alternatively, run `.\.venv\Scripts\python.exe -m app.auth_cli create-admin --username admin --email admin@aquatrace.local` or configure `.env` from `.env.example`.)*

---

## 2. Login & Role Overview

Sign in on `/login` using your admin username (`admin`) or email (`admin@aquatrace.local`) and password.

- **Admin / Operator:** Full read access plus creating/updating inspections and acknowledging, escalating, resolving, or dismissing alerts.
- **Viewer:** Read-only access across all dashboards; mutation controls are hidden in the UI and blocked (`403 Forbidden`) by the backend.

---

## 3. Recommended Demo Sequence (5 Minutes)

1. **Overview (`/`)** — Highlight KPI summary, simulated-data disclosure banner, and active API status.
2. **Network Map (`/map`)** — Showcase zones, nodes, and pipelines rendered from GeoJSON with status filtering.
3. **Sensors (`/sensors`)** — Inspect flow/pressure sensors, time-series readings, and data-quality tags (`good`, `suspect`, `bad`, `missing`).
4. **Detections (`/detections`)** — Show rule-based and robust-Z anomaly detections with baseline context and persistence flags.
5. **Priorities (`/priorities`)** — Walk through deterministic asset triage scores, evidence strength, and one-click inspection creation.
6. **Alerts (`/alerts`)** — Demonstrate operational alerts auto-generated from high/medium detections; acknowledge an alert and add an operator note.
7. **Inspections (`/inspections`)** — Update an inspection task status (`open` → `assigned` / `in_progress` / `completed`) and show persisted updates.
8. **Analytics (`/analytics`)** — Show zone coverage, anomaly trends, and rule-based operational insights.

---

## 4. Known Limitations

- **Simulated dataset only:** Telemetry is seeded deterministically into SQLite (`./data/aquatrace.db`) rather than ingested from live SCADA/IoT streams.
- **No self-registration UI:** User accounts are provisioned via environment bootstrap (`APP_BOOTSTRAP_ADMIN_*`), `app.auth_cli`, or `AuthService`.
- **No external notifications:** Alert workflows update persisted status and operator notes inside AquaTrace without sending email/SMS.
- **Single-node SQLite:** Designed for single-instance demo/prototype deployment rather than multi-writer horizontal scaling.
