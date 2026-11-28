"""Helpers for Phase 2 placeholder endpoints."""

from typing import NoReturn

from app.core.errors import NotImplementedFeature


def not_implemented(feature: str) -> NoReturn:
    raise NotImplementedFeature(f"{feature} is planned for Phase 2 and is not implemented yet")
