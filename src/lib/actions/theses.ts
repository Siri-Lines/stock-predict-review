'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';

import type { DomainErrorCode } from '@/lib/db/errors';
import { getThesis } from '@/lib/db/queries';
import { createServerSupabase } from '@/lib/db/server';
import {
  appendUpdate,
  cancelThesis,
  resolveThesis,
  submitReview,
  submitThesis,
} from '@/lib/db/theses';
import { earliestResolveDate, parseDateInput } from '@/lib/domain/form-rules';
import { DIRECTIONS, MARKETS, REGRET_FIELDS } from '@/lib/domain/limits';
import { daysBeforeResolve } from '@/lib/domain/settlement';
import { errorMessage, FIELD_LABELS, UI, VALIDATION } from '@/lib/i18n/strings';

/**
 * Server actions are thin: parse the form, enforce the one product rule the
 * database does not know about, hand off to the data access layer, and translate
 * the result into something a form can render.
 *
 * No component ever touches a Supabase client to write. The only write path is
 * `submitThesis()` / `appendUpdate()`; there is a test that enforces this
 * (tests/unit/write-boundary.test.ts).
 */

export interface FormState {
  /** Domain code, so the UI can branch without matching on prose. */
  errorCode?: DomainErrorCode;
  /** Already mapped from the code — never a Postgres message. */
  error?: string;
  /** Field-level messages, keyed by input name. */
  fieldErrors?: Record<string, string>;
  /**
   * Set only on success. The append form uses it to clear itself; the create
   * form never sees it because it redirects instead of returning.
   */
  ok?: boolean;
}

function text(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === 'string' ? value.trim() : '';
}

function optionalText(formData: FormData, name: string): string | null {
  const value = text(formData, name);
  return value.length > 0 ? value : null;
}

function optionalNumber(formData: FormData, name: string): number | null {
  const raw = text(formData, name);
  if (raw.length === 0) return null;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : null;
}

function lines(formData: FormData, name: string): string[] {
  return text(formData, name)
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

/**
 * Form values are untrusted strings, so the two closed sets are narrowed here.
 *
 * The data access layer takes the literal union types, not `string`: it is
 * called from places that do not have a `<select>` in front of them, and a
 * mistyped market there should be a compile error rather than a CHECK violation
 * from Postgres. Narrowing at this boundary is what keeps both true.
 */
function asMember<T extends string>(
  allowed: readonly T[],
  raw: string,
): T | null {
  return (allowed as readonly string[]).includes(raw) ? (raw as T) : null;
}

export async function createThesis(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const resolveDate = parseDateInput(text(formData, 'resolveAt'));
  const earliest = earliestResolveDate();

  if (!resolveDate) {
    return {
      errorCode: 'invalid_input',
      error: errorMessage('invalid_input'),
      fieldErrors: { resolveAt: VALIDATION.resolveAtMissing },
    };
  }

  // Product rule, stricter than the database (§form-rules.ts). Checked here
  // because the browser's `min` attribute is a hint, not a guarantee.
  if (resolveDate.getTime() < earliest.getTime()) {
    return {
      errorCode: 'invalid_input',
      error: VALIDATION.resolveAtMinimum,
      fieldErrors: { resolveAt: VALIDATION.resolveAtMinimum },
    };
  }

  const market = asMember(MARKETS, text(formData, 'market'));
  if (!market) {
    return {
      errorCode: 'invalid_input',
      error: errorMessage('invalid_input'),
      fieldErrors: { market: VALIDATION.required(FIELD_LABELS.market) },
    };
  }

  const directionRaw = optionalText(formData, 'direction');
  const direction = directionRaw === null ? null : asMember(DIRECTIONS, directionRaw);
  if (directionRaw !== null && direction === null) {
    return {
      errorCode: 'invalid_input',
      error: errorMessage('invalid_input'),
      fieldErrors: { direction: VALIDATION.directionInvalid },
    };
  }

  const db = await createServerSupabase();

  const result = await submitThesis(db, {
    assetSymbol: text(formData, 'assetSymbol'),
    market,
    claim: text(formData, 'claim'),
    probability: Number(text(formData, 'probability')),
    resolveAt: resolveDate,
    thesisText: text(formData, 'thesisText'),
    direction,
    bullCase: optionalText(formData, 'bullCase'),
    bearCase: optionalText(formData, 'bearCase'),
    invalidationConditions: lines(formData, 'invalidations'),
    targetPrice: optionalNumber(formData, 'targetPrice'),
    targetCurrency: optionalText(formData, 'targetCurrency'),
    initialPrice: optionalNumber(formData, 'initialPrice'),
    initialPriceSource: optionalText(formData, 'initialPriceSource'),
  });

  if (!result.ok) {
    return { errorCode: result.error.code, error: errorMessage(result.error.code) };
  }

  // Outside any try/catch: redirect() signals by throwing.
  revalidatePath('/theses');
  redirect(`/theses/${result.data}`);
}

export async function appendThesisUpdate(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const thesisId = text(formData, 'thesisId');
  const db = await createServerSupabase();

  const result = await appendUpdate(db, {
    thesisId,
    updateText: text(formData, 'updateText'),
    newProbability: optionalNumber(formData, 'newProbability'),
    reason: optionalText(formData, 'reason'),
  });

  if (!result.ok) {
    return { errorCode: result.error.code, error: errorMessage(result.error.code) };
  }

  revalidatePath(`/theses/${thesisId}`);
  return { ok: true };
}

/**
 * Settle a thesis.
 *
 * The outcome arrives as the strings `true` / `false` because that is what a
 * radio group submits; anything else is refused here rather than sent to the
 * database as `false`, which is what a careless `Boolean(formData.get(...))`
 * would do to the string `"false"`.
 *
 * **Early settlement needs a note, and that is checked here rather than only in
 * the form.** The database permits settling any `active` thesis whatever its
 * resolve date, so "this was early" is derived by comparing the resolve date to
 * today — which means the rule cannot be enforced by a constraint. Reading the
 * thesis first costs one round trip on an action that happens once per record,
 * and it is the difference between a rule and a hint: a browser can skip the
 * form's guard, it cannot skip this one.
 */
export async function resolveThesisAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const thesisId = text(formData, 'thesisId');
  const rawOutcome = text(formData, 'outcome');

  if (rawOutcome !== 'true' && rawOutcome !== 'false') {
    return {
      errorCode: 'invalid_input',
      error: errorMessage('invalid_input'),
      fieldErrors: { outcome: VALIDATION.outcomeRequired },
    };
  }

  const db = await createServerSupabase();

  const existing = await getThesis(db, thesisId);
  if (!existing.ok) {
    return { errorCode: existing.error.code, error: errorMessage(existing.error.code) };
  }

  const note = optionalText(formData, 'note');
  if (daysBeforeResolve(existing.data.resolveAt) > 0 && note === null) {
    return {
      errorCode: 'invalid_input',
      error: errorMessage('invalid_input'),
      fieldErrors: { note: VALIDATION.earlyNoteRequired },
    };
  }

  const result = await resolveThesis(db, {
    thesisId,
    outcome: rawOutcome === 'true',
    resolutionPrice: optionalNumber(formData, 'resolutionPrice'),
    note,
  });

  if (!result.ok) {
    return { errorCode: result.error.code, error: errorMessage(result.error.code) };
  }

  revalidatePath(`/theses/${thesisId}`);
  revalidatePath('/theses');
  return { ok: true };
}

/**
 * Cancel a thesis.
 *
 * The reason is required, and not for tidiness. Cancelling removes a thesis from
 * the accuracy statistics, which makes it the one action with an incentive
 * attached: a prediction that is going badly can be cancelled instead of
 * settled, and the number that would have been wrong never gets computed. A
 * mandatory reason does not remove that incentive — it makes each use of it a
 * written, permanent, countable event. design-notes §8 records the risk and the
 * analysis page's answer to it.
 */
export async function cancelThesisAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const thesisId = text(formData, 'thesisId');
  const reason = optionalText(formData, 'reason');

  if (reason === null) {
    return {
      errorCode: 'invalid_input',
      error: errorMessage('invalid_input'),
      fieldErrors: { reason: VALIDATION.required(UI.outcome.cancelReason) },
    };
  }

  const db = await createServerSupabase();

  const result = await cancelThesis(db, { thesisId, reason });

  if (!result.ok) {
    return { errorCode: result.error.code, error: errorMessage(result.error.code) };
  }

  revalidatePath(`/theses/${thesisId}`);
  revalidatePath('/theses');
  return { ok: true };
}

/**
 * Create the review — once.
 *
 * A dimension marked "not applicable" is omitted, not sent as 0: the column is
 * nullable precisely so the two can be told apart, and zero is a claim ("no
 * regret at all") that the reviewer did not necessarily make.
 *
 * The database refuses a second review (unique on `reviews.thesis_id`, 23505)
 * and refuses one before the thesis is resolved (55000); both arrive here as
 * domain codes, so the form never has to guess which rule it hit.
 */
export async function submitReviewAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const thesisId = text(formData, 'thesisId');

  const scores: Record<string, number | null> = {};
  for (const field of REGRET_FIELDS) {
    scores[field] = text(formData, `${field}Na`) === 'on' ? null : optionalNumber(formData, field);
  }

  const db = await createServerSupabase();
  const result = await submitReview(db, {
    thesisId,
    thesisRegret: scores.thesisRegret ?? null,
    timingRegret: scores.timingRegret ?? null,
    positionRegret: scores.positionRegret ?? null,
    executionRegret: scores.executionRegret ?? null,
    opportunityRegret: scores.opportunityRegret ?? null,
    mainReason: optionalText(formData, 'mainReason'),
    lesson: optionalText(formData, 'lesson'),
    redoPlan: optionalText(formData, 'redoPlan'),
  });

  if (!result.ok) {
    return { errorCode: result.error.code, error: errorMessage(result.error.code) };
  }

  revalidatePath(`/theses/${thesisId}`);
  revalidatePath('/theses');
  return { ok: true };
}
