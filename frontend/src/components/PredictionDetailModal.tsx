import { Trash2, X } from "lucide-react";
import { formatCurrency, formatDateTime, formatSignedCurrency } from "../lib/api";
import type { PredictionRecord } from "../types";

interface Props {
  record: PredictionRecord;
  onClose: () => void;
  onDelete: (id: string) => void;
  deleting: boolean;
}

export function PredictionDetailModal({ record, onClose, onDelete, deleting }: Props) {
  const bd = record.fare_breakdown;
  const totalParts = Math.max(bd.base_fare + bd.distance_cost + bd.duration_cost, 0.01);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="glass-card animate-fade-in w-full max-w-xl rounded-2xl p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-blue-300">
              Private Prediction Record
            </p>
            <div className="tabular-nums mt-1 text-4xl font-extrabold text-white">
              {formatCurrency(record.predicted_price)}
            </div>
            <p className="mt-1 text-xs text-slate-400">
              {formatDateTime(record.created_at)} · {record.model_type}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
            aria-label="Close details"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {[
            ["Distance", `${record.trip_distance_km.toFixed(2)} km`],
            ["Duration", `${record.trip_duration_minutes.toFixed(1)} min`],
            ["Passengers", String(record.passenger_count)],
            ["Time of Day", record.time_of_day],
            ["Day of Week", record.day_of_week],
            ["Traffic", record.traffic_conditions],
            ["Weather", record.weather],
            ["Per Km Rate", formatCurrency(record.per_km_rate)],
            ["Per Min Rate", formatCurrency(record.per_minute_rate)],
          ].map(([label, val]) => (
            <div key={label} className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5">
              <div className="text-[11px] font-medium text-slate-400">{label}</div>
              <div className="mt-0.5 text-sm font-semibold text-white">{val}</div>
            </div>
          ))}
        </div>

        {record.imputed_fields.length > 0 && (
          <div className="mt-4 rounded-xl border border-blue-400/25 bg-blue-500/10 px-3.5 py-2.5 text-xs text-blue-200">
            Imputed with fitted training mean/mode:{" "}
            <span className="font-semibold">{record.imputed_fields.join(", ")}</span>
          </div>
        )}

        <div className="mt-5 rounded-xl border border-white/10 bg-white/[0.02] p-4">
          <div className="mb-2 flex items-center justify-between text-xs text-slate-300">
            <span>Metered Breakdown</span>
            <span className="tabular-nums font-semibold">
              Formula: {formatCurrency(bd.formula_estimate)} ({formatSignedCurrency(bd.difference_from_model)} vs model)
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
          <div className="mt-2.5 grid grid-cols-3 gap-2 text-xs text-slate-400">
            <div>
              Base: <span className="tabular-nums font-semibold text-emerald-300">{formatCurrency(bd.base_fare)}</span>
            </div>
            <div>
              Distance: <span className="tabular-nums font-semibold text-blue-300">{formatCurrency(bd.distance_cost)}</span>
            </div>
            <div>
              Duration: <span className="tabular-nums font-semibold text-purple-300">{formatCurrency(bd.duration_cost)}</span>
            </div>
          </div>
        </div>

        <div className="mt-6 flex items-center justify-between gap-3">
          <span className="truncate text-[11px] text-slate-500">ID: {record.id}</span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-white/10 px-4 py-2 text-sm font-medium text-slate-300 hover:bg-white/5"
            >
              Close
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={() => onDelete(record.id)}
              className="inline-flex items-center gap-2 rounded-xl border border-rose-500/35 bg-rose-500/15 px-4 py-2 text-sm font-semibold text-rose-200 transition hover:bg-rose-500/25 disabled:opacity-60"
            >
              <Trash2 className="h-4 w-4" />
              {deleting ? "Deleting..." : "Delete"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
