"""End-to-end verification script for TaxiFare AI.

Tests:
1. Unauthenticated requests are rejected (401).
2. Model metadata confirms DecisionTreeRegressor and excludes Trip_Price.
3. Injecting user_id or Trip_Price in POST /api/predict is rejected (422).
4. Account A and Account B can register/log in and create predictions.
5. Account A cannot see, fetch, or delete Account B's prediction records.
6. Cleans up test predictions created during verification.

Usage (with FastAPI running on http://127.0.0.1:8000 and Supabase configured):
    $env:TEST_EMAIL_A="alice.test@example.com"
    $env:TEST_PASS_A="StrongPass!123"
    $env:TEST_EMAIL_B="bob.test@example.com"
    $env:TEST_PASS_B="StrongPass!456"
    python backend/test_isolation.py
"""

from __future__ import annotations

import os
import sys

import httpx

BASE_URL = os.getenv("TEST_BASE_URL", "http://127.0.0.1:8000").rstrip("/")


def login_or_register(client: httpx.Client, email: str, password: str, name: str) -> dict:
    login_res = client.post("/api/auth/login", json={"email": email, "password": password})
    if login_res.status_code == 200:
        return login_res.json()["user"]

    reg_res = client.post(
        "/api/auth/register",
        json={"email": email, "password": password, "display_name": name},
    )
    assert reg_res.status_code == 201, f"Register failed for {email}: {reg_res.text}"
    data = reg_res.json()
    assert not data["requires_email_confirmation"], (
        f"Email confirmation is enabled in Supabase for {email}. Confirm the email or disable "
        "confirmation for test accounts in Supabase Auth -> Providers -> Email."
    )
    return data["user"]


def main() -> None:
    email_a = os.getenv("TEST_EMAIL_A")
    pass_a = os.getenv("TEST_PASS_A")
    email_b = os.getenv("TEST_EMAIL_B")
    pass_b = os.getenv("TEST_PASS_B")
    if not all([email_a, pass_a, email_b, pass_b]):
        print("Set TEST_EMAIL_A, TEST_PASS_A, TEST_EMAIL_B, TEST_PASS_B before running.")
        sys.exit(2)

    # 1. Verify health & model metadata
    with httpx.Client(base_url=BASE_URL, timeout=15.0) as anon:
        health = anon.get("/api/health")
        assert health.status_code == 200, health.text
        h = health.json()
        assert h["model_loaded"] is True, f"Model not loaded: {h}"
        assert h["model_type"] == "DecisionTreeRegressor", f"Unexpected model: {h}"
        assert h["supabase_configured"] is True, f"Supabase not configured: {h}"

        info = anon.get("/api/model-info").json()
        assert info["is_regressor_verified"] is True
        assert info["target_excluded_from_features"] is True
        assert "Trip_Price" not in info["feature_order"]
        print("[PASS] Model verified as DecisionTreeRegressor with Trip_Price excluded.")

        # 2. Verify private routes reject unauthenticated access
        for method, path in [
            ("GET", "/api/auth/me"),
            ("GET", "/api/history"),
            ("GET", "/api/analytics"),
            ("POST", "/api/predict"),
        ]:
            r = anon.request(method, path, json={} if method == "POST" else None)
            assert r.status_code == 401, f"Expected 401 on {method} {path}, got {r.status_code}"
        print("[PASS] Unauthenticated requests rejected with 401.")

    client_a = httpx.Client(base_url=BASE_URL, timeout=15.0)
    client_b = httpx.Client(base_url=BASE_URL, timeout=15.0)
    try:
        user_a = login_or_register(client_a, email_a, pass_a, "Account A")
        user_b = login_or_register(client_b, email_b, pass_b, "Account B")
        assert user_a["id"] != user_b["id"], "Test accounts must have distinct user IDs."
        print("[PASS] Authenticated Account A and Account B with separate sessions.")

        # 3. Verify extra forbidden fields (user_id / Trip_Price) are rejected
        bad_payload = {
            "Trip_Distance_km": 10.0,
            "user_id": user_b["id"],
        }
        assert client_a.post("/api/predict", json=bad_payload).status_code == 422
        assert client_a.post("/api/predict", json={"Trip_Distance_km": 10.0, "Trip_Price": 99.0}).status_code == 422
        print("[PASS] Injecting user_id or Trip_Price into /api/predict rejected with 422.")

        # 4. Create one prediction for each account
        pred_a = client_a.post(
            "/api/predict",
            json={
                "Trip_Distance_km": 12.5,
                "Passenger_Count": 1,
                "Base_Fare": 3.0,
                "Per_Km_Rate": 1.1,
                "Per_Minute_Rate": 0.25,
                "Trip_Duration_Minutes": 28.0,
                "Time_of_Day": "Morning",
                "Day_of_Week": "Weekday",
                "Traffic_Conditions": "Low",
                "Weather": "Clear",
            },
        )
        assert pred_a.status_code == 201, pred_a.text
        rec_a = pred_a.json()

        pred_b = client_b.post(
            "/api/predict",
            json={
                "Trip_Distance_km": 38.0,
                "Passenger_Count": 3,
                "Base_Fare": 4.2,
                "Per_Km_Rate": 1.8,
                "Per_Minute_Rate": 0.4,
                "Trip_Duration_Minutes": 70.0,
                "Time_of_Day": "Evening",
                "Day_of_Week": "Weekend",
                "Traffic_Conditions": "High",
                "Weather": "Rain",
            },
        )
        assert pred_b.status_code == 201, pred_b.text
        rec_b = pred_b.json()
        print(f"[PASS] Created private predictions: A={rec_a['id']}, B={rec_b['id']}")

        # 5. Cross-account read & list isolation
        hist_a_ids = {row["id"] for row in client_a.get("/api/history").json()["items"]}
        hist_b_ids = {row["id"] for row in client_b.get("/api/history").json()["items"]}
        assert rec_a["id"] in hist_a_ids and rec_b["id"] not in hist_a_ids
        assert rec_b["id"] in hist_b_ids and rec_a["id"] not in hist_b_ids

        assert client_a.get(f"/api/history/{rec_b['id']}").status_code == 404
        assert client_b.get(f"/api/history/{rec_a['id']}").status_code == 404
        print("[PASS] Cross-account history listing and detail lookup blocked.")

        # 6. Cross-account delete isolation
        assert client_a.delete(f"/api/history/{rec_b['id']}").status_code == 404
        assert client_b.get(f"/api/history/{rec_b['id']}").status_code == 200
        print("[PASS] Account A could not delete Account B's prediction record.")

        # 7. Cleanup own records
        assert client_a.delete(f"/api/history/{rec_a['id']}").status_code == 200
        assert client_b.delete(f"/api/history/{rec_b['id']}").status_code == 200
        client_a.post("/api/auth/logout")
        client_b.post("/api/auth/logout")
        print("[PASS] Cleanup and logout succeeded. ALL ISOLATION CHECKS PASSED!")
    finally:
        client_a.close()
        client_b.close()


if __name__ == "__main__":
    main()
