-- TaxiFare AI — Supabase PostgreSQL Schema & Row Level Security (RLS)
-- Run this script once in your Supabase Dashboard -> SQL Editor.

-- Enable UUID helper if not already available
create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------------
-- 1. Minimal User Profiles (no unnecessary personal data)
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text check (char_length(display_name) <= 80),
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

-- Lock down anonymous access
revoke all on table public.profiles from anon;
grant select, insert, update on table public.profiles to authenticated;

drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own"
  on public.profiles
  for select
  to authenticated
  using (auth.uid() = id);

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own"
  on public.profiles
  for insert
  to authenticated
  with check (auth.uid() = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
  on public.profiles
  for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- Automatically provision a minimal profile row when a user signs up
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''), split_part(new.email, '@', 1))
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- 2. Private Predictions Table (strictly user-isolated)
-- ---------------------------------------------------------------------------
create table if not exists public.predictions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,

  -- Input features used for the prediction (effective values after imputation)
  trip_distance_km double precision not null check (trip_distance_km >= 0 and trip_distance_km <= 500),
  time_of_day text not null,
  day_of_week text not null check (day_of_week in ('Weekday', 'Weekend')),
  passenger_count double precision not null check (passenger_count >= 1 and passenger_count <= 8),
  traffic_conditions text not null,
  weather text not null,
  base_fare double precision not null check (base_fare >= 0 and base_fare <= 100),
  per_km_rate double precision not null check (per_km_rate >= 0 and per_km_rate <= 50),
  per_minute_rate double precision not null check (per_minute_rate >= 0 and per_minute_rate <= 20),
  trip_duration_minutes double precision not null check (trip_duration_minutes >= 0 and trip_duration_minutes <= 600),

  -- Metadata & outputs
  imputed_fields text[] not null default '{}',
  predicted_price double precision not null,
  formula_estimate double precision not null,
  base_cost double precision not null,
  distance_cost double precision not null,
  duration_cost double precision not null,
  model_type text not null,

  created_at timestamptz not null default now()
);

-- Indexes for fast per-user history & analytics queries
create index if not exists idx_predictions_user_created
  on public.predictions (user_id, created_at desc);

alter table public.predictions enable row level security;

-- Lock down anonymous access completely; no shared/global reads allowed
revoke all on table public.predictions from anon;
grant select, insert, delete on table public.predictions to authenticated;

drop policy if exists "predictions_select_own" on public.predictions;
create policy "predictions_select_own"
  on public.predictions
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "predictions_insert_own" on public.predictions;
create policy "predictions_insert_own"
  on public.predictions
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "predictions_delete_own" on public.predictions;
create policy "predictions_delete_own"
  on public.predictions
  for delete
  to authenticated
  using (auth.uid() = user_id);
