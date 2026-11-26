import type { SupabaseClient } from '@supabase/supabase-js';

import {
  appendUpdateSchema,
  cancelThesisSchema,
  resolveThesisSchema,
  submitReviewSchema,
  submitThesisSchema,
  type AppendUpdateInput,
  type CancelThesisInput,
  type ResolveThesisInput,
  type SubmitReviewInput,
  type SubmitThesisInput,
} from '@/lib/domain/schemas';

import { toDomainError, type DomainError, type Result } from './errors';
import type { Database } from './types';

type Db = SupabaseClient<Database>;

/**
 * The only module in the app that calls `.rpc()`.
 *
 * Six functions, one per database write path. Nothing here throws: every failure
 * is returned as a `Result`, so a caller cannot forget to handle it and an
 * unhandled Postgres error can never surface as a 500 in the middle of a render.
 *
 * Validation happens here rather than in the calling component, so there is one
 * authority on the server side; the form may reuse the same schema for immediate
 * feedback, but that is a convenience, not the guarantee.
 */

function invalid(message: string): { ok: false; error: DomainError } {
  return { ok: false, error: { code: 'invalid_input', message } };
}

function formatIssues(error: { issues: ReadonlyArray<{ path: PropertyKey[]; message: string }> }) {
  return error.issues
    .map((issue) => {
      const path = issue.path.map(String).join('.');
      return path ? `${path}: ${issue.message}` : issue.message;
    })
    .join('; ');
}

export async function submitThesis(
  db: Db,
  input: SubmitThesisInput,
): Promise<Result<string>> {
  const parsed = submitThesisSchema.safeParse(input);
  if (!parsed.success) return invalid(formatIssues(parsed.error));

  const v = parsed.data;
  const { data, error } = await db.rpc('submit_thesis', {
    p_asset_symbol: v.assetSymbol,
    p_market: v.market,
    p_claim: v.claim,
    p_probability: v.probability,
    p_resolve_at: v.resolveAt.toISOString(),
    p_thesis_text: v.thesisText,
    p_direction: v.direction ?? undefined,
    p_bull_case: v.bullCase ?? undefined,
    p_bear_case: v.bearCase ?? undefined,
    p_invalidation_conditions: v.invalidationConditions ?? undefined,
    p_target_price: v.targetPrice ?? undefined,
    p_target_currency: v.targetCurrency ?? undefined,
    p_initial_price: v.initialPrice ?? undefined,
    p_initial_price_source: v.initialPriceSource ?? undefined,
    p_initial_price_at: v.initialPriceAt?.toISOString() ?? undefined,
  });

  if (error) return { ok: false, error: toDomainError(error) };
  return { ok: true, data };
}

export async function appendUpdate(
  db: Db,
  input: AppendUpdateInput,
): Promise<Result<string>> {
  const parsed = appendUpdateSchema.safeParse(input);
  if (!parsed.success) return invalid(formatIssues(parsed.error));

  const v = parsed.data;
  const { data, error } = await db.rpc('append_update', {
    p_thesis_id: v.thesisId,
    p_update_text: v.updateText,
    p_new_probability: v.newProbability ?? undefined,
    p_reason: v.reason ?? undefined,
  });

  if (error) return { ok: false, error: toDomainError(error) };
  return { ok: true, data };
}

export async function resolveThesis(
  db: Db,
  input: ResolveThesisInput,
): Promise<Result<string>> {
  const parsed = resolveThesisSchema.safeParse(input);
  if (!parsed.success) return invalid(formatIssues(parsed.error));

  const v = parsed.data;
  const { data, error } = await db.rpc('resolve_thesis', {
    p_thesis_id: v.thesisId,
    p_outcome: v.outcome,
    p_resolution_price: v.resolutionPrice ?? undefined,
    p_note: v.note ?? undefined,
  });

  if (error) return { ok: false, error: toDomainError(error) };
  return { ok: true, data };
}

export async function cancelThesis(
  db: Db,
  input: CancelThesisInput,
): Promise<Result<string>> {
  const parsed = cancelThesisSchema.safeParse(input);
  if (!parsed.success) return invalid(formatIssues(parsed.error));

  const v = parsed.data;
  const { data, error } = await db.rpc('cancel_thesis', {
    p_thesis_id: v.thesisId,
    p_reason: v.reason ?? undefined,
  });

  if (error) return { ok: false, error: toDomainError(error) };
  return { ok: true, data };
}

export async function submitReview(
  db: Db,
  input: SubmitReviewInput,
): Promise<Result<string>> {
  const parsed = submitReviewSchema.safeParse(input);
  if (!parsed.success) return invalid(formatIssues(parsed.error));

  const v = parsed.data;
  const { data, error } = await db.rpc('submit_review', {
    p_thesis_id: v.thesisId,
    p_thesis_regret: v.thesisRegret ?? undefined,
    p_timing_regret: v.timingRegret ?? undefined,
    p_position_regret: v.positionRegret ?? undefined,
    p_execution_regret: v.executionRegret ?? undefined,
    p_opportunity_regret: v.opportunityRegret ?? undefined,
    p_main_reason: v.mainReason ?? undefined,
    p_lesson: v.lesson ?? undefined,
    p_redo_plan: v.redoPlan ?? undefined,
  });

  if (error) return { ok: false, error: toDomainError(error) };
  return { ok: true, data };
}

export interface ThesisVerification {
  isValid: boolean;
  storedHash: string;
  recomputedHash: string;
}

export async function verifyThesis(
  db: Db,
  thesisId: string,
): Promise<Result<ThesisVerification>> {
  const id = appendUpdateSchema.shape.thesisId.safeParse(thesisId);
  if (!id.success) return invalid(formatIssues(id.error));

  const { data, error } = await db.rpc('verify_thesis', { p_thesis_id: id.data });
  if (error) return { ok: false, error: toDomainError(error) };

  const row = data.at(0);
  if (!row) {
    return {
      ok: false,
      error: { code: 'not_found', message: 'verify_thesis returned no row' },
    };
  }

  return {
    ok: true,
    data: {
      isValid: row.is_valid,
      storedHash: row.stored_hash,
      recomputedHash: row.recomputed_hash,
    },
  };
}
