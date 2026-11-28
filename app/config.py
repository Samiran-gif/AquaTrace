"""Application configuration loaded from environment variables (prefix APP_) or .env."""

from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="APP_", env_file=".env", extra="ignore")

    app_name: str = "phased-api"
    app_version: str = "0.1.0"
    debug: bool = False
    api_prefix: str = "/api/v1"
    cors_origins: list[str] = [
    "http://localhost:3000",
    "http://localhost:5173",
    "http://localhost:8000",
    "http://127.0.0.1:8000",
    "https://aqua-trace-eta.vercel.app",
    ]
    # SQLite by default. Relative paths resolve against the project root. Use a temp path in tests.
    database_url: str = "sqlite:///./data/aquatrace.db"
    # Seed the simulated network on startup when the database is empty. Never overwrites data.
    seed_on_startup: bool = True
    # Auth session TTL and optional bootstrap admin provisioning (no hardcoded defaults).
    auth_token_ttl_minutes: int = 480
    bootstrap_admin_username: str | None = None
    bootstrap_admin_email: str | None = None
    bootstrap_admin_password: str | None = None


@lru_cache
def get_settings() -> Settings:
    return Settings()
