"""Shared schemas."""

from pydantic import BaseModel


class HealthResponse(BaseModel):
    status: str
    app: str
    version: str


class ErrorDetail(BaseModel):
    code: str
    message: str
    details: object | None = None


class ErrorResponse(BaseModel):
    error: ErrorDetail
