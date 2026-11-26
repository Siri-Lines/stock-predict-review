import type { SupabaseClient } from '@supabase/supabase-js';

import { toDomainError, type Result } from './errors';
import type { Database, Json } from './types';

type Db = SupabaseClient<Database>;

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

export type ThesisStatus =
  | 'active'
  | 'pending_resolution'
  | 'resolved'
  | 'cancelled'
  | 'reviewed';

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

export async function listTheses(db: Db): Promise<Result<ThesisSummary[]>> {
  const { data, error } = await db
    .from('thesis_current')
    .select(SUMMARY_COLUMNS)
    .order('submitted_at', { ascending: false });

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
