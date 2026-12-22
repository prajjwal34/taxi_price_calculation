# TaxiFare AI — Full-Stack ML Prediction App

Full-stack Taxi Price Prediction application powered by your existing trained **`DecisionTreeRegressor`** (`C:/Users/Dell/practice_regression/model.pkl`), **FastAPI**, **Supabase PostgreSQL + Auth (RLS)**, and a **React + Vite + TypeScript + Tailwind CSS** dashboard.

## Project Structure

```text
regression_model/
├── backend/
│   ├── __init__.py
│   ├── .env.example          # Environment template (copy to backend/.env)
│   ├── auth.py               # JWT/HttpOnly cookie session dependency
│   ├── config.py             # Loads env vars and resolves model.pkl
│   ├── main.py               # FastAPI REST endpoints
│   ├── predictor.py          # Loads saved DecisionTreeRegressor & preprocessors (no retraining)
│   ├── supabase_client.py    # Supabase Auth & PostgREST client using user JWT (RLS enforced)
│   └── test_isolation.py     # Two-account auth & RLS isolation verification script
├── frontend/                 # React + Vite + TypeScript + Tailwind CSS + Lucide + Recharts
│   ├── package.json
│   ├── vite.config.ts        # Proxies /api to http://127.0.0.1:8000
│   └── src/
│       ├── pages/            # Login, Register, Dashboard, Predict, History, Analytics, Settings
│       ├── components/       # AppShell, ProtectedRoute, PredictionDetailModal
│       ├── context/          # AuthContext
│       └── lib/api.ts        # Typed API client (credentials: "include")
├── supabase/
│   └── schema.sql            # PostgreSQL tables + strict Row Level Security policies
├── reg.py                    # Original model loader snippet (unchanged)
└── requirements.txt
```

## Model Verification Notes (`linear.ipynb` → `model.pkl`)

- **Selected Model**: `DecisionTreeRegressor(max_depth=4, min_samples_leaf=20)` (verified at startup with `isinstance(model, DecisionTreeRegressor)`).
- **No Retraining / No Refitting**: Loads `c`, `n`, `onehot_encoder`, `label_encoder`, `scaler`, and `model` directly from `model.pkl` and calls `.transform()` / `.predict()` only.
- **Target Exclusion**: Explicitly verifies `Trip_Price` is NOT in `scaler.feature_names_in_` and forbids `Trip_Price` or `user_id` in `POST /api/predict` (`extra="forbid"`).
- **Exact Preprocessing Parity**:
  - `num_imp` was fit on 6 input numeric columns + `Trip_Price`; `predictor.py` passes `NaN` for `Trip_Price` during `.transform()` and immediately drops it.
  - `ohe` encodes `Time_of_Day` and `Traffic_Conditions` (`drop="first"`).
  - `le` was fit on `Day_of_Week` then overwritten by `Weather` in `linear.ipynb`, so `predictor.py` uses `le` for `Weather` and alphabetical mapping (`Weekday=0`, `Weekend=1`) for `Day_of_Week`.

## 1. Set Up Supabase PostgreSQL & RLS

1. Create a Supabase project (https://supabase.com).
2. Open **SQL Editor** and run the full contents of [`supabase/schema.sql`](supabase/schema.sql).
   - Creates `public.profiles` (minimal `display_name` only) and `public.predictions`.
   - Revokes `anon` access and enables **Row Level Security** so every user can only `SELECT`, `INSERT`, and `DELETE` rows where `auth.uid() = user_id`.
3. Copy `backend/.env.example` to `backend/.env` and fill in your **Project URL** and **Anon (public) Key**:

   ```powershell
   Copy-Item backend\.env.example backend\.env
   ```

   > Never place `SUPABASE_SERVICE_ROLE_KEY` in frontend code. This app enforces RLS using each user's own JWT, so no service-role key is required anywhere.

## 2. Run the FastAPI Backend

```powershell
pip install -r requirements.txt
uvicorn backend.main:app --reload
```

- API Health: http://127.0.0.1:8000/api/health
- Model Info: http://127.0.0.1:8000/api/model-info
- Swagger Docs: http://127.0.0.1:8000/docs

## 3. Run the React Frontend

```powershell
cd frontend
npm.cmd install
npm.cmd run dev
```

Open http://localhost:5173 (Vite proxies `/api` to `http://127.0.0.1:8000` so HttpOnly session cookies work cleanly on the same origin).

> Note: On Windows PowerShell where `npm.ps1` is blocked by execution policy, use `npm.cmd`.

## 4. API Endpoints

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Public | Model load & Supabase config status |
| `GET` | `/api/model-info` | Public | Saved `DecisionTreeRegressor` metadata & feature importances |
| `POST` | `/api/auth/register` | Public | Register a new account (Supabase Auth password hashing) |
| `POST` | `/api/auth/login` | Public | Sign in and set HttpOnly session cookies |
| `POST` | `/api/auth/logout` | Session | Sign out and clear session cookies |
| `GET` | `/api/auth/me` | Required | Current authenticated user profile |
| `PATCH` | `/api/auth/me` | Required | Update display name |
| `POST` | `/api/predict` | Required | Predict `Trip_Price` & save under authenticated `user_id` |
| `GET` | `/api/history` | Required | List only the current user's predictions |
| `GET` | `/api/history/{prediction_id}` | Required | Get one prediction (404 if owned by another user) |
| `DELETE` | `/api/history/{prediction_id}` | Required | Delete one prediction (404 if owned by another user) |
| `GET` | `/api/analytics` | Required | Personal chart aggregations + real `model.pkl` importances |

## 5. Verify Two-Account Isolation

With FastAPI running and `backend/.env` configured:

```powershell
$env:TEST_EMAIL_A = "alice.test@example.com"
$env:TEST_PASS_A  = "StrongPass!123"
$env:TEST_EMAIL_B = "bob.test@example.com"
$env:TEST_PASS_B  = "StrongPass!456"
python backend/test_isolation.py
```

This checks 401 enforcement, `DecisionTreeRegressor` + target exclusion, rejection of injected `user_id`/`Trip_Price`, and verifies Account A cannot list, view, or delete Account B's records.
