-- Attenzex: sell timetable scans in packs (5 scans for Rs 19) instead of Premium by the semester.
-- Safe to run again. Run before deploying the functions.
--
-- Balance = scans added (scan_credits) - scans used (ai_usage rows of kind 'parse').

-- 1. Scans added: one row per pack, coupon or conversion. `reference` stops the same payment or
--    coupon from being credited twice.
create table if not exists public.scan_credits (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  scans integer not null check (scans > 0),
  reference text not null,
  created_at timestamptz not null default now(),
  unique (user_id, reference)
);

-- Only the Edge Functions (service role) write here. The app reads its balance through scans_left().
alter table public.scan_credits enable row level security;
revoke all on public.scan_credits from anon, authenticated;

-- 2. Every attempt is logged too, so photos that find nothing can't be sent to the AI without limit.
alter table public.ai_usage drop constraint if exists ai_usage_kind_check;
alter table public.ai_usage add constraint ai_usage_kind_check
  check (kind in ('parse', 'parse_attempt', 'coupon_check'));

-- 3. The signed-in student's balance. Unfinished scans stop counting after 10 minutes,
--    matching PENDING_TTL_MS in supabase/functions/_shared/usage.ts.
create or replace function public.scans_left()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select greatest(0,
    coalesce((select sum(c.scans) from public.scan_credits c where c.user_id = auth.uid()), 0)
    - (select count(*) from public.ai_usage u
       where u.user_id = auth.uid() and u.kind = 'parse'
         and (u.status = 'ok' or u.created_at >= now() - interval '10 minutes'))
  )::integer;
$$;
revoke all on function public.scans_left() from public, anon;
grant execute on function public.scans_left() to authenticated;

-- 4. Pack price in rupees, editable on the Admin screen. premium_price stays for old installs.
insert into public.app_settings (key, value) values ('scan_pack_price', '19')
on conflict (key) do nothing;

-- 5. Accounts with Premium today get the 15 scans it included. These don't expire.
insert into public.scan_credits (user_id, scans, reference)
select id, 15, 'premium-conversion' from public.profiles
where is_premium and (premium_until is null or premium_until > now())
on conflict (user_id, reference) do nothing;
