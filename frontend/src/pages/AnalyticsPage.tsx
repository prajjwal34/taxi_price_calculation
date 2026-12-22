import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { BarChart3, Loader2 } from "lucide-react";
import { api, ApiError, formatCurrency } from "../lib/api";
import type { AnalyticsResponse } from "../types";

export function AnalyticsPage() {
  const [data, setData] = useState<AnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const res = await api.analytics();
        if (active) setData(res);
      } catch (err) {
        if (active) {
          setError(err instanceof ApiError ? err.message : "Failed to load analytics.");
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return (
      <div className="glass-card flex items-center gap-3 rounded-2xl p-6 text-sm text-slate-300">
        <Loader2 className="h-5 w-5 animate-spin text-blue-400" />
        Computing analytics from your private predictions...
      </div>
    );
  }

  const trendData = (data?.recent_trend ?? []).map((pt, idx) => ({
    name: `#${idx + 1}`,
    predicted: pt.predicted_price,
    formula: pt.formula_estimate,
  }));

  const hasPredictions = (data?.summary.total_predictions ?? 0) > 0;

  return (
    <div className="animate-fade-in space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-widest text-blue-400">
          Real Account Insights
        </p>
        <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-white">Analytics</h1>
        <p className="mt-1 text-sm text-slate-400">
          Aggregated exclusively from your saved predictions and real <code className="text-slate-300">model.pkl</code> feature importances.
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          {error}
        </div>
      )}

      {!hasPredictions ? (
        <div className="glass-card flex flex-col items-center rounded-2xl px-6 py-14 text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-purple-500/15 text-purple-300">
            <BarChart3 className="h-6 w-6" />
          </div>
          <h2 className="text-base font-bold text-white">No personal prediction data yet</h2>
          <p className="mt-1 max-w-md text-sm text-slate-400">
            Charts appear once you save predictions—no fabricated or global sample metrics are displayed.
          </p>
          <Link
            to="/predict"
            className="mt-5 rounded-xl bg-gradient-to-r from-blue-500 to-purple-600 px-5 py-2.5 text-sm font-semibold text-white"
          >
            Make Your First Prediction
          </Link>
        </div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              ["Total Trips", String(data!.summary.total_predictions)],
              ["Average Fare", formatCurrency(data!.summary.average_price)],
              ["Highest Fare", formatCurrency(data!.summary.max_price)],
              [
                "Avg Duration",
                data!.summary.average_duration_minutes !== null
                  ? `${data!.summary.average_duration_minutes.toFixed(1)} min`
                  : "—",
              ],
            ].map(([label, value]) => (
              <div key={label} className="glass-card rounded-2xl p-5">
                <div className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                  {label}
                </div>
                <div className="tabular-nums mt-2 text-2xl font-extrabold text-white">{value}</div>
              </div>
            ))}
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <div className="glass-card rounded-2xl p-6">
              <h2 className="mb-4 text-sm font-bold text-white">
                Recent Fare Trend (Predicted vs. Formula)
              </h2>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={trendData}>
                    <CartesianGrid stroke="rgba(148,163,184,0.12)" strokeDasharray="3 3" />
                    <XAxis dataKey="name" stroke="#94a3b8" fontSize={12} />
                    <YAxis stroke="#94a3b8" fontSize={12} tickFormatter={(v) => `$${v}`} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#0a1020",
                        border: "1px solid rgba(148,163,184,0.2)",
                        borderRadius: "12px",
                        color: "#f1f5f9",
                      }}
                    />
                    <Line
                      type="monotone"
                      dataKey="predicted"
                      name="DecisionTree Prediction"
                      stroke="#3b82f6"
                      strokeWidth={2.5}
                      dot={{ r: 3 }}
                    />
                    <Line
                      type="monotone"
                      dataKey="formula"
                      name="Metered Formula"
                      stroke="#a855f7"
                      strokeWidth={2}
                      strokeDasharray="4 4"
                      dot={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="glass-card rounded-2xl p-6">
              <h2 className="mb-4 text-sm font-bold text-white">Average Fare by Traffic</h2>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data!.by_traffic}>
                    <CartesianGrid stroke="rgba(148,163,184,0.12)" strokeDasharray="3 3" />
                    <XAxis dataKey="label" stroke="#94a3b8" fontSize={12} />
                    <YAxis stroke="#94a3b8" fontSize={12} tickFormatter={(v) => `$${v}`} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#0a1020",
                        border: "1px solid rgba(148,163,184,0.2)",
                        borderRadius: "12px",
                        color: "#f1f5f9",
                      }}
                    />
                    <Bar
                      dataKey="average_price"
                      name="Average Fare ($)"
                      fill="#3b82f6"
                      radius={[8, 8, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="glass-card rounded-2xl p-6">
              <h2 className="mb-4 text-sm font-bold text-white">Average Fare by Time of Day</h2>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data!.by_time_of_day}>
                    <CartesianGrid stroke="rgba(148,163,184,0.12)" strokeDasharray="3 3" />
                    <XAxis dataKey="label" stroke="#94a3b8" fontSize={12} />
                    <YAxis stroke="#94a3b8" fontSize={12} tickFormatter={(v) => `$${v}`} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#0a1020",
                        border: "1px solid rgba(148,163,184,0.2)",
                        borderRadius: "12px",
                        color: "#f1f5f9",
                      }}
                    />
                    <Bar
                      dataKey="average_price"
                      name="Average Fare ($)"
                      fill="#a855f7"
                      radius={[8, 8, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="glass-card rounded-2xl p-6">
              <h2 className="mb-4 text-sm font-bold text-white">Average Fare by Weather</h2>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data!.by_weather}>
                    <CartesianGrid stroke="rgba(148,163,184,0.12)" strokeDasharray="3 3" />
                    <XAxis dataKey="label" stroke="#94a3b8" fontSize={12} />
                    <YAxis stroke="#94a3b8" fontSize={12} tickFormatter={(v) => `$${v}`} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#0a1020",
                        border: "1px solid rgba(148,163,184,0.2)",
                        borderRadius: "12px",
                        color: "#f1f5f9",
                      }}
                    />
                    <Bar
                      dataKey="average_price"
                      name="Average Fare ($)"
                      fill="#38bdf8"
                      radius={[8, 8, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </>
      )}

      {(data?.model_feature_importances?.length ?? 0) > 0 && (
        <div className="glass-card rounded-2xl p-6">
          <h2 className="text-sm font-bold text-white">
            DecisionTreeRegressor Feature Importances ({data?.model_type})
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">
            Extracted directly from your saved <code className="text-slate-300">model.pkl</code>.
          </p>
          <div className="mt-4 h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                layout="vertical"
                data={data!.model_feature_importances.slice(0, 8)}
                margin={{ left: 32 }}
              >
                <CartesianGrid stroke="rgba(148,163,184,0.12)" strokeDasharray="3 3" />
                <XAxis
                  type="number"
                  stroke="#94a3b8"
                  fontSize={12}
                  tickFormatter={(v) => `${(Number(v) * 100).toFixed(0)}%`}
                />
                <YAxis type="category" dataKey="feature" stroke="#cbd5e1" fontSize={11} width={150} />
                <Tooltip
                  formatter={(v) => `${(Number(v) * 100).toFixed(2)}%`}
                  contentStyle={{
                    backgroundColor: "#0a1020",
                    border: "1px solid rgba(148,163,184,0.2)",
                    borderRadius: "12px",
                    color: "#f1f5f9",
                  }}
                />
                <Bar dataKey="importance" name="Importance" fill="#6366f1" radius={[0, 8, 8, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </div>
  );
}
