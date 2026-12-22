import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Calculator, Eye, History, Loader2, ShieldCheck, Trash2 } from "lucide-react";
import { PredictionDetailModal } from "../components/PredictionDetailModal";
import { api, ApiError, formatCurrency, formatDateTime } from "../lib/api";
import type { PredictionRecord } from "../types";

export function HistoryPage() {
  const [items, setItems] = useState<PredictionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<PredictionRecord | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadHistory = useCallback(async () => {
    setError(null);
    setLoading(true);
    try {
      const res = await api.history(200, 0);
      setItems(res.items);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load prediction history.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const handleOpenDetail = async (id: string) => {
    setDetailLoading(true);
    setError(null);
    try {
      // Fetches individual prediction via GET /api/history/{prediction_id} (strictly user-scoped)
      const record = await api.historyItem(id);
      setSelected(record);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to load prediction details.");
    } finally {
      setDetailLoading(false);
    }
  };

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    setError(null);
    try {
      await api.deleteHistoryItem(id);
      setItems((prev) => prev.filter((item) => item.id !== id));
      if (selected?.id === id) setSelected(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to delete record.");
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="animate-fade-in space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-blue-400">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            Private to Your Account
          </div>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-white">
            My Private History
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Only predictions owned by your authenticated account appear here.
          </p>
        </div>

        <Link
          to="/predict"
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-500 to-purple-600 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-blue-500/25 hover:from-blue-400 hover:to-purple-500"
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

      <div className="glass-card overflow-hidden rounded-2xl">
        {loading ? (
          <div className="flex items-center gap-3 p-8 text-sm text-slate-300">
            <Loader2 className="h-5 w-5 animate-spin text-blue-400" />
            Loading your private history...
          </div>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-500/10 text-blue-400">
              <History className="h-6 w-6" />
            </div>
            <h2 className="text-base font-bold text-white">No saved predictions yet</h2>
            <p className="mt-1 max-w-sm text-sm text-slate-400">
              Run a taxi fare prediction to see it logged securely in your private history.
            </p>
            <Link
              to="/predict"
              className="mt-5 rounded-xl bg-gradient-to-r from-blue-500 to-purple-600 px-5 py-2.5 text-sm font-semibold text-white"
            >
              Predict a Taxi Fare
            </Link>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-white/10 bg-white/[0.02] text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-4 py-3.5">Date &amp; Time</th>
                  <th className="px-4 py-3.5">Distance</th>
                  <th className="px-4 py-3.5">Time of Day</th>
                  <th className="px-4 py-3.5">Day</th>
                  <th className="px-4 py-3.5">Passengers</th>
                  <th className="px-4 py-3.5">Traffic</th>
                  <th className="px-4 py-3.5">Weather</th>
                  <th className="px-4 py-3.5 text-right">Predicted Price</th>
                  <th className="px-4 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {items.map((row) => (
                  <tr key={row.id} className="transition hover:bg-blue-500/[0.05]">
                    <td className="whitespace-nowrap px-4 py-3.5 text-slate-300">
                      {formatDateTime(row.created_at)}
                    </td>
                    <td className="tabular-nums whitespace-nowrap px-4 py-3.5 text-white">
                      {row.trip_distance_km.toFixed(1)} km
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-slate-300">
                      {row.time_of_day}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-slate-300">
                      {row.day_of_week}
                    </td>
                    <td className="tabular-nums whitespace-nowrap px-4 py-3.5 text-slate-300">
                      {row.passenger_count}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5">
                      <span
                        className={[
                          "inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold",
                          row.traffic_conditions === "High"
                            ? "bg-rose-500/15 text-rose-300"
                            : row.traffic_conditions === "Medium"
                              ? "bg-amber-500/15 text-amber-300"
                              : "bg-emerald-500/15 text-emerald-300",
                        ].join(" ")}
                      >
                        {row.traffic_conditions}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-slate-300">
                      {row.weather}
                    </td>
                    <td className="tabular-nums whitespace-nowrap px-4 py-3.5 text-right font-extrabold text-blue-300">
                      {formatCurrency(row.predicted_price)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={detailLoading}
                          onClick={() => void handleOpenDetail(row.id)}
                          className="rounded-lg border border-white/10 p-1.5 text-slate-300 transition hover:border-blue-400/40 hover:bg-blue-500/15 hover:text-blue-200"
                          title="View details"
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          disabled={deletingId === row.id}
                          onClick={() => void handleDelete(row.id)}
                          className="rounded-lg border border-white/10 p-1.5 text-slate-300 transition hover:border-rose-400/40 hover:bg-rose-500/15 hover:text-rose-200 disabled:opacity-50"
                          title="Delete prediction"
                        >
                          {deletingId === row.id ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Trash2 className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {selected && (
        <PredictionDetailModal
          record={selected}
          deleting={deletingId === selected.id}
          onClose={() => setSelected(null)}
          onDelete={(id) => void handleDelete(id)}
        />
      )}
    </div>
  );
}
