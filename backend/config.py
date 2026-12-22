from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = BACKEND_DIR.parent

# Load backend/.env if present, then allow real environment variables to override
load_dotenv(BACKEND_DIR / ".env")
load_dotenv(PROJECT_ROOT / ".env")


@dataclass(frozen=True)
class Settings:
    supabase_url: str
    supabase_anon_key: str
    model_path: Path
    allowed_origins: list[str]
    cookie_secure: bool
    access_cookie_name: str = "taxifare_access_token"
    refresh_cookie_name: str = "taxifare_refresh_token"

    @property
    def supabase_configured(self) -> bool:
        return bool(
            self.supabase_url
            and self.supabase_anon_key
            and "YOUR_PROJECT_REF" not in self.supabase_url
            and "YOUR_SUPABASE_ANON_KEY" not in self.supabase_anon_key
        )


def _resolve_model_path() -> Path:
    env_path = os.getenv("MODEL_PATH", "").strip()
    if env_path:
        return Path(env_path)
    default_path = Path("C:/Users/Dell/practice_regression/model.pkl")
    if default_path.exists():
        return default_path
    local_path = PROJECT_ROOT / "model.pkl"
    if local_path.exists():
        return local_path
    return default_path


def get_settings() -> Settings:
    raw_origins = os.getenv(
        "ALLOWED_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173",
    )
    origins = [o.strip() for o in raw_origins.split(",") if o.strip()]
    cookie_secure = os.getenv("COOKIE_SECURE", "false").strip().lower() == "true"

    return Settings(
        supabase_url=os.getenv("SUPABASE_URL", "").strip().rstrip("/"),
        supabase_anon_key=os.getenv("SUPABASE_ANON_KEY", "").strip(),
        model_path=_resolve_model_path(),
        allowed_origins=origins,
        cookie_secure=cookie_secure,
    )


settings = get_settings()
