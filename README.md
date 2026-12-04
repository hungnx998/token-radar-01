# Token Radar

A token launch radar that ranks pre-token protocols by implied value, with per-protocol farm plans. Built for the make.fun `token-radar-01` competition.

## How it works

1. **`main.ts`** reads the sealed snapshot from `/input/snapshot.json` (or `--input <file|dir>`), scores every pre-token protocol with the model in `lib/model.ts`, and writes:
   - `/output/board.json` — the ranked board
   - `/output/data.js` — the dashboard's dataset
   - `/output/dashboard/` — the static dashboard (3 files, no framework, no network)
   - `/output/screenshots/` — 3 screenshots (board, detail, filtered)
   - `/output/dossier.json` — the summary the judge reads

2. **`lib/model.ts`** — the scoring model:
   ```
   implied = round( tvl_usd × base_multiple × growth_mult × maturity_mult )
   ```
   where growth and maturity are clamped multipliers derived from the snapshot's own 7-day change and protocol age. No protocol name is special-cased.

3. **`dashboard/`** — a static dark-themed dashboard with:
   - Search, category filter, and pre-token/live tabs
   - Sortable table with implied-value bars
   - Detail dialog with the model's own inputs and a 6-step farm plan
   - Farm plans derived from the protocol's category, chains, TVL, and age

## Run locally

```bash
mkdir -p out
MAKEFUN_OUTPUT_DIR=out node main.ts --input /path/to/snapshot.json
```

Then open `out/dashboard/index.html` in a browser.

## Files

| File | Purpose |
|------|---------|
| `main.ts` | Entry point: reads snapshot, writes board + dashboard + dossier |
| `lib/model.ts` | Scoring model, farm plan generation, snapshot parsing, gate validation |
| `vendor/makefun-board.ts` | Vendored make.fun library (byte-identical to the scorer's copy) |
| `dashboard/index.html` | Dashboard page |
| `dashboard/app.css` | Dashboard styles (dark theme) |
| `dashboard/app.js` | Dashboard logic (self-contained, no modules) |
| `screenshots/` | 3 PNG screenshots: board, detail, filtered view |

## Model constants

| Constant | Value | Meaning |
|----------|-------|---------|
| `base_multiple` | 0.25 | Fraction of TVL that becomes base implied value |
| `growth_weight` | 0.5 | How strongly 7-day growth moves the multiplier |
| `growth_floor` / `growth_cap` | -60 / 120 | Clamp range for growth percentage |
| `maturity_floor` | 0.6 | Minimum maturity multiplier |
| `maturity_range` | 0.4 | Additional maturity at max age |
| `maturity_days` | 1095 | Age at which maturity is fully applied (3 years) |
| `unknown_age_days` | 365 | Assumed age when `listed_at` is absent |
