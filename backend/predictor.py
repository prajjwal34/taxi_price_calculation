from __future__ import annotations

from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd
from sklearn.tree import DecisionTreeRegressor

from backend.config import settings

NUMERIC_INPUT_COLS = [
    "Trip_Distance_km",
    "Passenger_Count",
    "Base_Fare",
    "Per_Km_Rate",
    "Per_Minute_Rate",
    "Trip_Duration_Minutes",
]
TARGET_COL = "Trip_Price"
CATEGORICAL_INPUT_COLS = [
    "Time_of_Day",
    "Day_of_Week",
    "Traffic_Conditions",
    "Weather",
]
OHE_COLS = ["Time_of_Day", "Traffic_Conditions"]

# Exact column order after cell 10 (OneHotEncoder) and cell 13 (drop Trip_Price)
# in C:/Users/Dell/practice_regression/linear.ipynb
FALLBACK_FEATURE_ORDER = [
    "Trip_Distance_km",
    "Day_of_Week",
    "Passenger_Count",
    "Weather",
    "Base_Fare",
    "Per_Km_Rate",
    "Per_Minute_Rate",
    "Trip_Duration_Minutes",
    "Time_of_Day_Evening",
    "Time_of_Day_Morning",
    "Time_of_Day_Night",
    "Traffic_Conditions_Low",
    "Traffic_Conditions_Medium",
]

# In linear.ipynb cell 12, a single LabelEncoder instance was fit on Day_of_Week
# and then overwritten by Weather. LabelEncoder sorts classes alphabetically, so
# Weekday -> 0 and Weekend -> 1 reproduces the exact training encoding.
DAY_OF_WEEK_MAP = {
    "Weekday": 0,
    "Weekend": 1,
}


class TripPricePredictor:
    """Loads the existing trained DecisionTreeRegressor and fitted preprocessors
    from model.pkl without retraining or refitting any artifact.
    """

    def __init__(self, model_path: Path | None = None) -> None:
        self.model_path = model_path or settings.model_path
        if not self.model_path.exists():
            raise FileNotFoundError(
                f"Model artifact not found at '{self.model_path}'. "
                "Set MODEL_PATH in backend/.env or place model.pkl in the project root."
            )

        artifacts = joblib.load(self.model_path)
        required_keys = {"c", "n", "onehot_encoder", "label_encoder", "scaler", "model"}
        missing_keys = required_keys.difference(artifacts.keys())
        if missing_keys:
            raise ValueError(f"model.pkl is missing required artifact keys: {sorted(missing_keys)}")

        self.cat_imp = artifacts["c"]
        self.num_imp = artifacts["n"]
        self.ohe = artifacts["onehot_encoder"]
        self.le = artifacts["label_encoder"]
        self.scaler = artifacts["scaler"]
        self.model = artifacts["model"]

        # Verify selected model is DecisionTreeRegressor (Trip_Price is continuous)
        if not isinstance(self.model, DecisionTreeRegressor):
            raise TypeError(
                f"Expected saved model to be DecisionTreeRegressor for continuous target Trip_Price, "
                f"but found {type(self.model).__name__}."
            )

        self.num_imp_cols = list(
            getattr(self.num_imp, "feature_names_in_", NUMERIC_INPUT_COLS + [TARGET_COL])
        )
        self.cat_imp_cols = list(
            getattr(self.cat_imp, "feature_names_in_", CATEGORICAL_INPUT_COLS)
        )
        self.feature_order = list(
            getattr(self.scaler, "feature_names_in_", FALLBACK_FEATURE_ORDER)
        )

        # Ensure target column Trip_Price is NEVER part of input features
        if TARGET_COL in self.feature_order:
            raise ValueError(f"Target column '{TARGET_COL}' must not be present in model input features.")

        self.time_of_day_options = self._extract_ohe_categories(0, ["Afternoon", "Evening", "Morning", "Night"])
        self.traffic_options = self._extract_ohe_categories(1, ["High", "Low", "Medium"])
        self.weather_options = [str(x) for x in getattr(self.le, "classes_", ["Clear", "Rain", "Snow"])]
        self.day_of_week_options = list(DAY_OF_WEEK_MAP.keys())

        self.numeric_means: dict[str, float] = {}
        stats = getattr(self.num_imp, "statistics_", [])
        for col, val in zip(self.num_imp_cols, stats):
            if col != TARGET_COL:
                self.numeric_means[col] = round(float(val), 4)

        self.categorical_modes: dict[str, str] = {}
        cat_stats = getattr(self.cat_imp, "statistics_", [])
        for col, val in zip(self.cat_imp_cols, cat_stats):
            self.categorical_modes[col] = str(val)

    def _extract_ohe_categories(self, index: int, fallback: list[str]) -> list[str]:
        categories = getattr(self.ohe, "categories_", None)
        if categories is not None and len(categories) > index:
            return [str(v) for v in categories[index]]
        return fallback

    def get_metadata(self) -> dict[str, Any]:
        raw_params = self.model.get_params()
        params = {
            k: raw_params[k]
            for k in ("max_depth", "min_samples_leaf", "min_samples_split", "criterion")
            if k in raw_params
        }

        feature_importances: list[dict[str, Any]] = []
        if hasattr(self.model, "feature_importances_"):
            for name, score in zip(self.feature_order, self.model.feature_importances_):
                feature_importances.append(
                    {"feature": name, "importance": round(float(score), 4)}
                )
            feature_importances.sort(key=lambda item: item["importance"], reverse=True)

        return {
            "model_path": str(self.model_path),
            "model_type": type(self.model).__name__,
            "target_column": TARGET_COL,
            "is_regressor_verified": isinstance(self.model, DecisionTreeRegressor),
            "target_excluded_from_features": TARGET_COL not in self.feature_order,
            "model_params": params,
            "feature_count": len(self.feature_order),
            "feature_order": self.feature_order,
            "feature_importances": feature_importances,
            "numeric_defaults": self.numeric_means,
            "categorical_defaults": self.categorical_modes,
            "options": {
                "Time_of_Day": self.time_of_day_options,
                "Day_of_Week": self.day_of_week_options,
                "Traffic_Conditions": self.traffic_options,
                "Weather": self.weather_options,
            },
            "pipeline_steps": [
                "SimpleImputer (mean for numeric, most_frequent for categorical) — transform only",
                "OneHotEncoder (drop='first') on Time_of_Day & Traffic_Conditions — transform only",
                "LabelEncoder on Weather + alphabetical mapping (Weekday=0, Weekend=1) for Day_of_Week",
                "StandardScaler on the 13 ordered features (Trip_Price excluded) — transform only",
                "DecisionTreeRegressor.predict on scaled features",
            ],
        }

    def predict(self, payload: dict[str, Any]) -> dict[str, Any]:
        # Guard against callers ever attempting to inject Trip_Price
        if TARGET_COL in payload:
            raise ValueError(f"'{TARGET_COL}' is the target variable and must not be passed as an input feature.")

        imputed_fields: list[str] = []

        # 1. Numeric imputation using fitted num_imp (NEVER refit).
        # Note: linear.ipynb fit num_imp on 6 input cols + Trip_Price target,
        # so we pass NaN as a placeholder for Trip_Price and drop it immediately after.
        num_row: dict[str, Any] = {}
        for col in self.num_imp_cols:
            if col == TARGET_COL:
                num_row[col] = np.nan
            else:
                val = payload.get(col)
                if val is None:
                    imputed_fields.append(col)
                    num_row[col] = np.nan
                else:
                    num_row[col] = float(val)

        num_df = pd.DataFrame([num_row], columns=self.num_imp_cols)
        num_imputed = self.num_imp.transform(num_df)
        num_df = pd.DataFrame(num_imputed, columns=self.num_imp_cols)
        effective_num = {col: float(num_df.iloc[0][col]) for col in NUMERIC_INPUT_COLS}

        # 2. Categorical imputation using fitted cat_imp (dtype=object for pandas 2/3 safety).
        cat_row: dict[str, Any] = {}
        for col in self.cat_imp_cols:
            val = payload.get(col)
            if val is None or str(val).strip() == "":
                imputed_fields.append(col)
                cat_row[col] = np.nan
            else:
                cat_row[col] = str(val).strip()

        cat_df = pd.DataFrame([cat_row], columns=self.cat_imp_cols, dtype=object)
        cat_imputed = self.cat_imp.transform(cat_df)
        cat_df = pd.DataFrame(cat_imputed, columns=self.cat_imp_cols)
        effective_cat = {col: str(cat_df.iloc[0][col]) for col in CATEGORICAL_INPUT_COLS}

        # 3. Validate categorical values against training encoders.
        day_val = effective_cat["Day_of_Week"]
        if day_val not in DAY_OF_WEEK_MAP:
            raise ValueError(
                f"Unsupported Day_of_Week '{day_val}'. Allowed values: {list(DAY_OF_WEEK_MAP.keys())}."
            )

        weather_val = effective_cat["Weather"]
        if weather_val not in self.weather_options:
            raise ValueError(
                f"Unsupported Weather '{weather_val}'. Allowed values: {self.weather_options}."
            )

        time_val = effective_cat["Time_of_Day"]
        if time_val not in self.time_of_day_options:
            raise ValueError(
                f"Unsupported Time_of_Day '{time_val}'. Allowed values: {self.time_of_day_options}."
            )

        traffic_val = effective_cat["Traffic_Conditions"]
        if traffic_val not in self.traffic_options:
            raise ValueError(
                f"Unsupported Traffic_Conditions '{traffic_val}'. Allowed values: {self.traffic_options}."
            )

        # 4. One-hot encode Time_of_Day and Traffic_Conditions (fitted ohe, transform only).
        ohe_values = self.ohe.transform(cat_df[OHE_COLS])
        ohe_names = list(self.ohe.get_feature_names_out(OHE_COLS))
        ohe_df = pd.DataFrame(ohe_values, columns=ohe_names)

        # 5. Label encode Day_of_Week and Weather (reproducing linear.ipynb cell 12).
        features_dict: dict[str, float] = {
            **effective_num,
            "Day_of_Week": float(DAY_OF_WEEK_MAP[day_val]),
            "Weather": float(self.le.transform([weather_val])[0]),
        }
        for col in ohe_names:
            features_dict[col] = float(ohe_df.iloc[0][col])

        # 6. Order the 13 input features identically to training, scale, and predict.
        ordered_row = {col: features_dict.get(col, 0.0) for col in self.feature_order}
        X_df = pd.DataFrame([ordered_row], columns=self.feature_order)
        X_scaled = self.scaler.transform(X_df)
        predicted_price = float(self.model.predict(X_scaled)[0])

        # Transparent metered-fare arithmetic breakdown alongside ML prediction.
        base_cost = effective_num["Base_Fare"]
        distance_cost = effective_num["Trip_Distance_km"] * effective_num["Per_Km_Rate"]
        duration_cost = effective_num["Trip_Duration_Minutes"] * effective_num["Per_Minute_Rate"]
        formula_estimate = base_cost + distance_cost + duration_cost

        return {
            "predicted_price": round(predicted_price, 2),
            "model_type": type(self.model).__name__,
            "imputed_fields": imputed_fields,
            "effective_inputs": {
                **{k: round(v, 4) for k, v in effective_num.items()},
                **effective_cat,
            },
            "fare_breakdown": {
                "base_fare": round(base_cost, 2),
                "distance_cost": round(distance_cost, 2),
                "duration_cost": round(duration_cost, 2),
                "formula_estimate": round(formula_estimate, 2),
                "difference_from_model": round(predicted_price - formula_estimate, 2),
            },
        }
