import { useEffect, useState, type FormEvent } from "react";
import { Calculator, CheckCircle2, Loader2, Sparkles } from "lucide-react";
import { api, ApiError, formatCurrency, formatSignedCurrency } from "../lib/api";
import type { ModelInfo, PredictionInput, PredictionRecord } from "../types";

const PRESETS: Record<string, Record<string, string>> = {
  city: {
    Trip_Distance_km: "8.6",
    Trip_Duration_Minutes: "22.5",
    Passenger_Count: "1",
    Base_Fare: "2.55",
    Per_Km_Rate: "1.20",
    Per_Minute_Rate: "0.28",
    Time_of_Day: "Morning",
    Day_of_Week: "Weekday",
    Traffic_Conditions: "Low",
    Weather: "Clear",
  },
  airport: {
    Trip_Distance_km: "41.8",
    Trip_Duration_Minutes: "64.0",
    Passenger_Count: "2",
    Base_Fare: "4.50",
    Per_Km_Rate: "1.75",
    Per_Minute_Rate: "0.35",
    Time_of_Day: "Evening",
    Day_of_Week: "Weekend",
    Traffic_Conditions: "Medium",
    Weather: "Clear",
  },
  rush: {
    Trip_Distance_km: "24.5",
    Trip_Duration_Minutes: "89.3",
    Passenger_Count: "3",
    Base_Fare: "3.90",
    Per_Km_Rate: "1.65",
    Per_Minute_Rate: "0.48",
    Time_of_Day: "Evening",
    Day_of_Week: "Weekday",
    Traffic_Conditions: "High",
    Weather: "Rain",
  },
};

const EMPTY_FORM: Record<string, string> = {
  Trip_Distance_km: "",
  Trip_Duration_Minutes: "",
  Passenger_Count: "",
  Base_Fare: "",
  Per_Km_Rate: "",
  Per_Minute_Rate: "",
  Time_of_Day: "",
  Day_of_Week: "",
  Traffic_Conditions: "",
  Weather: "",
};

export function PredictPage() {
  const [modelInfo, setModelInfo] = useState<ModelInfo | null>(null);
  const [form, setForm] = useState<Record<string, string>>(PRESETS.city);
  const [result, setResult] = useState<PredictionRecord | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    void api
      .modelInfo()
      .then(setModelInfo)
      .catch(() => setModelInfo(null));
  }, []);

  const updateField = (key: string, value: string) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const toNullableNumber = (raw: string): number | null => {
    const trimmed = raw.trim();
    if (trimmed === "") return null;
    const num = Number(trimmed);
    return Number.isFinite(num) ? num : null;
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    const payload: PredictionInput = {
      Trip_Distance_km: toNullableNumber(form.Trip_Distance_km),
      Trip_Duration_Minutes: toNullableNumber(form.Trip_Duration_Minutes),
      Passenger_Count: toNullableNumber(form.Passenger_Count),
      Base_Fare: toNullableNumber(form.Base_Fare),
      Per_Km_Rate: toNullableNumber(form.Per_Km_Rate),
      Per_Minute_Rate: toNullableNumber(form.Per_Minute_Rate),
      Time_of_Day: form.Time_of_Day.trim() || null,
      Day_of_Week: form.Day_of_Week.trim() || null,
      Traffic_Conditions: form.Traffic_Conditions.trim() || null,
      Weather: form.Weather.trim() || null,
    };

    try {
      const saved = await api.predict(payload);
      setResult(saved);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Prediction failed.");
    } finally {
      setSubmitting(false);
    }
  };

  const opts = modelInfo?.options ?? {
    Time_of_Day: ["Afternoon", "Evening", "Morning", "Night"],
    Day_of_Week: ["Weekday", "Weekend"],
    Traffic_Conditions: ["High", "Low", "Medium"],
    Weather: ["Clear", "Rain", "Snow"],
  };

  const bd = result?.fare_breakdown;
  const totalParts = bd ? Math.max(bd.base_fare + bd.distance_cost + bd.duration_cost, 0.01) : 1;

  return (
    <div className="animate-fade-in space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-widest text-purple-400">
          Inference Engine
        </p>
        <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-white">
          Predict Taxi Fare
        </h1>
        <p className="mt-1 text-sm text-slate-400">
          Uses your saved <code className="text-slate-300">DecisionTreeRegressor</code> pipeline. Every prediction is saved privately to your account.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <form onSubmit={(e) => void handleSubmit(e)} className="glass-card rounded-2xl p-6 lg:col-span-7">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-bold text-white">Trip Details</span>
            <div className="flex flex-wrap gap-2">
              {Object.entries({ city: "City Hop", airport: "Airport Run", rush: "Rainy Rush" }).map(
                ([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      setError(null);
                      setForm(PRESETS[key]);
                    }}
                    className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-xs font-medium text-slate-300 transition hover:border-blue-400/40 hover:bg-blue-500/15 hover:text-blue-200"
                  >
                    {label}
                  </button>
                )
              )}
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setForm(EMPTY_FORM);
                }}
                className="rounded-full border border-white/10 px-3 py-1 text-xs font-medium text-slate-400 hover:bg-white/5 hover:text-white"
              >
                Clear
              </button>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            {[
              { id: "Trip_Distance_km", label: "Distance (km)", step: "0.1", min: 0, max: 500 },
              { id: "Trip_Duration_Minutes", label: "Duration (min)", step: "0.1", min: 0, max: 600 },
              { id: "Passenger_Count", label: "Passengers", step: "1", min: 1, max: 8 },
              { id: "Base_Fare", label: "Base Fare ($)", step: "0.01", min: 0, max: 100 },
              { id: "Per_Km_Rate", label: "Per Km Rate ($)", step: "0.01", min: 0, max: 50 },
              { id: "Per_Minute_Rate", label: "Per Min Rate ($)", step: "0.01", min: 0, max: 20 },
            ].map((field) => {
              const meanHint = modelInfo?.numeric_defaults?.[field.id];
              return (
                <label key={field.id} className="block">
                  <span className="mb-1.5 block text-xs font-medium text-slate-300">
                    {field.label}
                  </span>
                  <input
                    type="number"
                    step={field.step}
                    min={field.min}
                    max={field.max}
                    value={form[field.id]}
                    onChange={(e) => updateField(field.id, e.target.value)}
                    placeholder={meanHint !== undefined ? `Impute: ${meanHint}` : "Optional"}
                    className="glass-input w-full rounded-xl px-3 py-2.5 text-sm text-white placeholder:text-slate-500"
                  />
                </label>
              );
            })}
          </div>

          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            {(
              [
                ["Time_of_Day", "Time of Day", opts.Time_of_Day],
                ["Day_of_Week", "Day of Week", opts.Day_of_Week],
                ["Traffic_Conditions", "Traffic Conditions", opts.Traffic_Conditions],
                ["Weather", "Weather", opts.Weather],
              ] as const
            ).map(([key, label, values]) => {
              const modeHint = modelInfo?.categorical_defaults?.[key];
              return (
                <label key={key} className="block">
                  <span className="mb-1.5 block text-xs font-medium text-slate-300">{label}</span>
                  <select
                    value={form[key]}
                    onChange={(e) => updateField(key, e.target.value)}
                    className="glass-input w-full rounded-xl px-3 py-2.5 text-sm text-white"
                  >
                    <option value="">
                      {modeHint ? `Auto-impute (${modeHint})` : "Auto-impute"}
                    </option>
                    {values.map((v) => (
                      <option key={v} value={v}>
                        {v}
                      </option>
                    ))}
                  </select>
                </label>
              );
            })}
          </div>

          {error && (
            <div className="mt-4 rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-200">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-500 to-purple-600 px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-blue-600/25 transition hover:from-blue-400 hover:to-purple-500 disabled:opacity-60"
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Calculator className="h-4 w-4" />
            )}
            {submitting ? "Running DecisionTreeRegressor..." : "Predict & Save to My History"}
          </button>
        </form>

        <div className="space-y-6 lg:col-span-5">
          <div className="glass-card rounded-2xl p-6">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-blue-300">
                  Predicted Taxi Price
                </p>
                <div className="tabular-nums mt-2 bg-gradient-to-r from-blue-300 via-sky-200 to-purple-300 bg-clip-text text-5xl font-extrabold text-transparent">
                  {result ? formatCurrency(result.predicted_price) : "—"}
                </div>
              </div>
              <Sparkles className="h-6 w-6 text-purple-400" />
            </div>

            {result ? (
              <>
                <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                  Saved privately to your Supabase account
                </div>

                {result.imputed_fields.length > 0 && (
                  <div className="mt-3 rounded-xl border border-blue-400/25 bg-blue-500/10 px-3 py-2 text-xs text-blue-200">
                    Auto-imputed via fitted mean/mode:{" "}
                    <strong>{result.imputed_fields.join(", ")}</strong>
                  </div>
                )}

                {bd && (
                  <div className="mt-5 border-t border-white/10 pt-4">
                    <div className="mb-2 flex justify-between text-xs text-slate-400">
                      <span>Base Fare</span>
                      <span className="tabular-nums font-semibold text-white">
                        {formatCurrency(bd.base_fare)}
                      </span>
                    </div>
                    <div className="mb-2 flex justify-between text-xs text-slate-400">
                      <span>Distance Cost</span>
                      <span className="tabular-nums font-semibold text-white">
                        {formatCurrency(bd.distance_cost)}
                      </span>
                    </div>
                    <div className="mb-3 flex justify-between text-xs text-slate-400">
                      <span>Duration Cost</span>
                      <span className="tabular-nums font-semibold text-white">
                        {formatCurrency(bd.duration_cost)}
                      </span>
                    </div>

                    <div className="flex h-2.5 overflow-hidden rounded-full bg-white/10">
                      <div
                        className="bg-emerald-400"
                        style={{ width: `${(bd.base_fare / totalParts) * 100}%` }}
                      />
                      <div
                        className="bg-blue-500"
                        style={{ width: `${(bd.distance_cost / totalParts) * 100}%` }}
                      />
                      <div
                        className="bg-purple-500"
                        style={{ width: `${(bd.duration_cost / totalParts) * 100}%` }}
                      />
                    </div>

                    <div className="mt-3 flex flex-wrap justify-between gap-2 text-xs text-slate-400">
                      <span>
                        Formula:{" "}
                        <strong className="tabular-nums text-white">
                          {formatCurrency(bd.formula_estimate)}
                        </strong>
                      </span>
                      <span>
                        Model delta:{" "}
                        <strong className="tabular-nums text-white">
                          {formatSignedCurrency(bd.difference_from_model)}
                        </strong>
                      </span>
                    </div>
                  </div>
                )}
              </>
            ) : (
              <p className="mt-4 text-sm text-slate-400">
                Submit trip parameters on the left to compute a real fare estimate using your trained{" "}
                <strong className="text-slate-200">DecisionTreeRegressor</strong>.
              </p>
            )}
          </div>

          {modelInfo && (
            <div className="glass-card rounded-2xl p-6">
              <h2 className="text-sm font-bold text-white">Model Feature Importances</h2>
              <p className="mt-0.5 text-xs text-slate-400">
                Read directly from <code className="text-slate-300">model.pkl</code>
              </p>
              <div className="mt-4 space-y-2.5">
                {modelInfo.feature_importances.slice(0, 5).map((item) => (
                  <div key={item.feature} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="truncate text-slate-300">{item.feature}</span>
                      <span className="tabular-nums font-semibold text-white">
                        {(item.importance * 100).toFixed(1)}%
                      </span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-blue-500 to-purple-500"
                        style={{ width: `${Math.max(2, item.importance * 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
