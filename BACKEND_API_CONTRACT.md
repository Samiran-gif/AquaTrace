# AquaTrace Backend API Contract (PROPOSED)

These endpoints are **proposed**, not confirmed. The backend and ML teammate must confirm or amend them.
The frontend only calls them when `VITE_DATA_MODE=api`. In the default `mock` mode nothing is requested over HTTP.

Base URL: `VITE_API_BASE_URL` (default `http://localhost:8000/api/v1`).

## Read endpoints

| Method | Path | Response (TypeScript type in `src/types/index.ts`) |
|---|---|---|
| GET | `/dashboard/overview` | `DashboardOverview` |
| GET | `/zones` | `Zone[]` |
| GET | `/assets` | `Asset[]` |
| GET | `/pipelines` | `Pipeline[]` |
| GET | `/pipeline-anomalies` | `PipelineAnomaly[]` (ML output) |
| GET | `/buildings/consumption` | `Building[]` |
| GET | `/supply/points` | `ZoneSupplyPoint[]` |
| GET | `/supply/predictions` | `SupplyPrediction[]` (ML output) |
| GET | `/waterlogging/hotspots` | `WaterloggingHotspot[]` |
| GET | `/waterlogging/rainfall` | `number[]` (mm, one value per period) |
| GET | `/incidents` | `Incident[]` |
| GET | `/maintenance/tasks` | `MaintenanceTask[]` |
| GET | `/analytics/overview` | Reserved for future server-side aggregation (Analytics currently derives from core endpoints) |

## Write endpoints

| Method | Path | Body | Notes |
|---|---|---|---|
| POST | `/incidents` | `NewIncidentInput` (title, description, category, severity, zoneId, locationLabel, assetId or null) | Returns created `Incident` |
| PATCH | `/incidents/{id}` | `{ status: IncidentStatus }` | Returns updated `Incident` |
| POST | `/maintenance/tasks` | `NewMaintenanceInput` (incidentId, assetId, assignedStaff, priority, scheduledDate) | Returns created `MaintenanceTask` |
| PATCH | `/maintenance/tasks/{id}` | `{ status?, inspectionNotes?, repairOutcome? }` | Returns updated `MaintenanceTask` |

## Enumerations

- `OperationalStatus`: `normal | warning | critical`
- `Severity`: `low | medium | high | critical`
- `IncidentCategory`: `pipeline_anomaly | potential_leakage | building_wastage | supply_shortage | waterlogging | drainage_overflow`
- `IncidentStatus`: `open | acknowledged | assigned | in_progress | resolved | verified`
- `MaintenanceStatus`: `pending | scheduled | in_progress | completed | verified`
- `MaintenancePriority`: `low | medium | high | urgent`
- `AssetType`: `junction | valve | pump | reservoir | sensor`

## Expected error shape

Non-2xx responses should return JSON `{ "detail": "<message>" }` (FastAPI default). The frontend shows `detail` or the HTTP message.

## Coordinates

All geometry is GeoJSON-compatible WGS84 `[longitude, latitude]`.

## Response validation

Runtime validation of API responses is implemented via Zod schemas in `src/services/schemas.ts` and enforced in `src/services/apiProvider.ts`. Non-conforming responses throw a descriptive validation error.
