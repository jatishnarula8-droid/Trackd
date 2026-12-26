# Attenzex: Must-Do Fixes

Nov 24, 2026

These fixes need you, because they happen in the Supabase dashboard, Google Cloud or the deploy pipeline, not in app code. Do the Priority 1 items before the next release.

The code audit already fixed 15 bugs in the working tree (not yet committed). They include an Import screen crash, attendance counters that could freeze the app, a payment replay hole and "Wipe" not clearing cloud data. Some of those fixes only take effect once you finish the steps below.

## 1. Deploy the updated payment functions (Priority 1)

Until you deploy, free (100%) coupons fail in the updated app and the old payment holes stay open on the server.

What changed in `supabase/functions/`:

- **verify-payment** refuses to run without the Razorpay secret. Before, an empty secret made signatures forgeable.
- **verify-payment** checks the order belongs to the signed-in user, so one payment can't unlock other accounts.
- **create-order** requires login, enforces one use of each coupon per account, and unlocks 100% coupons on the server.

- **Both** now give Premium an end date: one semester (5 months) from the payment or coupon. They need the `premium_until` column from section 6 first.

Steps:

1. Run the SQL in section 6.
2. Confirm `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` are set: `supabase secrets list`. Both functions now need both.
3. Deploy: `supabase functions deploy create-order verify-payment` (both import `supabase/functions/_shared/premium.ts`; the CLI bundles it).
4. Test on a preview build: one paid upgrade, one 100% coupon, and the same coupon again (it should be rejected). Check Profile shows "Active until" a date 5 months out.

Note: payments started before the deploy won't verify, because their orders have no user ID attached.

## 2. Rotate the leaked Google API key (Priority 1)

A Google API key starting `AIzaSyDnip…` was hard-coded as a fallback in `src/screens/ImportScreen.tsx`. I removed it from the code, but it is still in git history, and the repo's remote is on GitHub. Treat it as public.

1. In Google Cloud Console → APIs & Services → Credentials, delete or regenerate that key.
2. If the key is still needed, put the new one in your EAS environment only, never in source.
3. Optional: scrub it from history with `git filter-repo`. Rotating alone is enough to make the old key useless.

## 3. Lock down Supabase row-level security (Priority 1)

The biggest open risk: the old app code only worked if any signed-in user could set their own `is_premium`, so premium can likely be had for free. The repo has no migrations, so check each table in Dashboard → Authentication → Policies.

| Table | Likely exposure today | Target rule |
| --- | --- | --- |
| `profiles` | Users can update `is_premium` / `premium_status` / `premium_until` on their own row | Users read and update their own row, but only `name`, `branch`, `section`, `updated_at` |
| `coupons` | Any user can list every coupon code | No access for regular users; admins only (needs an app change first, see below) |
| `app_settings` | Writes may be open; only a hidden Admin button guards them | Everyone reads; only admins write |
| `user_coupons` | Unknown | Users read their own rows; only the server inserts |
| `subjects`, `attendance_records` | Unknown | Every operation limited to `user_id = auth.uid()` |

Starting SQL for `profiles` (run in the SQL editor; adapt to your existing policies):

```sql
revoke update on public.profiles from authenticated;
grant update (name, branch, section, updated_at) on public.profiles to authenticated;
```

Admin-only writes, e.g. for `app_settings` (repeat for `coupons`):

```sql
create policy "admins write settings" on public.app_settings
  for all to authenticated
  using ((auth.jwt() ->> 'email') in ('<admin email 1>', '<admin email 2>'))
  with check ((auth.jwt() ->> 'email') in ('<admin email 1>', '<admin email 2>'));
```

Blocker for `coupons`: the Premium screen still reads the `coupons` table directly to preview a discount. Closing read access breaks that until the check moves to the server, which is listed under Parked for later.

The payment functions use the service role key, so they keep working under these rules.

## 4. Move timetable reading and coupon checks to the server (Priority 1)

**Done in code (Dec 25):** the app no longer holds the Gemini or Groq keys. Two new Edge Functions do the work:

- **parse-timetable** checks the session, checks Premium and `premium_until` on the server, accepts only JPG/PNG/WebP/HEIC/PDF up to 5 MB, and limits each student to **3 scans a day and 15 per Premium semester**. Scans that fail or find no classes don't count. It calls Gemini, falling back to Groq on quota or permission errors, as before.
- **check-coupon** previews a coupon for the signed-in user, limited to **10 checks an hour**, so students no longer read the `coupons` table.

The limits live in the new `ai_usage` table. Tests: `npx deno test supabase/functions/tests/` (20 passing).

### Deploy, in this order

1. **Rotate the keys first.** All of these were exposed:
   - the Gemini and Groq keys: built into every app made with the old `eas.json`
   - Google key `AIzaSyC-a5…`: committed in `debug.ps1`, `debug2.ps1` and `debug3.ps1`, which are on GitHub
2. **Run the migration** in the SQL editor: `supabase/migrations/20261225120000_server_side_parsing.sql`.
   - It needs your `public.is_admin()` function and stops with a clear message if it's missing.
   - It also adds `premium_until` (section 6) and makes `coupons` admin-only.
3. **Store the new keys as function secrets** (from a terminal in the project folder):
   ```
   supabase link --project-ref <your project ref>
   supabase secrets set GEMINI_API_KEY=<new gemini key> GROQ_API_KEY=<new groq key>
   ```
4. **Deploy all four functions** (the payment ones changed too):
   ```
   supabase functions deploy parse-timetable check-coupon create-order verify-payment
   ```
5. **Delete the two AI key lines from `.env.local`.** The app no longer reads them; they only matter as the source for step 3.
6. **Turn on pay-as-you-go** for the Gemini project and set a **budget alert** in Google Cloud. A budget only emails you; the per-student limits are what actually cap spending.
7. **Build a new app** and test: one photo scan, one PDF, a fourth scan in a day (should be refused), a valid and an invalid coupon.

Until the new app build ships, old installs keep calling Gemini directly with the old key, which is one more reason to rotate it.

## 5. Add a period column for attendance (Priority 2)

The redesigned app counts two back-to-back theory periods separately, so each mark records which period it belongs to. Run this once in the SQL editor:

```sql
alter table public.attendance_records add column if not exists slot text;
```

Until you do, the app still works: it saves marks without the column and works out the period from the mark's time of day.

## 6. Add an end date to Premium (Priority 1)

Premium now lasts one semester: 5 months from the day it's bought or redeemed. When it ends, the app goes back to the free version and the Premium screen offers renewal. Run this once in the SQL editor, **before** deploying the functions in section 1:

```sql
alter table public.profiles add column if not exists premium_until timestamptz;

-- Existing Premium users were sold "6 months": give them 6 months from their last profile update.
update public.profiles
  set premium_until = coalesce(updated_at, now()) + interval '6 months'
  where is_premium and premium_until is null;
```

Notes:

- If you'd rather give existing buyers a fixed date (e.g. the end of this semester), change the `update` to `set premium_until = '2027-05-31'`.
- Users must not be able to write `premium_until`. The column grant in section 3 already leaves it out.
- The end date counts from when the Razorpay order was created, so replaying a payment can't extend Premium.
- Paying again while Premium is still on keeps the later of the two end dates; it doesn't add 5 more months. The app only offers payment once Premium has ended, so this shouldn't come up.

## 7. Scan packs replace Premium (live since Dec 26)

- The app sells **5 scans for ₹19**, as often as a student likes. Scans don't expire, and one is used only when classes are found.
- This replaces the limits in section 4 (3 a day, 15 a semester). The only daily limit now is 15 tries per account, to stop unlimited free AI calls.
- Accounts with Premium on Dec 26 (19 of them) got 15 scans each.
- Old installs still sell Premium at `premium_price` and get 15 scans for it. The new app sells the packs listed on the Admin screen, where you add, edit and delete them (`scan_packs` table).
- Migration: `20261226120000_scan_packs.sql` and `20261226150000_editable_scan_packs.sql`. They and all four functions are deployed.

## Checklist

- [ ] Confirm both Razorpay secrets are set in Supabase
- [ ] Deploy `create-order` and `verify-payment`
- [ ] Test a paid upgrade, a 100% coupon, and a reused coupon on a preview build
- [ ] Delete or regenerate the leaked Google API key
- [ ] Restrict `profiles` updates to name, branch, section, updated_at
- [ ] Make `app_settings` and `coupons` admin-write only
- [ ] Confirm `subjects`, `attendance_records`, `user_coupons` are limited to the owner
- [ ] Rotate the Gemini, Groq and `AIzaSyC-a5…` keys
- [x] Run `20261225120000_server_side_parsing.sql`, deploy all four functions (Dec 26). Groq secret still optional
- [x] Scan packs: migration run and all four functions deployed (Dec 26)
- [ ] Build the new app and test buying a pack, a coupon and a scan
- [ ] Gemini on pay-as-you-go with a budget alert
- [ ] Commit the audit fixes in the working tree
- [ ] Add the `slot` column to `attendance_records`
- [ ] Add `premium_until` to `profiles` and backfill existing Premium users (before deploying the functions)

## Parked for later

The UI items below were fixed in the Register redesign (Nov 24). The code follow-ups are still open.

**UI decisions**

- The Settings screen header reads "Old logs" instead of "Settings".
- Placeholder text shows to real users: the name "Wahab Babatunde" when no profile is loaded, and the teacher "Dr. Thorne" on logs with no subject.
- Wording for the new "Cannot reach X% anymore" state, shown when a 100% target becomes impossible.
- Whether "Wipe" should warn that it now also deletes cloud data.

**Code follow-ups**

- ~~Move the coupon preview check to the server~~ Done: `check-coupon` (section 4).
- ~~Run AI timetable parsing through an edge function~~ Done: `parse-timetable` (section 4).
- Offline edits can be lost: each launch replaces local subjects and attendance with the server copy, so changes that never synced disappear.
- The Admin panel is gated only by a client-side email check; real protection comes from section 3.
