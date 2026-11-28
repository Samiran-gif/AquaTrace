"""Application factory and entrypoint."""

import logging

from fastapi import APIRouter, FastAPI

from app.config import get_settings
from app.core.cors import configure_cors
from app.core.errors import register_exception_handlers
from app.phase2 import phase2_router
from app.routers import analytics, detections, geo_twin, health, inspections, items, network_map, nodes, pipelines, priorities, readings, sensors, zones


def create_app() -> FastAPI:
    settings = get_settings()
    logging.basicConfig(level=logging.DEBUG if settings.debug else logging.INFO)

    app = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        debug=settings.debug,
    )

    configure_cors(app, settings)
    register_exception_handlers(app)

    # Health stays unprefixed for load balancers / probes.
    app.include_router(health.router)

    api = APIRouter(prefix=settings.api_prefix)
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
    api.include_router(geo_twin.router)
    api.include_router(phase2_router)  # Phase 2 placeholders return 501
    app.include_router(api)

    return app


app = create_app()
