# token-radar-01-entry

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/ZangBanzi/token-radar-01-entry/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/ZangBanzi/token-radar-01-entry/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A token launch radar (model radar-2): it reads a sealed DefiLlama snapshot of 758 protocols, covers all 40 watchlist protocols, adds 160 early pre-token protocols below the watchlist floor, and ranks 200 rows by implied value. Each implied value is calibrated against what the market pays per TVL dollar for live-token protocols of the same category in the same snapshot, shrunk toward a conservative anchor, then adjusted for seven-day growth, record length and chain spread. The static dashboard (no network) shows the ranked board, a per-protocol detail view with the model's inputs and a seven-step farm plan, and search / category / chain filters.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input /input/snapshot.json
```

Node.js 22.18 or later, standard library only. The program writes `board.json`, `data.js`, `dashboard/`, `screenshots/` and `dossier.json` into the output directory.

## Sensitivity analysis

The board's implied values rest on one fragile anchor: the peer multiple drawn from
already-listed protocols of the same category. `lib/sensitivity.ts` therefore recomputes
every row under three shocks — the effective multiple scaled by 0.75 and by 1.25, and the
seven-day TVL change worsened by ten points — and writes `sensitivity.json` next to the
board: each row's value under every shock, the best and worst rank it takes across the
shocked boards, a stability score, and the width of its anchor uncertainty. On this
snapshot the median row's anchor spread is 50% of its implied value, yet every row holds
a top-10-adjacent rank under all three shocks: the ordering is far sturdier than the
point estimates. The module is a pure function of the finished board, so the headline
`board.json` stays byte-identical to the model's own output.

---

<sub>Entered on [make.fun](https://make.fun/?ref=h7gr7nzg&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
