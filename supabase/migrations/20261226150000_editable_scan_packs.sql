-- Attenzex: scan packs are rows an admin can add, edit and delete from the Admin screen.
-- Safe to run again. Run before deploying the functions.
create table if not exists public.scan_packs (
  id bigint generated always as identity primary key,
  scans integer not null check (scans between 1 and 1000),
  price_inr numeric(8, 2) not null check (price_inr between 1 and 10000), -- Razorpay's minimum is Rs 1
  created_at timestamptz not null default now()
);

alter table public.scan_packs enable row level security;
revoke all on public.scan_packs from anon, authenticated;
grant select, insert, update, delete on public.scan_packs to authenticated;

drop policy if exists "signed-in users see packs" on public.scan_packs;
create policy "signed-in users see packs" on public.scan_packs for select to authenticated using (true);
drop policy if exists "admins manage packs" on public.scan_packs;
create policy "admins manage packs" on public.scan_packs for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Start with the current pack: 5 scans at the price already set. The old setting is then unused.
insert into public.scan_packs (scans, price_inr)
select 5, coalesce((select value::numeric from public.app_settings where key = 'scan_pack_price'), 19)
where not exists (select 1 from public.scan_packs);
delete from public.app_settings where key = 'scan_pack_price';
