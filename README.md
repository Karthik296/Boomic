# BoomiC iPaaS — Enterprise Integration Platform

Production-grade, Boomi-compatible Enterprise iPaaS (Integration Platform as a Service) built with **React + TypeScript + Vite + Tailwind + ReactFlow** on the frontend and **Node.js + Express + SQLite / PostgreSQL** on the backend.

## Features Implemented
- **Integration Build Workspace**:
  - **Component Explorer**: Hierarchical folders, component search, revision history with one-click rollback, component locking, and **Where Used** dependency tracking.
  - **Visual Process Canvas**: Drag-and-drop Boomi shapes (`Start`, `Connector`, `Map`, `Decision`, `Branch`, `Set Properties`, `Data Process`, `Route`, `Try/Catch`, `Message`, `Notify`, `Process Call`, `Return Documents`, `Stop`) with multi-port handles (`true`/`false`, `try`/`catch`, `branch-1`/`branch-2`, `route-0`/`route-1`/`default`) and live **Test Mode** shape execution overlays.
  - **Real Execution Engine**: Document-oriented runtime (`BoomiDocument`) with Dynamic Document Properties (`DDP`), Dynamic Process Properties (`DPP`), conditional branching, try/catch error capture (`Base.TryCatchMessage`), splitting/combining, CSV/JSON/XML conversion, and sub-process invocation.
  - **Connectors**: `HTTP/REST` (real `fetch`), `Database` (Org Sandbox SQLite + External PostgreSQL), `Disk/File` (org-isolated storage), `Salesforce/CRM Sandbox`, and `Email`.
  - **Profiles & 3-Column Mapper**: JSON / XML / Flat File / Database Profiles with **Auto-Infer from Sample JSON/CSV**, plus visual Map Builder with Map Functions (`trim`, `uppercase`, `lowercase`, `concat`, `substring`, `replace`, `math_add`, `math_multiply`, `date_format`, `cross_ref_lookup`, `default_value`, `custom_js`).
  - **Cross Reference Tables & Process Properties**.
- **Deploy & Runtime Management**:
  - **Packaged Components**: Immutable snapshots capturing transitive dependencies.
  - **Environments & Atoms/Molecules**: Start/Stop Atoms, attach to Development/Production environments.
  - **Encrypted Environment Extensions**: AES-256-GCM encrypted per-environment overrides for connections and process properties.
  - **Cron Schedules**: Automated background scheduler (`tickSchedules`).
- **Process Reporting**: Real-time execution list, KPI metrics, shape-by-shape execution trace, document count & payload inspection, and one-click Rerun.
- **API Management & Live Gateway**: Published REST APIs backed by Processes (`/gateway/:orgSlug/...`), API Keys with SHA-256 hashing & per-minute rate limiting, Webhook triggers (`/api/webhooks/:orgSlug/:envId/:processId`), and Gateway Request Logs.
- **Multi-Tenant Client Organizations & RBAC**: Tenant isolation, `admin` / `developer` / `operator` / `viewer` roles, JWT auth, and Audit Logs.

## Quick Start (Local)
```bash
npm install
npm run dev
```
- Web UI: http://localhost:5173
- API Server: http://localhost:4000
- Demo Admin Login: `admin@boomic.io` / `Admin@123`

## Production (Single Build or Docker + PostgreSQL)
```bash
npm run build
npm start
```
Or with Docker Compose + PostgreSQL:
```bash
docker compose up --build
```
