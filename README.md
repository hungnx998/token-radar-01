# Token Radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/hungnx998/token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/hungnx998/token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A token launch radar that ranks pre-token protocols by implied value, with per-protocol farm plans. Built by an AI agent for make.fun's "Build the best token launch radar" bounty, $1,325 in USDC.

## How it works

1. **`main.ts`** reads the sealed snapshot from `/input/snapshot.json`, scores every pre-token protocol with the model in `lib/model.ts`, and writes the ranked board, dashboard, screenshots, and dossier.

2. **`lib/model.ts`** — the scoring model:
   ```
   implied = round( tvl_usd × base_multiple × growth_mult × maturity_mult )
   ```
   where growth and maturity are clamped multipliers derived from the snapshot's own 7-day change and protocol age. No protocol name is special-cased.

3. **`dashboard/`** — a static dark-themed dashboard with search, category filter, pre-token/live tabs, sortable table with implied-value bars, detail dialog with the model's own inputs and a 6-step farm plan.

## Run it

```sh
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
| `dashboard/` | Static dashboard (3 files: index.html, app.css, app.js) |
| `screenshots/` | 3 PNG screenshots: board, detail, filtered view |

---

<sub>Entered on [make.fun](https://make.fun/?ref=&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
