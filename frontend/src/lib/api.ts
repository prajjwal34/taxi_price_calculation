import type {
  AnalyticsResponse,
  HealthResponse,
  ModelInfo,
  PredictionInput,
  PredictionRecord,
  UserProfile,
} from "../types";

export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(path, {
    ...options,
    headers,
    credentials: "include",
  });

  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    if (data && typeof data === "object" && "detail" in data) {
      const detail = (data as { detail: unknown }).detail;
      if (typeof detail === "string") {
        message = detail;
      } else if (Array.isArray(detail)) {
        message = detail
          .map((d: { loc?: string[]; msg?: string }) =>
            d.loc ? `${d.loc[d.loc.length - 1]}: ${d.msg}` : d.msg
          )
          .join("; ");
      }
    }
    throw new ApiError(res.status, message);
  }

  return data as T;
}

export const api = {
  health: () => request<HealthResponse>("/api/health"),
  modelInfo: () => request<ModelInfo>("/api/model-info"),

  register: (payload: { email: string; password: string; display_name?: string }) =>
    request<{
      user: UserProfile;
      requires_email_confirmation: boolean;
      message: string;
    }>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  login: (payload: { email: string; password: string }) =>
    request<{ user: UserProfile; message: string }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  logout: () =>
    request<{ message: string }>("/api/auth/logout", {
      method: "POST",
    }),

  me: () => request<{ user: UserProfile }>("/api/auth/me"),

  updateProfile: (display_name: string) =>
    request<{ user: UserProfile }>("/api/auth/me", {
      method: "PATCH",
      body: JSON.stringify({ display_name }),
    }),

  predict: (payload: PredictionInput) =>
    request<PredictionRecord>("/api/predict", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  history: (limit = 100, offset = 0) =>
    request<{ items: PredictionRecord[]; count: number }>(
      `/api/history?limit=${limit}&offset=${offset}`
    ),

  historyItem: (id: string) =>
    request<PredictionRecord>(`/api/history/${encodeURIComponent(id)}`),

  deleteHistoryItem: (id: string) =>
    request<{ deleted: boolean; id: string }>(
      `/api/history/${encodeURIComponent(id)}`,
      { method: "DELETE" }
    ),

  analytics: () => request<AnalyticsResponse>("/api/analytics"),
};

export function formatCurrency(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return value < 0 ? `-$${Math.abs(value).toFixed(2)}` : `$${value.toFixed(2)}`;
}

export function formatSignedCurrency(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  if (value > 0) return `+$${value.toFixed(2)}`;
  if (value < 0) return `-$${Math.abs(value).toFixed(2)}`;
  return "$0.00";
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
