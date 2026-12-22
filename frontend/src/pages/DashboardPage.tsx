import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  ArrowRight,
  Calculator,
  Cpu,
  DollarSign,
  History,
  Loader2,
  MapPin,
  ShieldCheck,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { api, formatCurrency, formatDateTime } from "../lib/api";
import type { AnalyticsResponse, ModelInfo, PredictionRecord } from "../types";

export function DashboardPage() {
  const { user } = useAuth();
  const [analytics, setAnalytics] = useState<AnalyticsResponse | null>(null);
  const [recent, setRecent] = useState<PredictionRecord[]>([]);
  const [modelInfo, setModelInfo] = useState<ModelInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const [a, h, m] = await Promise.all([
          api.analytics(),
          api.history(5, 0),
          api.modelInfo().catch(() => null),
        ]);
        if (!active) return;
        setAnalytics(a);
        setRecent(h.items);
        setModelInfo(m);
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Failed to load dashboard.");
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, []);

  const displayName = user?.display_name || user?.email?.split("@")[0] || "there";
  const summary = analytics?.summary;

  return (
    <div className="animate-fade-in space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-blue-400">
            Personal Overview
          </p>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-white">
            Welcome back, {displayName}
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            All fares and analytics below are strictly private to your account.
          </p>
        </div>

        <Link
          to="/predict"
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-500 to-purple-600 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-blue-500/25 transition hover:from-blue-400 hover:to-purple-500"
        >
          <Calculator className="h-4 w-4" />
          New Prediction
        </Link>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          {error}
        </div>
      )}

      {loading ? (
        <div className="glass-card flex items-center gap-3 rounded-2xl p-6 text-sm text-slate-300">
          <Loader2 className="h-5 w-5 animate-spin text-blue-400" />
          Loading your private dashboard...
        </div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="glass-card rounded-2xl p-5">
              <div className="flex items-center justify-between text-slate-400">
                <span className="text-xs font-semibold uppercase tracking-wide">My Predictions</span>
                <Activity className="h-4 w-4 text-blue-400" />
              </div>
              <div className="tabular-nums mt-3 text-3xl font-extrabold text-white">
                {summary?.total_predictions ?? 0}
              </div>
              <p className="mt-1 text-xs text-slate-500">Saved privately under your account</p>
            </div>

            <div className="glass-card rounded-2xl p-5">
              <div className="flex items-center justify-between text-slate-400">
                <span className="text-xs font-semibold uppercase tracking-wide">Average Fare</span>
                <DollarSign className="h-4 w-4 text-purple-400" />
              </div>
              <div className="tabular-nums mt-3 text-3xl font-extrabold text-white">
                {formatCurrency(summary?.average_price)}
              </div>
              <p className="mt-1 text-xs text-slate-500">
                {summary?.total_predictions
                  ? `Range: ${formatCurrency(summary.min_price)} – ${formatCurrency(summary.max_price)}`
                  : "Predict a trip to populate"}
              </p>
            </div>

            <div className="glass-card rounded-2xl p-5">
              <div className="flex items-center justify-between text-slate-400">
                <span className="text-xs font-semibold uppercase tracking-wide">Avg Distance</span>
                <MapPin className="h-4 w-4 text-emerald-400" />
              </div>
              <div className="tabular-nums mt-3 text-3xl font-extrabold text-white">
                {summary?.average_distance_km !== null && summary?.average_distance_km !== undefined
                  ? `${summary.average_distance_km.toFixed(1)} km`
                  : "—"}
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Total logged: {(summary?.total_distance_km ?? 0).toFixed(1)} km
              </p>
            </div>

            <div className="glass-card rounded-2xl p-5">
              <div className="flex items-center justify-between text-slate-400">
                <span className="text-xs font-semibold uppercase tracking-wide">Selected Model</span>
                <Cpu className="h-4 w-4 text-sky-400" />
              </div>
              <div className="mt-3 text-lg font-bold text-white">
                {modelInfo?.model_type || "DecisionTreeRegressor"}
              </div>
              <p className="mt-1 flex items-center gap-1 text-xs text-emerald-300">
                <ShieldCheck className="h-3.5 w-3.5" />
                {modelInfo
                  ? `${modelInfo.feature_count} features · target excluded`
                  : "Artifact loaded via model.pkl"}
              </p>
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-3">
            <div className="glass-card rounded-2xl p-6 lg:col-span-2">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-base font-bold text-white">
                  <History className="h-4 w-4 text-blue-400" />
                  Recent Private Predictions
                </h2>
                <Link
                  to="/history"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-blue-400 hover:text-blue-300"
                >
                  View all <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>

              {recent.length === 0 ? (
                <div className="rounded-xl border border-dashed border-white/15 py-10 text-center">
                  <p className="text-sm text-slate-400">You haven't made any predictions yet.</p>
                  <Link
                    to="/predict"
                    className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-blue-400 hover:text-blue-300"
                  >
                    Estimate your first taxi fare <ArrowRight className="h-4 w-4" />
                  </Link>
                </div>
              ) : (
                <div className="divide-y divide-white/10">
                  {recent.map((item) => (
                    <div
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-3 py-3.5"
                    >
                      <div>
                        <div className="text-sm font-semibold text-white">
                          {item.trip_distance_km.toFixed(1)} km · {item.time_of_day} · {item.day_of_week}
                        </div>
                        <div className="text-xs text-slate-400">
                          {item.traffic_conditions} traffic · {item.weather} · {formatDateTime(item.created_at)}
                        </div>
                      </div>
                      <div className="tabular-nums text-lg font-extrabold text-blue-300">
                        {formatCurrency(item.predicted_price)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="glass-card rounded-2xl p-6">
              <h2 className="text-base font-bold text-white">Verified Model Pipeline</h2>
              <p className="mt-1 text-xs text-slate-400">
                Loaded directly from <code className="text-slate-300">model.pkl</code> without retraining.
              </p>

              {modelInfo ? (
                <>
                  <div className="mt-4 flex flex-wrap gap-2">
                    {Object.entries(modelInfo.model_params).map(([k, v]) => (
                      <span
                        key={k}
                        className="rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-xs text-slate-300"
                      >
                        {k}: <strong className="text-white">{String(v)}</strong>
                      </span>
                    ))}
                  </div>
                  <ol className="mt-4 space-y-2 text-xs text-slate-400">
                    {modelInfo.pipeline_steps.map((step, i) => (
                      <li key={i} className="flex gap-2">
                        <span className="font-bold text-blue-400">{i + 1}.</span>
                        <span>{step}</span>
                      </li>
                    ))}
                  </ol>
                </>
              ) : (
                <p className="mt-4 text-xs text-slate-400">
                  Start the backend with your <code className="text-slate-300">model.pkl</code> to inspect live model details.
                </p>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
