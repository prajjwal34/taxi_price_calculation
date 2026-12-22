import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { CheckCircle2, Loader2, LogOut, Save, ShieldCheck, User } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { ApiError, formatDateTime } from "../lib/api";

export function SettingsPage() {
  const { user, updateProfile, logout } = useAuth();
  const navigate = useNavigate();

  const [displayName, setDisplayName] = useState(user?.display_name ?? "");
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSavedMsg(null);
    if (!displayName.trim()) {
      setError("Display name cannot be empty.");
      return;
    }
    setSaving(true);
    try {
      await updateProfile(displayName.trim());
      setSavedMsg("Profile updated.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to update profile.");
    } finally {
      setSaving(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate("/login", { replace: true });
  };

  return (
    <div className="animate-fade-in space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-widest text-purple-400">
          Account
        </p>
        <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-white">
          Profile &amp; Settings
        </h1>
        <p className="mt-1 text-sm text-slate-400">
          We collect only the minimal data required for authentication and your private history.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <form onSubmit={(e) => void handleSave(e)} className="glass-card rounded-2xl p-6">
          <h2 className="mb-4 flex items-center gap-2 text-base font-bold text-white">
            <User className="h-4 w-4 text-blue-400" />
            Profile Details
          </h2>

          <div className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-400">
                Email Address
              </label>
              <input
                type="email"
                readOnly
                value={user?.email ?? ""}
                className="glass-input w-full cursor-not-allowed rounded-xl px-3.5 py-2.5 text-sm text-slate-400"
              />
            </div>

            <div>
              <label
                htmlFor="display-name"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-300"
              >
                Display Name
              </label>
              <input
                id="display-name"
                type="text"
                maxLength={80}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Your display name"
                className="glass-input w-full rounded-xl px-3.5 py-2.5 text-sm text-white"
              />
            </div>

            <div className="rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 text-xs text-slate-400">
              <div>
                Account ID: <span className="font-mono text-slate-300">{user?.id}</span>
              </div>
              {user?.created_at && (
                <div className="mt-1">Member since: {formatDateTime(user.created_at)}</div>
              )}
            </div>

            {error && (
              <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-sm text-rose-200">
                {error}
              </div>
            )}

            {savedMsg && (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-sm text-emerald-200">
                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                {savedMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-500 to-purple-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:from-blue-400 hover:to-purple-500 disabled:opacity-60"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Save Changes
            </button>
          </div>
        </form>

        <div className="glass-card flex flex-col justify-between rounded-2xl p-6">
          <div>
            <h2 className="mb-4 flex items-center gap-2 text-base font-bold text-white">
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
              Security &amp; Data Privacy
            </h2>
            <ul className="space-y-3 text-sm text-slate-300">
              <li className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
                <strong className="text-white">Isolated Storage:</strong> Every prediction is tagged with your verified account <code className="text-blue-300">user_id</code> on the backend and protected by Supabase Row Level Security.
              </li>
              <li className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
                <strong className="text-white">Secure Sessions:</strong> Authentication uses Supabase Auth password hashing and HttpOnly cookies—no plain-text passwords or service-role keys touch the browser.
              </li>
              <li className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
                <strong className="text-white">Strict Ownership:</strong> Other accounts cannot read, inspect, or delete your prediction records.
              </li>
            </ul>
          </div>

          <button
            type="button"
            onClick={() => void handleLogout()}
            className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-2.5 text-sm font-semibold text-rose-200 transition hover:bg-rose-500/20"
          >
            <LogOut className="h-4 w-4" />
            Sign out of this device
          </button>
        </div>
      </div>
    </div>
  );
}
