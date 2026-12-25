-- Attenzex: move AI timetable parsing and coupon checks to Edge Functions.
-- Run once in Supabase Dashboard -> SQL Editor (or `supabase db push`). Safe to run again.
--
-- Needs: public.is_admin() returning boolean for the signed-in user (used by the Admin screen).

-- 0. Stop early with a clear message if is_admin() is missing, before changing anything.
do $$
begin
  if to_regprocedure('public.is_admin()') is null then
    raise exception 'public.is_admin() not found. Create it first; the coupons lockdown below depends on it.';
  end if;
end $$;

-- 1. Premium end date (same as MUST-DO-FIXES.md section 6; does nothing if already run).
alter table public.profiles add column if not exists premium_until timestamptz;
update public.profiles
  set premium_until = coalesce(updated_at, now()) + interval '6 months'
  where is_premium and premium_until is null;

-- 2. Usage log behind the per-user limits.
--    parse:        a timetable scan. 'pending' while running; deleted if the scan fails or finds nothing.
--    coupon_check: a coupon preview. Every check counts.
create table if not exists public.ai_usage (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('parse', 'coupon_check')),
  status text not null default 'pending' check (status in ('pending', 'ok')),
  created_at timestamptz not null default now()
);
create index if not exists ai_usage_user_kind_time on public.ai_usage (user_id, kind, created_at desc);

-- Only the Edge Functions (service role) touch this table. RLS on with no policies = no client access.
alter table public.ai_usage enable row level security;
revoke all on public.ai_usage from anon, authenticated;

-- 3. Coupons: admins only. Students now check codes through the check-coupon function,
--    so they no longer need to read this table (which let anyone list every code).
alter table public.coupons enable row level security;

do $$
declare p record;
begin
  for p in select policyname from pg_policies where schemaname = 'public' and tablename = 'coupons' loop
    execute format('drop policy %I on public.coupons', p.policyname);
  end loop;
end $$;

create policy "admins manage coupons" on public.coupons
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

revoke all on public.coupons from anon;
