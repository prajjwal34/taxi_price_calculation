from __future__ import annotations

from dataclasses import dataclass

from fastapi import HTTPException, Request, Response

from backend.config import settings
from backend.supabase_client import SupabaseError, auth_get_user


@dataclass(frozen=True)
class AuthenticatedUser:
    id: str
    email: str
    access_token: str
    created_at: str | None = None
    display_name: str | None = None


def set_auth_cookies(response: Response, access_token: str, refresh_token: str | None = None, expires_in: int = 3600) -> None:
    response.set_cookie(
        key=settings.access_cookie_name,
        value=access_token,
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
        max_age=expires_in,
        path="/",
    )
    if refresh_token:
        response.set_cookie(
            key=settings.refresh_cookie_name,
            value=refresh_token,
            httponly=True,
            secure=settings.cookie_secure,
            samesite="lax",
            max_age=60 * 60 * 24 * 30,  # 30 days
            path="/",
        )


def clear_auth_cookies(response: Response) -> None:
    response.delete_cookie(key=settings.access_cookie_name, path="/")
    response.delete_cookie(key=settings.refresh_cookie_name, path="/")


def extract_access_token(request: Request) -> str | None:
    auth_header = request.headers.get("Authorization", "")
    if auth_header.lower().startswith("bearer "):
        token = auth_header[7:].strip()
        if token:
            return token
    cookie_token = request.cookies.get(settings.access_cookie_name)
    if cookie_token:
        return cookie_token.strip()
    return None


async def get_current_user(request: Request) -> AuthenticatedUser:
    """Strictly resolves the authenticated user from Supabase Auth JWT.

    Never accepts or trusts a user_id from request body or query parameters.
    """
    token = extract_access_token(request)
    if not token:
        raise HTTPException(status_code=401, detail="Authentication required. Please log in.")

    try:
        user_data = await auth_get_user(token)
    except SupabaseError as exc:
        if exc.status_code == 503:
            raise HTTPException(status_code=503, detail=exc.message) from exc
        raise HTTPException(status_code=401, detail="Invalid or expired session. Please log in again.") from exc

    user_id = user_data.get("id")
    email = user_data.get("email")
    if not user_id or not email:
        raise HTTPException(status_code=401, detail="Invalid authentication token payload.")

    meta = user_data.get("user_metadata") or {}
    display_name = meta.get("display_name")

    return AuthenticatedUser(
        id=str(user_id),
        email=str(email),
        access_token=token,
        created_at=user_data.get("created_at"),
        display_name=str(display_name) if display_name else None,
    )
