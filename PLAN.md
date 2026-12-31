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

### Phase 2: The list ✅
- [x] Add items (autocomplete from items, free text creates an item with a guessed category); list grouped by category in store-walk order
- [x] Tick off / untick / remove / clear ticked; tick-off offers "Log what you paid" (prefilled, saving ticks it off)
- [x] Both phones stay in sync (refresh on open + every 15 s while visible), optimistic updates with rollback
- [x] Each row: best special this week + verdict, else usual price, else last paid
- [x] Rename / recategorize / merge / delete items; rename / merge / delete stores

### Phase 3: Flyers ✅
- [x] Flipp searches per item (not 40 generic categories), stored per flyer week (Thu 6 AM ET) in FlyerWeek / FlyerQuery / FlyerItem
- [x] Fetched automatically (in-app scheduler, every 15 min checks for missing searches), on new items, and by "Refresh"
- [x] Real Burlington formats handled: "12.96/KG", "lb $14.20/kg", "Buy 2 for", "290 g x 10 pack", member prices
- [x] Grocery chains only by default; store picker in Settings; postal code setting
- [x] "Not this item" remembered across weeks by flyer name (with undo); add a size to per-item specials so they compare
- [x] List rows + "Where to buy this week" plan; item page shows every special vs what we paid
- [x] Specials tab: cheaper-than-usual deals on things we buy, one tap to add to the list

### Phase 4: Logging ✅
- [x] Log a price: total + weight, per kg / lb / 100 g / L / 100 mL, each (+ size), multi-buy; regular/sale; date; note
- [x] Live preview in both units + verdict vs usual before saving
- [x] Remembers how the item was last bought; pack sizes per item + store (Costco: just the price next time)
- [x] Edit / delete prices from the item's history

### QA fixes (report 2026-12-22, workspace/qa) ✅
- [x] QA-01 to QA-24, 26 to 30; from QA-25: comma lists, singular/plural, typo clean-up
- [x] Migration `qa_fixes`: adds columns only; never-bought meat/seafood/produce/deli switch to per kg

### Trip costs (approved 2026-12-22) ✅
- [x] Quantities on the list (packages, or a weight for meat suggested from last time)
- [x] Projected total from the cheapest current prices, plus the best single store
- [x] Paid vs projected after a trip (saved when an item is ticked off; `/trips`)
- [x] Migration `quantities_and_trips`: adds columns only

### Read the price from a label photo (Keith, 2026-12-29)
- [x] Camera button on Log a price: Claude reads the label, the form is filled in, saving stays a tap
- [x] Haiku 5.5 first; Sonnet 5.6 re-reads when the label's own numbers disagree; daily cap (TAG_DAILY_LIMIT, 60)
- [ ] ANTHROPIC_API_KEY on the test stack (Hermes), then real label photos from Keith

### Scan meat labels without AI (Keith, 2026-12-31)
- [x] Barcode (exact total + item number) + OCR for the price per kg or the weight; either gives the other; neither: type the weight
- [x] Item number remembered per store (LabelCode): the next scan fills item and store in
- [x] Claude stays an optional fallback (only with ANTHROPIC_API_KEY)
- [ ] More real labels from other stores (No Frills, Fortinos, butcher) to check their barcode layout

### Phase 5: Cutover
- [x] Offline: service worker keeps the list, items and prices readable with no signal
- [x] Backup (JSON) + restore, prices as CSV (both units)
- [x] Settings: comparison window and band, postal code, flyer stores
- [ ] Import rehearsal from a copy of prod data (needs Keith / Hermes: prod data isn't reachable from here)
- [ ] A week of real use on the test site
- [ ] Merge to `main` on Keith's go-ahead; Hermes rebuilds prod (v2 reads v1's prices.db via Settings > Move over from v1; v1 DB kept for rollback)

### Later (v2.1+)
Barcode scan (Chrome on Android has it built in), Thursday push / Hermes digest,
receipt photos, "is this special actually special" from flyer history.
