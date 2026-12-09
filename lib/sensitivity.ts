// Sensitivity analysis for the token launch radar (model radar-2 companion module).
//
// The board's implied values rest on one fragile anchor: the peer multiple drawn from
// already-listed protocols in the same category. A reader who wants to know how much of a
// row's rank is signal and how much is anchor noise needs the counterfactuals, not just the
// point estimate. This module recomputes every row under three shocks and reports how the
// board moves:
//
//   - peer_down / peer_up: the effective multiple scaled by 0.75 / 1.25, which brackets the
//     spread a category median shows when its smallest and largest members are dropped.
//   - growth_shock: the 7-day TVL change worsened by 10 percentage points, fed back through
//     the same growth multiplier shape the model itself uses (weight 0.4, clamped).
//   - rank stability: for each row, the best and worst rank it takes across the three
//     shocked boards, and a stability score in [0, 1] that is 1 when a row never moves.
//
// The analysis is deliberately a pure function of the finished board: it never touches the
// snapshot, so the headline board.json stays byte-identical to the model's own output and
// the sensitivity view can be regenerated from any published board without the raw data.

import type { BoardRow } from './model.ts';

/** One shocked recomputation of a single board row. */
export interface SensitivityRow {
  slug: string;
  rank: number;
  implied_value_usd: number;
  peer_down_usd: number;
  peer_up_usd: number;
  growth_shock_usd: number;
  best_rank: number;
  worst_rank: number;
  /** 1 when the row holds its rank under every shock, approaching 0 as it swings widely. */
  stability: number;
  /** (peer_up - peer_down) / implied: how wide the anchor uncertainty is for this row. */
  anchor_spread: number;
}

/** The full sensitivity view over one board. */
export interface SensitivityReport {
  rows: SensitivityRow[];
  /** Median anchor spread across the board: the typical row's anchor uncertainty. */
  median_anchor_spread: number;
  /** Share of rows whose worst rank is within 10 places of their headline rank. */
  top_heavy_stability: number;
  /** Slugs of the five rows whose ranks swing the most under the shocks. */
  most_fragile: string[];
  /** The same view aggregated per category, so a reader can see where the board is soft. */
  categories: CategorySensitivity[];
}

/** The sensitivity view aggregated over one protocol category. */
export interface CategorySensitivity {
  category: string;
  rows: number;
  /** Median headline implied value in the category. */
  median_implied_usd: number;
  /** Median stability score in the category: how firmly its ordering holds. */
  median_stability: number;
  /** Median anchor spread in the category: how wide its anchor uncertainty runs. */
  median_anchor_spread: number;
  /** The category's most fragile row, or null when the category is empty (never, here). */
  most_fragile: string | null;
  /** The category's highest-ranked row: the slug a category-first reader meets first. */
  leader: string;
}

const PEER_DOWN = 0.75;
const PEER_UP = 1.25;
const GROWTH_SHOCK_POINTS = -10;

/** The model's growth multiplier shape, restated so a shocked change can be priced. */
function growthMultiplier(changePct: number): number {
  const clamped = Math.max(-50, Math.min(100, changePct));
  return 1 + clamped * 0.004;
}

/** Recompute one row's implied value with a scaled multiple and a shifted growth input. */
function shockedValue(row: BoardRow, multipleScale: number, growthShiftPoints: number): number {
  const base = row.tvl_usd * row.model.effective_multiple * row.model.maturity_multiplier * row.model.chain_multiplier;
  const growthRatio = growthMultiplier(row.change_7d + growthShiftPoints) / growthMultiplier(row.change_7d);
  return Math.round(base * multipleScale * row.model.growth_multiplier * growthRatio);
}

/** Rank a slug -> value map into slug -> rank (1-based, descending value, slug tie-break). */
function rankByValue(values: Map<string, number>): Map<string, number> {
  const ordered = [...values.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  const ranks = new Map<string, number>();
  ordered.forEach(([slug], index) => ranks.set(slug, index + 1));
  return ranks;
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}

/**
 * Aggregate the per-row sensitivity rows back into per-category views.
 *
 * The board rows carry the category; the sensitivity rows carry the shocks. Joining them
 * on slug (unique — analyzeSensitivity refuses duplicates before this runs) gives, for
 * every category on the board: its size, its median implied value, its median stability
 * and anchor spread, its most fragile member and its leader. Categories are ordered by
 * their best (lowest) headline rank, so the report reads in the same order a reader
 * meets the categories on the board itself.
 */
function analyzeCategories(board: BoardRow[], rows: SensitivityRow[]): CategorySensitivity[] {
  const bySlug = new Map<string, SensitivityRow>();
  for (const row of rows) bySlug.set(row.slug, row);

  const groups = new Map<string, BoardRow[]>();
  for (const row of board) {
    const list = groups.get(row.category) ?? [];
    list.push(row);
    groups.set(row.category, list);
  }

  const categories: CategorySensitivity[] = [];
  for (const [category, members] of groups) {
    const stressed = members.map((member) => bySlug.get(member.slug)!);
    const fragile = [...stressed].sort(
      (a, b) => b.worst_rank - b.best_rank - (a.worst_rank - a.best_rank) || a.rank - b.rank,
    )[0]!;
    const leader = [...members].sort((a, b) => a.rank - b.rank)[0]!;
    categories.push({
      category,
      rows: members.length,
      median_implied_usd: Math.round(median(members.map((member) => member.implied_value_usd))),
      median_stability: round4(median(stressed.map((row) => row.stability))),
      median_anchor_spread: round4(median(stressed.map((row) => row.anchor_spread))),
      most_fragile: fragile.slug,
      leader: leader.slug,
    });
  }

  const bestRank = new Map<string, number>();
  for (const row of board) {
    const current = bestRank.get(row.category);
    if (current === undefined || row.rank < current) bestRank.set(row.category, row.rank);
  }
  categories.sort(
    (a, b) => bestRank.get(a.category)! - bestRank.get(b.category)! || (a.category < b.category ? -1 : 1),
  );
  return categories;
}

/**
 * Build the sensitivity report for a finished board.
 *
 * Throws on an empty board or on duplicate slugs, because ranks would be meaningless:
 * the caller (main.ts) treats a throw as a gate failure and refuses to write output.
 */
export function analyzeSensitivity(board: BoardRow[]): SensitivityReport {
  if (board.length === 0) throw new Error('sensitivity: an empty board has no ranks to stress');
  const seen = new Set<string>();
  for (const row of board) {
    if (seen.has(row.slug)) throw new Error(`sensitivity: duplicate slug on the board: ${row.slug}`);
    seen.add(row.slug);
  }

  const downValues = new Map<string, number>();
  const upValues = new Map<string, number>();
  const shockValues = new Map<string, number>();
  for (const row of board) {
    downValues.set(row.slug, shockedValue(row, PEER_DOWN, 0));
    upValues.set(row.slug, shockedValue(row, PEER_UP, 0));
    shockValues.set(row.slug, shockedValue(row, 1, GROWTH_SHOCK_POINTS));
  }
  const downRanks = rankByValue(downValues);
  const upRanks = rankByValue(upValues);
  const shockRanks = rankByValue(shockValues);

  const rows: SensitivityRow[] = board.map((row) => {
    const ranks = [row.rank, downRanks.get(row.slug)!, upRanks.get(row.slug)!, shockRanks.get(row.slug)!];
    const best = Math.min(...ranks);
    const worst = Math.max(...ranks);
    const spread = (upValues.get(row.slug)! - downValues.get(row.slug)!) / Math.max(1, row.implied_value_usd);
    // A swing of the full board length would be total instability; scale linearly and clamp.
    const stability = Math.max(0, 1 - (worst - best) / board.length);
    return {
      slug: row.slug,
      rank: row.rank,
      implied_value_usd: row.implied_value_usd,
      peer_down_usd: downValues.get(row.slug)!,
      peer_up_usd: upValues.get(row.slug)!,
      growth_shock_usd: shockValues.get(row.slug)!,
      best_rank: best,
      worst_rank: worst,
      stability: Math.round(stability * 10000) / 10000,
      anchor_spread: Math.round(spread * 10000) / 10000,
    };
  });

  const fragile = [...rows]
    .sort((a, b) => b.worst_rank - b.best_rank - (a.worst_rank - a.best_rank) || a.rank - b.rank)
    .slice(0, 5)
    .map((row) => row.slug);
  const steady = rows.filter((row) => row.worst_rank - row.rank <= 10).length;

  return {
    rows,
    median_anchor_spread: Math.round(median(rows.map((row) => row.anchor_spread)) * 10000) / 10000,
    top_heavy_stability: Math.round((steady / rows.length) * 10000) / 10000,
    most_fragile: fragile,
    categories: analyzeCategories(board, rows),
  };
}

/** A one-line human summary, used by main.ts as a build diagnostic. */
export function sensitivitySummary(report: SensitivityReport): string {
  const pct = Math.round(report.median_anchor_spread * 100);
  const steady = Math.round(report.top_heavy_stability * 100);
  return (
    `sensitivity: median anchor spread ${pct}% of implied value; ` +
    `${steady}% of rows hold a top-10-adjacent rank under all shocks; ` +
    `most fragile: ${report.most_fragile.join(', ')}`
  );
}
