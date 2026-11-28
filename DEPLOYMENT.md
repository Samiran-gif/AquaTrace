# AquaTrace — Deployment & Hackathon Demo Guide

> **Note:** AquaTrace operates on **simulated** water-network, sensor, detection, priority, inspection, and alert data. The UI and API responses include `SIMULATED DATA` disclosures.

## Chosen Deployment Architecture

**Single-Origin Full-Stack Server (FastAPI + Uvicorn + SQLite + Built Vite SPA)**

- FastAPI serves `/health`, `/api/v1/*`, and (when `frontend/dist` is built) the React SPA at `/` and all client-side routes (`/login`, `/map`, `/sensors`, `/detections`, `/priorities`, `/inspections`, `/alerts`, `/analytics`).
- The frontend defaults `VITE_API_BASE_URL` to `""` (same-origin relative paths), eliminating cross-origin CORS issues in single-server or container deployments while preserving Vite dev proxy support on port `5173`.
- SQLite (`./data/aquatrace.db` by default) auto-initializes and seeds simulated network data on first startup (`APP_SEED_ON_STARTUP=true`) without overwriting existing records.

---

## Option A: Local / VM Single-Command Demo Startup

### 1. Prerequisites
- Python 3.10+
- Node.js 20+ (only needed to build `frontend/dist`)

### 2. Install & Build
```powershell
# Backend virtual environment
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt

# Build production frontend bundle
npm --prefix frontend install
npm --prefix frontend run build
```

### 3. Configure Environment & Initial Admin
Copy `.env.example` to `.env` and set initial admin credentials (or set environment variables directly):
```powershell
Copy-Item .env.example .env
```
In `.env`, uncomment and set:
```env
APP_BOOTSTRAP_ADMIN_USERNAME=admin
APP_BOOTSTRAP_ADMIN_EMAIL=admin@aquatrace.local
APP_BOOTSTRAP_ADMIN_PASSWORD=DemoPassword123!
```
*(Alternatively, create an admin interactively at any time: `.\.venv\Scripts\python.exe -m app.auth_cli create-admin --username admin --email admin@aquatrace.local`.)*

### 4. Start the Application
```powershell
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```
Open **http://127.0.0.1:8000** in your browser and sign in with your configured admin account.

---

## Option B: Single-Container Docker Deployment

Suitable for any container host (Render, Railway, Fly.io, Cloud Run, or local Docker) with a persistent volume mounted at `/app/data`:

```bash
docker build -t aquatrace:latest .
docker run -d \
  --name aquatrace \
  -p 8000:8000 \
  -v aquatrace_data:/app/data \
  -e APP_BOOTSTRAP_ADMIN_USERNAME=admin \
  -e APP_BOOTSTRAP_ADMIN_EMAIL=admin@aquatrace.local \
  -e APP_BOOTSTRAP_ADMIN_PASSWORD=DemoPassword123! \
  aquatrace:latest
```

- Health check endpoint: `GET /health`
- Persistent SQLite database path inside container: `/app/data/aquatrace.db`

---

## Option C: Render Free Docker Web Service (Public Hackathon Demo)

> **Ephemeral Filesystem Warning:** Render's **free** web service tier uses an ephemeral filesystem. Any SQLite data written at runtime (active sessions, created inspections, alert status changes, or added users) **will be lost** whenever the service restarts, spins down from inactivity, or redeploys. On each fresh start, `APP_SEED_ON_STARTUP=true` re-seeds the simulated dataset and `APP_BOOTSTRAP_ADMIN_*` re-provisions the initial admin user.

1. Push your repository to GitHub (or connect it in Render).
2. In Render, choose **New + -> Blueprint** (uses [render.yaml](render.yaml)) or **New + -> Web Service** with **Docker** runtime and **Free** plan.
3. Confirm **Health Check Path** is `/health`.
4. Set the required environment variables in the Render dashboard (do not commit credentials):
   - `APP_DATABASE_URL=sqlite:////app/data/aquatrace.db`
   - `APP_SEED_ON_STARTUP=true`
   - `APP_BOOTSTRAP_ADMIN_USERNAME=<your-demo-admin>`
   - `APP_BOOTSTRAP_ADMIN_EMAIL=<your-demo-email>`
   - `APP_BOOTSTRAP_ADMIN_PASSWORD=<strong-password-min-8-chars>`
5. Deploy. Render automatically supplies `PORT`, and the container binds to `0.0.0.0:$PORT` serving both `/api/v1/*` and the built React SPA.

---

## Development Mode (Two-Process)

Run backend and Vite dev server separately (Vite proxies `/api` and `/health` to `127.0.0.1:8000`):
```powershell
# Terminal 1
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000

# Terminal 2
npm --prefix frontend run dev
```
