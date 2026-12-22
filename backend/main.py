from __future__ import annotations

from collections import defaultdict
from contextlib import asynccontextmanager
from typing import Any
from uuid import UUID

from fastapi import Depends, FastAPI, HTTPException, Query, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, ConfigDict, EmailStr, Field

from backend.auth import (
    AuthenticatedUser,
    clear_auth_cookies,
    extract_access_token,
    get_current_user,
    set_auth_cookies,
)
from backend.config import settings
from backend.predictor import TripPricePredictor
from backend.supabase_client import (
    SupabaseError,
    auth_login,
    auth_logout,
    auth_signup,
    delete_prediction_by_id,
    get_prediction_by_id,
    get_profile,
    insert_prediction,
    list_predictions,
    update_profile,
)

predictor: TripPricePredictor | None = None
model_load_error: str | None = None


def _load_model() -> None:
    global predictor, model_load_error
    try:
        predictor = TripPricePredictor()
        model_load_error = None
    except Exception as exc:  # surfaced via /api/health and 503 responses
        predictor = None
        model_load_error = str(exc)


@asynccontextmanager
async def lifespan(_: FastAPI):
    _load_model()
    yield


app = FastAPI(
    title="TaxiFare AI API",
    description=(
        "Secure FastAPI backend serving the saved DecisionTreeRegressor pipeline "
        "with Supabase Auth, PostgreSQL persistence, and Row Level Security."
    ),
    version="2.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization"],
)


# ---------------------------------------------------------------------------
# Pydantic Schemas
# ---------------------------------------------------------------------------
class RegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    display_name: str | None = Field(default=None, max_length=80)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class ProfileUpdateRequest(BaseModel):
    display_name: str = Field(min_length=1, max_length=80)


class TripPredictionRequest(BaseModel):
    # Forbid extra fields (including Trip_Price or user_id) so callers cannot inject them
    model_config = ConfigDict(extra="forbid")

    Trip_Distance_km: float | None = Field(default=None, ge=0, le=500)
    Passenger_Count: float | None = Field(default=None, ge=1, le=8)
    Base_Fare: float | None = Field(default=None, ge=0, le=100)
    Per_Km_Rate: float | None = Field(default=None, ge=0, le=50)
    Per_Minute_Rate: float | None = Field(default=None, ge=0, le=20)
    Trip_Duration_Minutes: float | None = Field(default=None, ge=0, le=600)
    Time_of_Day: str | None = Field(default=None, max_length=32)
    Day_of_Week: str | None = Field(default=None, max_length=32)
    Traffic_Conditions: str | None = Field(default=None, max_length=32)
    Weather: str | None = Field(default=None, max_length=32)


def _format_prediction_row(row: dict[str, Any]) -> dict[str, Any]:
    formula = float(row["formula_estimate"])
    predicted = float(row["predicted_price"])
    return {
        "id": row["id"],
        "created_at": row["created_at"],
        "predicted_price": round(predicted, 2),
        "model_type": row["model_type"],
        "imputed_fields": row.get("imputed_fields") or [],
        "trip_distance_km": row["trip_distance_km"],
        "time_of_day": row["time_of_day"],
        "day_of_week": row["day_of_week"],
        "passenger_count": row["passenger_count"],
        "traffic_conditions": row["traffic_conditions"],
        "weather": row["weather"],
        "base_fare": row["base_fare"],
        "per_km_rate": row["per_km_rate"],
        "per_minute_rate": row["per_minute_rate"],
        "trip_duration_minutes": row["trip_duration_minutes"],
        "fare_breakdown": {
            "base_fare": round(float(row["base_cost"]), 2),
            "distance_cost": round(float(row["distance_cost"]), 2),
            "duration_cost": round(float(row["duration_cost"]), 2),
            "formula_estimate": round(formula, 2),
            "difference_from_model": round(predicted - formula, 2),
        },
    }


def _require_model() -> TripPricePredictor:
    if predictor is None:
        raise HTTPException(
            status_code=503,
            detail=model_load_error or "DecisionTreeRegressor model artifact is not loaded.",
        )
    return predictor


# ---------------------------------------------------------------------------
# Public Health & Model Metadata Endpoints
# ---------------------------------------------------------------------------
@app.get("/api/health")
def health_check() -> dict[str, Any]:
    return {
        "status": "ok" if (predictor is not None and settings.supabase_configured) else "degraded",
        "model_loaded": predictor is not None,
        "model_type": type(predictor.model).__name__ if predictor else None,
        "model_error": model_load_error,
        "supabase_configured": settings.supabase_configured,
    }


@app.get("/api/model-info")
def get_model_info() -> dict[str, Any]:
    model_service = _require_model()
    return model_service.get_metadata()


# ---------------------------------------------------------------------------
# Authentication Endpoints (Supabase Auth + HttpOnly Cookies)
# ---------------------------------------------------------------------------
@app.post("/api/auth/register", status_code=201)
async def register(payload: RegisterRequest, response: Response) -> dict[str, Any]:
    try:
        result = await auth_signup(
            email=str(payload.email).strip().lower(),
            password=payload.password,
            display_name=payload.display_name,
        )
    except SupabaseError as exc:
        status = 409 if "already" in exc.message.lower() else exc.status_code
        raise HTTPException(status_code=status, detail=exc.message) from exc

    access_token = result.get("access_token")
    refresh_token = result.get("refresh_token")
    expires_in = int(result.get("expires_in") or 3600)
    user = result.get("user") or result

    if access_token:
        set_auth_cookies(response, access_token, refresh_token, expires_in)

    user_meta = user.get("user_metadata") or {}
    return {
        "user": {
            "id": user.get("id"),
            "email": user.get("email"),
            "display_name": user_meta.get("display_name") or payload.display_name,
            "created_at": user.get("created_at"),
        },
        "requires_email_confirmation": access_token is None,
        "message": (
            "Account created and signed in."
            if access_token
            else "Account created. Please check your email to confirm your account before logging in."
        ),
    }


@app.post("/api/auth/login")
async def login(payload: LoginRequest, response: Response) -> dict[str, Any]:
    try:
        result = await auth_login(
            email=str(payload.email).strip().lower(),
            password=payload.password,
        )
    except SupabaseError as exc:
        status = 401 if exc.status_code in (400, 401) else exc.status_code
        detail = "Invalid email or password." if status == 401 else exc.message
        raise HTTPException(status_code=status, detail=detail) from exc

    access_token = result.get("access_token")
    if not access_token:
        raise HTTPException(status_code=500, detail="Authentication provider did not return a session token.")

    refresh_token = result.get("refresh_token")
    expires_in = int(result.get("expires_in") or 3600)
    set_auth_cookies(response, access_token, refresh_token, expires_in)

    user = result.get("user") or {}
    profile = await get_profile(access_token, user.get("id", "")) if user.get("id") else None
    user_meta = user.get("user_metadata") or {}
    display_name = (profile or {}).get("display_name") or user_meta.get("display_name")

    return {
        "user": {
            "id": user.get("id"),
            "email": user.get("email"),
            "display_name": display_name,
            "created_at": user.get("created_at"),
        },
        "message": "Logged in successfully.",
    }


@app.post("/api/auth/logout")
async def logout(request: Request, response: Response) -> dict[str, Any]:
    token = extract_access_token(request)
    if token and settings.supabase_configured:
        try:
            await auth_logout(token)
        except Exception:
            pass
    clear_auth_cookies(response)
    return {"message": "Logged out successfully."}


@app.get("/api/auth/me")
async def get_me(current_user: AuthenticatedUser = Depends(get_current_user)) -> dict[str, Any]:
    profile = await get_profile(current_user.access_token, current_user.id)
    return {
        "user": {
            "id": current_user.id,
            "email": current_user.email,
            "display_name": (profile or {}).get("display_name") or current_user.display_name,
            "created_at": (profile or {}).get("created_at") or current_user.created_at,
        }
    }


@app.patch("/api/auth/me")
async def update_me(
    payload: ProfileUpdateRequest,
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> dict[str, Any]:
    try:
        profile = await update_profile(
            current_user.access_token,
            current_user.id,
            payload.display_name,
        )
    except SupabaseError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc

    return {
        "user": {
            "id": current_user.id,
            "email": current_user.email,
            "display_name": profile.get("display_name"),
            "created_at": profile.get("created_at") or current_user.created_at,
        }
    }


# ---------------------------------------------------------------------------
# Protected Prediction & Private History Endpoints
# ---------------------------------------------------------------------------
@app.post("/api/predict", status_code=201)
async def predict_trip_price(
    payload: TripPredictionRequest,
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> dict[str, Any]:
    model_service = _require_model()
    try:
        result = model_service.predict(payload.model_dump())
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Prediction failed: {exc}") from exc

    eff = result["effective_inputs"]
    bd = result["fare_breakdown"]

    # Always bind the record to the authenticated user_id from the verified JWT.
    db_record = {
        "user_id": current_user.id,
        "trip_distance_km": eff["Trip_Distance_km"],
        "time_of_day": eff["Time_of_Day"],
        "day_of_week": eff["Day_of_Week"],
        "passenger_count": eff["Passenger_Count"],
        "traffic_conditions": eff["Traffic_Conditions"],
        "weather": eff["Weather"],
        "base_fare": eff["Base_Fare"],
        "per_km_rate": eff["Per_Km_Rate"],
        "per_minute_rate": eff["Per_Minute_Rate"],
        "trip_duration_minutes": eff["Trip_Duration_Minutes"],
        "imputed_fields": result["imputed_fields"],
        "predicted_price": result["predicted_price"],
        "formula_estimate": bd["formula_estimate"],
        "base_cost": bd["base_fare"],
        "distance_cost": bd["distance_cost"],
        "duration_cost": bd["duration_cost"],
        "model_type": result["model_type"],
    }

    try:
        saved = await insert_prediction(current_user.access_token, db_record)
    except SupabaseError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc

    return _format_prediction_row(saved)


@app.get("/api/history")
async def get_history(
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> dict[str, Any]:
    try:
        rows = await list_predictions(
            current_user.access_token,
            current_user.id,
            limit=limit,
            offset=offset,
        )
    except SupabaseError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc

    return {
        "items": [_format_prediction_row(row) for row in rows],
        "count": len(rows),
    }


@app.get("/api/history/{prediction_id}")
async def get_history_item(
    prediction_id: UUID,
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> dict[str, Any]:
    try:
        row = await get_prediction_by_id(
            current_user.access_token,
            current_user.id,
            str(prediction_id),
        )
    except SupabaseError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc

    if not row:
        raise HTTPException(status_code=404, detail="Prediction record not found.")

    return _format_prediction_row(row)


@app.delete("/api/history/{prediction_id}")
async def delete_history_item(
    prediction_id: UUID,
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> dict[str, Any]:
    try:
        deleted = await delete_prediction_by_id(
            current_user.access_token,
            current_user.id,
            str(prediction_id),
        )
    except SupabaseError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc

    if not deleted:
        raise HTTPException(status_code=404, detail="Prediction record not found.")

    return {"deleted": True, "id": str(prediction_id)}


@app.get("/api/analytics")
async def get_analytics(
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> dict[str, Any]:
    try:
        rows = await list_predictions(
            current_user.access_token,
            current_user.id,
            limit=500,
            offset=0,
        )
    except SupabaseError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc

    model_info = predictor.get_metadata() if predictor else None
    total = len(rows)

    if total == 0:
        return {
            "summary": {
                "total_predictions": 0,
                "average_price": None,
                "min_price": None,
                "max_price": None,
                "total_distance_km": 0.0,
                "average_distance_km": None,
                "average_duration_minutes": None,
            },
            "recent_trend": [],
            "by_time_of_day": [],
            "by_traffic": [],
            "by_weather": [],
            "by_day_of_week": [],
            "model_feature_importances": (model_info or {}).get("feature_importances", []),
            "model_type": (model_info or {}).get("model_type"),
            "model_params": (model_info or {}).get("model_params", {}),
        }

    prices = [float(r["predicted_price"]) for r in rows]
    distances = [float(r["trip_distance_km"]) for r in rows]
    durations = [float(r["trip_duration_minutes"]) for r in rows]

    def _group_avg(key: str) -> list[dict[str, Any]]:
        buckets: dict[str, list[float]] = defaultdict(list)
        for r in rows:
            buckets[str(r[key])].append(float(r["predicted_price"]))
        return [
            {
                "label": label,
                "count": len(vals),
                "average_price": round(sum(vals) / len(vals), 2),
            }
            for label, vals in sorted(buckets.items())
        ]

    # Chronological trend (up to 20 most recent trips)
    recent_chronological = list(reversed(rows[:20]))
    recent_trend = [
        {
            "id": r["id"],
            "created_at": r["created_at"],
            "predicted_price": round(float(r["predicted_price"]), 2),
            "formula_estimate": round(float(r["formula_estimate"]), 2),
            "trip_distance_km": round(float(r["trip_distance_km"]), 2),
        }
        for r in recent_chronological
    ]

    return {
        "summary": {
            "total_predictions": total,
            "average_price": round(sum(prices) / total, 2),
            "min_price": round(min(prices), 2),
            "max_price": round(max(prices), 2),
            "total_distance_km": round(sum(distances), 2),
            "average_distance_km": round(sum(distances) / total, 2),
            "average_duration_minutes": round(sum(durations) / total, 2),
        },
        "recent_trend": recent_trend,
        "by_time_of_day": _group_avg("time_of_day"),
        "by_traffic": _group_avg("traffic_conditions"),
        "by_weather": _group_avg("weather"),
        "by_day_of_week": _group_avg("day_of_week"),
        "model_feature_importances": (model_info or {}).get("feature_importances", []),
        "model_type": (model_info or {}).get("model_type"),
        "model_params": (model_info or {}).get("model_params", {}),
    }
