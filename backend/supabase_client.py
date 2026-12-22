from __future__ import annotations

from typing import Any

import httpx

from backend.config import settings


class SupabaseError(Exception):
    """Represents an error returned by Supabase Auth or PostgREST."""

    def __init__(self, status_code: int, message: str) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.message = message


def _extract_error(response: httpx.Response) -> str:
    try:
        data = response.json()
    except Exception:
        return response.text or f"Supabase request failed ({response.status_code})"

    if isinstance(data, dict):
        for key in ("msg", "message", "error_description", "error", "hint"):
            val = data.get(key)
            if isinstance(val, str) and val.strip():
                return val.strip()
    return f"Supabase request failed ({response.status_code})"


def _base_headers(access_token: str | None = None) -> dict[str, str]:
    headers = {
        "apikey": settings.supabase_anon_key,
        "Content-Type": "application/json",
    }
    if access_token:
        headers["Authorization"] = f"Bearer {access_token}"
    else:
        headers["Authorization"] = f"Bearer {settings.supabase_anon_key}"
    return headers


def _ensure_configured() -> None:
    if not settings.supabase_configured:
        raise SupabaseError(
            503,
            "Supabase is not configured. Set SUPABASE_URL and SUPABASE_ANON_KEY in backend/.env "
            "and run supabase/schema.sql in your Supabase SQL Editor.",
        )


async def auth_signup(email: str, password: str, display_name: str | None = None) -> dict[str, Any]:
    _ensure_configured()
    payload: dict[str, Any] = {
        "email": email,
        "password": password,
    }
    if display_name:
        payload["data"] = {"display_name": display_name.strip()}

    async with httpx.AsyncClient(timeout=15.0) as client:
        res = await client.post(
            f"{settings.supabase_url}/auth/v1/signup",
            headers=_base_headers(),
            json=payload,
        )
    if res.status_code >= 400:
        raise SupabaseError(res.status_code, _extract_error(res))
    return res.json()


async def auth_login(email: str, password: str) -> dict[str, Any]:
    _ensure_configured()
    async with httpx.AsyncClient(timeout=15.0) as client:
        res = await client.post(
            f"{settings.supabase_url}/auth/v1/token?grant_type=password",
            headers=_base_headers(),
            json={"email": email, "password": password},
        )
    if res.status_code >= 400:
        raise SupabaseError(res.status_code, _extract_error(res))
    return res.json()


async def auth_refresh(refresh_token: str) -> dict[str, Any]:
    _ensure_configured()
    async with httpx.AsyncClient(timeout=15.0) as client:
        res = await client.post(
            f"{settings.supabase_url}/auth/v1/token?grant_type=refresh_token",
            headers=_base_headers(),
            json={"refresh_token": refresh_token},
        )
    if res.status_code >= 400:
        raise SupabaseError(res.status_code, _extract_error(res))
    return res.json()


async def auth_logout(access_token: str) -> None:
    _ensure_configured()
    async with httpx.AsyncClient(timeout=15.0) as client:
        await client.post(
            f"{settings.supabase_url}/auth/v1/logout",
            headers=_base_headers(access_token),
        )


async def auth_get_user(access_token: str) -> dict[str, Any]:
    _ensure_configured()
    async with httpx.AsyncClient(timeout=15.0) as client:
        res = await client.get(
            f"{settings.supabase_url}/auth/v1/user",
            headers=_base_headers(access_token),
        )
    if res.status_code >= 400:
        raise SupabaseError(res.status_code, _extract_error(res))
    return res.json()


async def get_profile(access_token: str, user_id: str) -> dict[str, Any] | None:
    _ensure_configured()
    async with httpx.AsyncClient(timeout=15.0) as client:
        res = await client.get(
            f"{settings.supabase_url}/rest/v1/profiles",
            headers=_base_headers(access_token),
            params={"id": f"eq.{user_id}", "select": "id,display_name,created_at", "limit": "1"},
        )
    if res.status_code >= 400:
        return None
    rows = res.json()
    return rows[0] if rows else None


async def update_profile(access_token: str, user_id: str, display_name: str) -> dict[str, Any]:
    _ensure_configured()
    headers = _base_headers(access_token)
    headers["Prefer"] = "return=representation"
    async with httpx.AsyncClient(timeout=15.0) as client:
        res = await client.patch(
            f"{settings.supabase_url}/rest/v1/profiles",
            headers=headers,
            params={"id": f"eq.{user_id}"},
            json={"display_name": display_name.strip()},
        )
    if res.status_code >= 400:
        raise SupabaseError(res.status_code, _extract_error(res))
    rows = res.json()
    if rows:
        return rows[0]
    # Upsert fallback if profile row didn't exist yet
    async with httpx.AsyncClient(timeout=15.0) as client:
        res = await client.post(
            f"{settings.supabase_url}/rest/v1/profiles",
            headers=headers,
            json={"id": user_id, "display_name": display_name.strip()},
        )
    if res.status_code >= 400:
        raise SupabaseError(res.status_code, _extract_error(res))
    rows = res.json()
    return rows[0] if rows else {"id": user_id, "display_name": display_name.strip()}


async def insert_prediction(access_token: str, record: dict[str, Any]) -> dict[str, Any]:
    _ensure_configured()
    headers = _base_headers(access_token)
    headers["Prefer"] = "return=representation"
    async with httpx.AsyncClient(timeout=15.0) as client:
        res = await client.post(
            f"{settings.supabase_url}/rest/v1/predictions",
            headers=headers,
            json=record,
        )
    if res.status_code >= 400:
        raise SupabaseError(res.status_code, _extract_error(res))
    rows = res.json()
    if not rows:
        raise SupabaseError(500, "Prediction was not persisted.")
    return rows[0]


async def list_predictions(
    access_token: str,
    user_id: str,
    limit: int = 100,
    offset: int = 0,
) -> list[dict[str, Any]]:
    _ensure_configured()
    async with httpx.AsyncClient(timeout=15.0) as client:
        res = await client.get(
            f"{settings.supabase_url}/rest/v1/predictions",
            headers=_base_headers(access_token),
            params={
                # Explicit backend user_id filter IN ADDITION to database RLS
                "user_id": f"eq.{user_id}",
                "select": "*",
                "order": "created_at.desc",
                "limit": str(limit),
                "offset": str(offset),
            },
        )
    if res.status_code >= 400:
        raise SupabaseError(res.status_code, _extract_error(res))
    return res.json()


async def get_prediction_by_id(
    access_token: str,
    user_id: str,
    prediction_id: str,
) -> dict[str, Any] | None:
    _ensure_configured()
    async with httpx.AsyncClient(timeout=15.0) as client:
        res = await client.get(
            f"{settings.supabase_url}/rest/v1/predictions",
            headers=_base_headers(access_token),
            params={
                "id": f"eq.{prediction_id}",
                "user_id": f"eq.{user_id}",
                "select": "*",
                "limit": "1",
            },
        )
    if res.status_code >= 400:
        raise SupabaseError(res.status_code, _extract_error(res))
    rows = res.json()
    return rows[0] if rows else None


async def delete_prediction_by_id(
    access_token: str,
    user_id: str,
    prediction_id: str,
) -> bool:
    _ensure_configured()
    headers = _base_headers(access_token)
    headers["Prefer"] = "return=representation"
    async with httpx.AsyncClient(timeout=15.0) as client:
        res = await client.delete(
            f"{settings.supabase_url}/rest/v1/predictions",
            headers=headers,
            params={
                "id": f"eq.{prediction_id}",
                "user_id": f"eq.{user_id}",
            },
        )
    if res.status_code >= 400:
        raise SupabaseError(res.status_code, _extract_error(res))
    rows = res.json()
    return bool(rows)
