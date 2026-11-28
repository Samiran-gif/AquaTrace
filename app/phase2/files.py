"""Phase 2 placeholder: file upload/download endpoints (501)."""

from fastapi import APIRouter

from app.phase2.placeholders import not_implemented

router = APIRouter(prefix="/files", tags=["files (phase 2)"])


@router.post("", status_code=501)
def upload_file() -> None:
    not_implemented("File upload")


@router.get("/{file_id}", status_code=501)
def download_file(file_id: str) -> None:
    not_implemented("File download")
