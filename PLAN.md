# Grocery Tracker v2 plan

Branch: `v2` (test env https://ss.keithkas.cc builds from it). `main` stays v1 in
production until cutover. Tracking lives here (Linear not connected yet).

## What v2 is

A shared shopping list for the two of us. For every item on it, the app shows
where it's on special this week (Flipp, Burlington area) and whether that
special beats what we actually paid, with every price converted to the same
unit. Logging what we paid (especially Costco, whose regular prices only exist
through logging) matters as much as the flyers.

**Not building:** user accounts/logins, a native app, in-aisle price check,
meal ideas, inflation stats, dashboards for their own sake.

## Decisions

| Topic | Decision |
|---|---|
| Users | None. Two people, one shared household. No "this phone is…" labels. |
| Access | Open for now (no auth). |
| Devices | Android, home-screen web app (PWA). |
| Flyer area | Burlington, postal code L7L 7J5. |
| Away stores | Prices logged elsewhere (e.g. Kitchener) are kept and judged, never used as the baseline or the "where to buy" plan. |
| Baseline | Lowest **regular** price paid at a **local** store in the last 6 months. If none, the lowest in the 6 months before the last purchase, flagged as older. |
| Verdict | Good (≥5% cheaper), ≈ (within ±5%), Skip (≥5% dearer), ? (units can't be compared), New (no baseline). Thresholds are settings. |
| Units | Stored as cents + grams / mL / count. Shown kg first with lb in brackets; household can flip to lb first. Never compare each vs per kg without a pack size. |
| Database | New file `/data/grocery-v2.db` (`V2_DATABASE_URL`). v1's `/data/prices.db` is only read by the importer and stays as the rollback. |
| Schema changes | Committed Prisma migrations, `migrate deploy` on start. No `db push`. |

## Phases

### Phase 1: Foundations ✅
- [x] Fresh Next.js 16 / React 19 / Prisma 6 / Tailwind 4 app; type errors, lint and tests fail the build
- [x] `src/core`: units, prices, dates, verdict, flyer parsing, matching, v1 conversion (92 tests)
- [x] Fixes carried in: per-100 mL flyer prices, per-lb tag beats size in name, multi-buys, local dates (no UTC off-by-one), all pages dynamic (no build-time snapshots)
- [x] v2 schema + first migration
- [x] Import from v1 (Settings): read-only, refuses to overwrite unless "replace"
- [x] App shell + design system (concept v2), bottom nav: List, Specials, Items, Settings
- [x] Items + item page: usual price, paid history in both units, verdict per price, away tag
- [x] Settings: kg/lb first, local/away per store, import
- [x] Home-screen icon + manifest; service worker that clears v1's caches

### Phase 2: The list
- [ ] Add items (autocomplete from products, free text allowed), remove, reorder by category
- [ ] Tick off / untick; tick-off offers "log what we paid" (prefilled)
- [ ] Both phones stay in sync (refresh on open + every ~15 s while visible), optimistic updates
- [ ] Each row: last paid + verdict vs usual (flyers come in phase 3)
- [ ] Create / rename / merge products and stores

### Phase 3: Flyers
- [ ] Weekly Flipp fetch inside the app (Thu 6 AM ET + manual refresh), stored in the DB (FlyerWeek / FlyerItem)
- [ ] Search Flipp per list item and per product, not 40 generic categories; only chosen stores
- [ ] Matching with "wrong product" remembered by flyer name (`flyerKey`), confirmations too
- [ ] List rows: best special in both units + verdict; "Where to buy this week" plan
- [ ] Item page: every current special next to what we paid
- [ ] Specials tab: deals on things we buy that aren't on the list

### Phase 4: Logging
- [ ] Log a price: total + weight, $/lb, $/kg, per 100 g, each (+ pack size), multi-buy, regular/sale, date
- [ ] Pack sizes remembered per product + store (Costco: next time it's just the price)
- [ ] Edit / delete prices; history per item

### Phase 5: Cutover
- [ ] Offline: list and last-known prices readable with no signal
- [ ] Backup / export (CSV + JSON) and restore
- [ ] Settings: thresholds, window, postal code
- [ ] Import rehearsal from a copy of prod data; a week of real use on the test site
- [ ] Merge to `main` on Keith's go-ahead; Hermes rebuilds prod; v1 DB kept for rollback

### Later (v2.1+)
Barcode scan (Chrome on Android has it built in), Thursday push / Hermes digest,
receipt photos, "is this special actually special" from flyer history.
