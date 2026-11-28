"""Phase 2 module structure. All endpoints are placeholders returning 501 Not Implemented.

Aggregates the Phase 2 routers so they can be mounted under the API prefix.
"""

from fastapi import APIRouter

from app.phase2 import auth, files, webhooks

phase2_router = APIRouter()
phase2_router.include_router(auth.router)
phase2_router.include_router(files.router)
phase2_router.include_router(webhooks.router)
