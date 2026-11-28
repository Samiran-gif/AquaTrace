"""Application factory and entrypoint."""

from contextlib import asynccontextmanager
import logging

from fastapi import APIRouter, FastAPI

from app.config import get_settings
from app.core.cors import configure_cors
from app.core.errors import register_exception_handlers
from app.db.database import db
from app.db.seed import network_is_seeded, seed_network
from app.phase2 import phase2_router
from app.routers import analytics, alerts, auth, detections, health, inspections, items, network_map, nodes, pipelines, priorities, readings, sensors, zones
from app.services.auth import auth_service
from app.services.detection import detection_service
from app.services.priority import priority_service


@asynccontextmanager
async def lifespan(_app: FastAPI):
    settings = get_settings()
    db.init()
    with db.session() as session:
        if settings.seed_on_startup:
            seed_network(session)
        seeded = network_is_seeded(session)
        auth_service.bootstrap_admin(session, settings)
    if seeded:
        detection_service.ensure_persisted()
        priority_service.ensure_persisted()
    yield


def create_app() -> FastAPI:
    settings = get_settings()
    logging.basicConfig(level=logging.DEBUG if settings.debug else logging.INFO)

    app = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        debug=settings.debug,
        lifespan=lifespan,
    )

    configure_cors(app, settings)
    register_exception_handlers(app)

    # Health stays unprefixed for load balancers / probes.
    app.include_router(health.router)

    api = APIRouter(prefix=settings.api_prefix)
    api.include_router(auth.router)
    api.include_router(items.router)
    api.include_router(zones.router)
    api.include_router(pipelines.router)
    api.include_router(nodes.router)
    api.include_router(network_map.router)
    api.include_router(sensors.router)
    api.include_router(readings.router)
    api.include_router(detections.router)
    api.include_router(priorities.router)
    api.include_router(inspections.router)
    api.include_router(analytics.router)
    api.include_router(alerts.router)
    api.include_router(phase2_router)  # Phase 2 placeholders return 501
    app.include_router(api)

    return app


app = create_app()
