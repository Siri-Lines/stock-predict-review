import type { SupabaseClient } from '@supabase/supabase-js';

import type { RegretField, ThesisStatus } from '@/lib/domain/limits';
import { REGRET_COLUMNS, REGRET_FIELDS } from '@/lib/domain/limits';
import type { ThesisSample } from '@/lib/stats/types';

import { toDomainError, type Result } from './errors';
import type { Database, Json } from './types';

type Db = SupabaseClient<Database>;

export type { ThesisStatus };

/**
 * Read side of the data access layer.
 *
 * Reads are not confined to the database functions — `theses` and
 * `thesis_events` are readable by the owner under RLS — but they are still
 * funnelled through here so components never assemble queries, and so the
 * snake_case/snake-to-camel translation lives in exactly one place.
 *
 * `thesis_current` is `security_invoker = true`, so these reads are subject to
 * RLS exactly like a direct table read would be.
 */

export interface ThesisSummary {
  id: string;
  assetSymbol: string;
  market: string;
  claim: string;
  initialProbability: number;
  currentProbability: number;
  status: ThesisStatus;
  resolveAt: string;
  submittedAt: string;
}

export interface ThesisDetail extends ThesisSummary {
  thesisText: string;
  direction: string | null;
  bullCase: string | null;
  bearCase: string | null;
  invalidations: string[];
  targetPrice: number | null;
  targetCurrency: string | null;
  initialPrice: number | null;
  initialPriceSource: string | null;
  initialPriceAt: string | null;
  outcome: boolean | null;
  resolutionPrice: number | null;
  resolvedAt: string | null;
}

export interface ThesisEvent {
  id: string;
  seq: number;
  eventType: string;
  payload: Record<string, Json | undefined>;
  createdAt: string;
}

/**
 * A review, with the five dimensions already flattened out of their columns.
 *
 * `null` is meaningful and is not "zero": it means the reader judged that
 * dimension not applicable. Collapsing the two would quietly put a fabricated
 * 0 into every average the product ever computes.
 */
export interface ThesisReview {
  id: string;
  createdAt: string;
  scores: Record<RegretField, number | null>;
  mainReason: string | null;
  lesson: string | null;
  redoPlan: string | null;
}

export interface Trade {
  id: string;
  assetSymbol: string;
  side: string;
  quantity: number;
  price: number;
  fees: number;
  currency: string;
  tradedAt: string;
  broker: string | null;
  notes: string | null;
  /** Thesis ids this fill is attached to. Empty is the normal case. */
  thesisIds: string[];
}

function asStatus(value: string | null): ThesisStatus {
  switch (value) {
    case 'pending_resolution':
    case 'resolved':
    case 'cancelled':
    case 'reviewed':
      return value;
    default:
      return 'active';
  }
}

/** The column is jsonb, so anything could be in it. Trust nothing. */
function asStringArray(value: Json | null): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string');
}

function asRecord(value: Json | null): Record<string, Json | undefined> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return {};
  return value as Record<string, Json | undefined>;
}

const SUMMARY_COLUMNS =
  'id, asset_symbol, market, claim, initial_probability, current_probability, status, resolve_at, submitted_at';

interface SummaryRow {
  id: string;
  asset_symbol: string;
  market: string;
  claim: string;
  initial_probability: number;
  current_probability: number | null;
  status: string | null;
  resolve_at: string;
  submitted_at: string;
}

function toSummary(row: SummaryRow): ThesisSummary {
  return {
    id: row.id,
    assetSymbol: row.asset_symbol,
    market: row.market,
    claim: row.claim,
    initialProbability: row.initial_probability,
    // The view coalesces to the initial value; null means "no update yet".
    currentProbability: row.current_probability ?? row.initial_probability,
    status: asStatus(row.status),
    resolveAt: row.resolve_at,
    submittedAt: row.submitted_at,
  };
}

export async function listTheses(
  db: Db,
  options: { status?: ThesisStatus } = {},
): Promise<Result<ThesisSummary[]>> {
  let query = db
    .from('thesis_current')
    .select(SUMMARY_COLUMNS)
    .order('submitted_at', { ascending: false });

  // `status` is computed by the view, so this filters on the derived value
  // rather than on anything stored — no way for the filter and the badge to
  // disagree.
  if (options.status) query = query.eq('status', options.status);

  const { data, error } = await query;
  if (error) return { ok: false, error: toDomainError(error) };

  return { ok: true, data: (data as SummaryRow[]).map(toSummary) };
}

export async function getThesis(db: Db, id: string): Promise<Result<ThesisDetail>> {
  // Two queries, not one: the derived view deliberately exposes only the fields
  // it derives, and the narrative columns live on the frozen row. Joining them
  // in PostgREST would require an FK relationship the view does not declare.
  const [viewResult, rowResult] = await Promise.all([
    db
      .from('thesis_current')
      .select(`${SUMMARY_COLUMNS}, outcome, resolution_price, resolved_at`)
      .eq('id', id)
      .maybeSingle(),
    db
      .from('theses')
      .select(
        'thesis_text, direction, bull_case, bear_case, invalidation_conditions, target_price, target_currency, initial_price, initial_price_source, initial_price_at',
      )
      .eq('id', id)
      .maybeSingle(),
  ]);

  if (viewResult.error) return { ok: false, error: toDomainError(viewResult.error) };
  if (rowResult.error) return { ok: false, error: toDomainError(rowResult.error) };

  if (!viewResult.data || !rowResult.data) {
    return { ok: false, error: { code: 'not_found', message: 'thesis not found' } };
  }

  const view = viewResult.data as SummaryRow & {
    outcome: boolean | null;
    resolution_price: number | null;
    resolved_at: string | null;
  };

  const extra = rowResult.data as {
    thesis_text: string;
    direction: string | null;
    bull_case: string | null;
    bear_case: string | null;
    invalidation_conditions: Json;
    target_price: number | null;
    target_currency: string | null;
    initial_price: number | null;
    initial_price_source: string | null;
    initial_price_at: string | null;
  };

  return {
    ok: true,
    data: {
      ...toSummary(view),
      thesisText: extra.thesis_text,
      direction: extra.direction,
      bullCase: extra.bull_case,
      bearCase: extra.bear_case,
      invalidations: asStringArray(extra.invalidation_conditions),
      targetPrice: extra.target_price,
      targetCurrency: extra.target_currency,
      initialPrice: extra.initial_price,
      initialPriceSource: extra.initial_price_source,
      initialPriceAt: extra.initial_price_at,
      outcome: view.outcome,
      resolutionPrice: view.resolution_price,
      resolvedAt: view.resolved_at,
    },
  };
}

export async function listEvents(db: Db, thesisId: string): Promise<Result<ThesisEvent[]>> {
  const { data, error } = await db
    .from('thesis_events')
    .select('id, seq, event_type, payload, created_at')
    .eq('thesis_id', thesisId)
    .order('seq', { ascending: true });

  if (error) return { ok: false, error: toDomainError(error) };

  const rows = data as Array<{
    id: string;
    seq: number;
    event_type: string;
    payload: Json;
    created_at: string;
  }>;

  return {
    ok: true,
    data: rows.map((row) => ({
      id: row.id,
      seq: row.seq,
      eventType: row.event_type,
      payload: asRecord(row.payload),
      createdAt: row.created_at,
    })),
  };
}

/**
 * The review for a thesis, or null.
 *
 * `maybeSingle` rather than `single`: "no review yet" is the common case on a
 * resolved thesis, not an error, and `single` turns it into one.
 */
export async function getReview(db: Db, thesisId: string): Promise<Result<ThesisReview | null>> {
  const { data, error } = await db
    .from('reviews')
    .select(
      'id, created_at, thesis_regret, timing_regret, position_regret, execution_regret, opportunity_regret, main_reason, lesson, redo_plan',
    )
    .eq('thesis_id', thesisId)
    .maybeSingle();

  if (error) return { ok: false, error: toDomainError(error) };
  if (!data) return { ok: true, data: null };

  const row = data as Record<string, unknown> & {
    id: string;
    created_at: string;
    main_reason: string | null;
    lesson: string | null;
    redo_plan: string | null;
  };

  const scores = {} as Record<RegretField, number | null>;
  for (const field of REGRET_FIELDS) {
    const value = row[REGRET_COLUMNS[field]];
    scores[field] = typeof value === 'number' ? value : null;
  }

  return {
    ok: true,
    data: {
      id: row.id,
      createdAt: row.created_at,
      scores,
      mainReason: row.main_reason,
      lesson: row.lesson,
      redoPlan: row.redo_plan,
    },
  };
}

const TRADE_COLUMNS =
  'id, asset_symbol, side, quantity, price, fees, currency, traded_at, broker, notes';

interface TradeRow {
  id: string;
  asset_symbol: string;
  side: string;
  quantity: number;
  price: number;
  fees: number;
  currency: string;
  traded_at: string;
  broker: string | null;
  notes: string | null;
}

function toTrade(row: TradeRow, thesisIds: string[]): Trade {
  return {
    id: row.id,
    assetSymbol: row.asset_symbol,
    side: row.side,
    quantity: row.quantity,
    price: row.price,
    fees: row.fees,
    currency: row.currency,
    tradedAt: row.traded_at,
    broker: row.broker,
    notes: row.notes,
    thesisIds,
  };
}

/**
 * Thesis links for a set of trades, as a map of trade id → thesis ids.
 *
 * A second query rather than an embedded select: `thesis_trades` is a plain
 * join table with two foreign keys, and PostgREST's embedding syntax for it
 * would be the only place in the codebase relying on relationship inference.
 */
async function linksFor(db: Db, tradeIds: string[]): Promise<Map<string, string[]>> {
  const links = new Map<string, string[]>();
  if (tradeIds.length === 0) return links;

  const { data, error } = await db
    .from('thesis_trades')
    .select('trade_id, thesis_id')
    .in('trade_id', tradeIds);

  if (error || !data) return links;

  for (const row of data as Array<{ trade_id: string; thesis_id: string }>) {
    const existing = links.get(row.trade_id) ?? [];
    existing.push(row.thesis_id);
    links.set(row.trade_id, existing);
  }

  return links;
}

export async function listTrades(db: Db): Promise<Result<Trade[]>> {
  const { data, error } = await db
    .from('trades')
    .select(TRADE_COLUMNS)
    .order('traded_at', { ascending: false });

  if (error) return { ok: false, error: toDomainError(error) };

  const rows = data as TradeRow[];
  const links = await linksFor(db, rows.map((row) => row.id));

  return { ok: true, data: rows.map((row) => toTrade(row, links.get(row.id) ?? [])) };
}

/** Trades attached to one thesis, for its detail page. */
export async function listThesisTrades(db: Db, thesisId: string): Promise<Result<Trade[]>> {
  const { data: linkRows, error: linkError } = await db
    .from('thesis_trades')
    .select('trade_id')
    .eq('thesis_id', thesisId);

  if (linkError) return { ok: false, error: toDomainError(linkError) };

  const ids = (linkRows as Array<{ trade_id: string }>).map((row) => row.trade_id);
  if (ids.length === 0) return { ok: true, data: [] };

  const { data, error } = await db
    .from('trades')
    .select(TRADE_COLUMNS)
    .in('id', ids)
    .order('traded_at', { ascending: false });

  if (error) return { ok: false, error: toDomainError(error) };

  return {
    ok: true,
    data: (data as TradeRow[]).map((row) => toTrade(row, [thesisId])),
  };
}

/**
 * Every thesis the reader owns, in the shape the statistics take.
 *
 * One query for the whole journal, not one per market or per month: the grouping
 * and the bucketing are pure functions in `src/lib/stats`, and doing them in SQL
 * would create a second definition of the same arithmetic — the one thing that
 * must not drift between the page and its tests.
 *
 * `ThesisSample` is a type owned by the statistics module. Importing it here
 * rather than declaring a twin keeps the mapping honest: if a field is added to
 * the analysis it has to be added to this query too.
 */
export async function listThesisSamples(db: Db): Promise<Result<ThesisSample[]>> {
  const { data, error } = await db
    .from('thesis_current')
    .select(`${SUMMARY_COLUMNS}, outcome, resolved_at`)
    .order('submitted_at', { ascending: true });

  if (error) return { ok: false, error: toDomainError(error) };

  const rows = data as Array<
    SummaryRow & { outcome: boolean | null; resolved_at: string | null }
  >;

  return {
    ok: true,
    data: rows.map((row) => {
      const summary = toSummary(row);
      return {
        market: summary.market,
        submittedAt: summary.submittedAt,
        resolveAt: summary.resolveAt,
        resolvedAt: row.resolved_at,
        initialProbability: summary.initialProbability,
        currentProbability: summary.currentProbability,
        outcome: row.outcome,
        status: summary.status,
      };
    }),
  };
}

/**
 * The five regret dimensions for every review the reader has written.
 *
 * Returned already flattened to the module's field names, with null preserved:
 * "not applicable" and 0 are different answers and the average must not see them
 * as the same thing.
 */
export async function listReviewScores(
  db: Db,
): Promise<Result<Array<Partial<Record<RegretField, number | null>>>>> {
  /**
   * The column list is literal, not joined from `REGRET_COLUMNS`: the Supabase
   * client infers the row type from the literal string, and a computed one erases
   * it — the response comes back typed as an error union instead of rows.
   */
  const { data, error } = await db
    .from('reviews')
    .select('thesis_regret, timing_regret, position_regret, execution_regret, opportunity_regret');

  if (error) return { ok: false, error: toDomainError(error) };

  // Treated as a dictionary so the field→column mapping stays in `limits.ts`
  // only, rather than being restated as five hand-written assignments here.
  const rows = data as unknown as Array<Record<string, unknown>>;

  return {
    ok: true,
    data: rows.map((row) => {
      const scores: Partial<Record<RegretField, number | null>> = {};
      for (const field of REGRET_FIELDS) {
        const value = row[REGRET_COLUMNS[field]];
        scores[field] = typeof value === 'number' ? value : null;
      }
      return scores;
    }),
  };
}

export interface TradeCounts {
  total: number;
  linked: number;
}

/**
 * How many fills exist, and how many of them are attached to a thesis.
 *
 * Counts only, deliberately. Two `head: true` queries rather than fetching rows
 * to measure them: the analysis page never needs the fills themselves, and a
 * count that cannot drift from the rows is cheaper than the rows.
 */
export async function countTrades(db: Db): Promise<Result<TradeCounts>> {
  const [all, links] = await Promise.all([
    db.from('trades').select('id', { count: 'exact', head: true }),
    db.from('thesis_trades').select('trade_id', { count: 'exact', head: true }),
  ]);

  if (all.error) return { ok: false, error: toDomainError(all.error) };
  if (links.error) return { ok: false, error: toDomainError(links.error) };

  return { ok: true, data: { total: all.count ?? 0, linked: links.count ?? 0 } };
}
