'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';

import { createServerSupabase } from '@/lib/db/server';
import { createTrade } from '@/lib/db/trades';
import { TRADE_SIDES } from '@/lib/domain/limits';
import { thesisIdSchema } from '@/lib/domain/schemas';
import { errorMessage, FIELD_LABELS, VALIDATION } from '@/lib/i18n/strings';

import type { FormState } from './theses';

function text(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === 'string' ? value.trim() : '';
}

function optionalText(formData: FormData, name: string): string | null {
  const value = text(formData, name);
  return value.length > 0 ? value : null;
}

function numberField(
  formData: FormData,
  name: string,
  fallback: number | null,
): number | null {
  const raw = text(formData, name);
  if (raw.length === 0) return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : null;
}

function invalidField(field: string, message: string): FormState {
  return {
    errorCode: 'invalid_input',
    error: errorMessage('invalid_input'),
    fieldErrors: { [field]: message },
  };
}

/**
 * Record a fill.
 *
 * On success this redirects to the trade list rather than returning state: the
 * list is where the new row is visible, and returning `{}` would leave the
 * reader staring at a cleared form wondering whether it saved.
 */
export async function createTradeAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const side = text(formData, 'side');
  if (!(TRADE_SIDES as readonly string[]).includes(side)) {
    return invalidField('side', VALIDATION.sideInvalid);
  }

  const quantity = numberField(formData, 'quantity', null);
  if (quantity === null || quantity <= 0) {
    return invalidField('quantity', VALIDATION.quantityPositive);
  }

  // A missing price is not a zero. `trades.price` has `not null check (>= 0)`,
  // so recording a fill at 0 would be a lie the database would happily accept.
  const price = numberField(formData, 'price', null);
  if (price === null) {
    return invalidField('price', VALIDATION.required(FIELD_LABELS.price));
  }

  const tradedAtRaw = text(formData, 'tradedAt');
  const tradedAt = tradedAtRaw.length > 0 ? new Date(tradedAtRaw) : new Date();
  if (Number.isNaN(tradedAt.getTime())) {
    return invalidField('tradedAt', VALIDATION.tradedAtMissing);
  }

  const thesisRaw = optionalText(formData, 'thesisId');
  const parsedThesisId = thesisRaw === null ? null : thesisIdSchema.safeParse(thesisRaw);
  if (parsedThesisId !== null && !parsedThesisId.success) {
    return invalidField('thesisId', '关联观点的标识不合法。');
  }

  const db = await createServerSupabase();
  const result = await createTrade(db, {
    assetSymbol: text(formData, 'assetSymbol'),
    side: side as (typeof TRADE_SIDES)[number],
    quantity,
    price,
    fees: numberField(formData, 'fees', 0) ?? 0,
    currency: text(formData, 'currency'),
    tradedAt,
    broker: optionalText(formData, 'broker'),
    notes: optionalText(formData, 'notes'),
    thesisId: parsedThesisId === null ? null : parsedThesisId.data,
  });

  if (!result.ok) {
    return { errorCode: result.error.code, error: errorMessage(result.error.code) };
  }

  revalidatePath('/trades');
  if (parsedThesisId !== null) revalidatePath(`/theses/${parsedThesisId.data}`);
  redirect('/trades');
}
