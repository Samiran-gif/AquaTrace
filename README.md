# phased-api

FastAPI service built in phases. Phase 1 (items CRUD, health, error handling, CORS) is implemented and tested. Phase 2 modules (auth, files, webhooks) exist as placeholders that return `501 Not Implemented`.

## Project structure

```
phased-api/
├── app/
│   ├── main.py              # App factory, router wiring, `app` entrypoint
│   ├── config.py            # Settings (env prefix APP_, or .env)
│   ├── core/
│   │   ├── errors.py        # Domain exceptions + global handlers (JSON envelope)
│   │   ├── cors.py          # CORS middleware configuration
│   │   └── store.py         # In-memory item store (Phase 1)
│   ├── schemas/
│   │   ├── common.py        # Health and error response schemas
│   │   └── item.py          # Item create/update/read schemas
│   ├── routers/             # Phase 1 routers
│   │   ├── health.py
│   │   └── items.py
│   └── phase2/              # Phase 2 placeholders (501)
│       ├── __init__.py      # Aggregates Phase 2 routers
│       ├── placeholders.py  # not_implemented() helper
│       ├── auth.py
│       ├── files.py
│       └── webhooks.py
├── tests/
│   └── test_api.py
├── .env.example
├── requirements.txt
└── README.md
```

## Setup

Requires Python 3.10+.

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```

Optional configuration: copy `.env.example` to `.env` and adjust. Variables use the `APP_` prefix:

| Variable | Default | Purpose |
|---|---|---|
| `APP_APP_NAME` | `phased-api` | Name shown in health/OpenAPI |
| `APP_DEBUG` | `false` | Debug logging and FastAPI debug mode |
| `APP_API_PREFIX` | `/api/v1` | Prefix for versioned routes |
| `APP_CORS_ORIGINS` | `["http://localhost:3000","http://localhost:5173"]` | Allowed CORS origins (JSON list) |

## Run

```powershell
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

- Interactive docs: http://127.0.0.1:8000/docs
- OpenAPI schema: http://127.0.0.1:8000/openapi.json

## Test

```powershell
.\.venv\Scripts\python.exe -m pytest -q
```

## Error format

All errors use one envelope:

```json
{"error": {"code": "not_found", "message": "Item 999 not found", "details": null}}
```

| Code | HTTP status | Meaning |
|---|---|---|
| `validation_error` | 422 | Request body/params failed validation; `details` lists fields |
| `not_found` | 404 | Resource or route does not exist |
| `method_not_allowed` | 405 | Wrong HTTP method for route |
| `bad_request` | 400 | Invalid request (reserved for use by services) |
| `conflict` | 409 | State conflict (reserved for use by services) |
| `not_implemented` | 501 | Phase 2 placeholder endpoint |
| `internal_error` | 500 | Unhandled server error (logged, message hidden) |

## Endpoints

### Phase 1 (implemented)

| Method | Path | Description | Success | Errors |
|---|---|---|---|---|
| GET | `/health` | Service health and version (unprefixed) | 200 | — |
| GET | `/api/v1/items` | List all items | 200 | — |
| POST | `/api/v1/items` | Create an item | 201 | 422 |
| GET | `/api/v1/items/{item_id}` | Get an item by ID | 200 | 404, 422 |
| PATCH | `/api/v1/items/{item_id}` | Partially update an item | 200 | 404, 422 |
| DELETE | `/api/v1/items/{item_id}` | Delete an item | 204 | 404, 422 |

Item fields: `name` (1–100 chars, required on create), `description` (≤500 chars, optional).

### Phase 2 (placeholders, all return 501)

| Method | Path | Planned feature |
|---|---|---|
| POST | `/api/v1/auth/register` | User registration |
| POST | `/api/v1/auth/login` | Login |
| POST | `/api/v1/auth/refresh` | Token refresh |
| POST | `/api/v1/files` | File upload |
| GET | `/api/v1/files/{file_id}` | File download |
| POST | `/api/v1/webhooks` | Webhook registration |
| POST | `/api/v1/webhooks/{webhook_id}/deliveries` | Webhook delivery |

## Notes

- Phase 1 storage is in-memory and resets on restart. A database layer is planned for Phase 2.
- CORS allows credentials, the methods GET/POST/PUT/PATCH/DELETE/OPTIONS, and the headers Authorization, Content-Type, and X-Request-ID.

## Deployment & Hackathon Demo

See [DEPLOYMENT.md](DEPLOYMENT.md) for full local and Docker deployment instructions.

Quick single-origin startup (after building `frontend/dist`):

```powershell
npm --prefix frontend run build
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

AquaTrace operates on **simulated** municipal water-network data.
