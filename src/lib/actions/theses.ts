'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';

import type { DomainErrorCode } from '@/lib/db/errors';
import { createServerSupabase } from '@/lib/db/server';
import { appendUpdate, submitThesis } from '@/lib/db/theses';
import { earliestResolveDate, parseDateInput } from '@/lib/domain/form-rules';
import { DIRECTIONS, MARKETS } from '@/lib/domain/limits';
import { errorMessage, FIELD_LABELS, VALIDATION } from '@/lib/i18n/strings';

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
