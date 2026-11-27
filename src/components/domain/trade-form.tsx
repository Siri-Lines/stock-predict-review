'use client';

import { useActionState, useId, useState } from 'react';
import type { ReactNode } from 'react';

import { createTradeAction } from '@/lib/actions/trades';
import type { FormState } from '@/lib/actions/theses';
import { TRADE_SIDES } from '@/lib/domain/limits';
import { FIELD_LABELS, SIDE_LABELS, UI } from '@/lib/i18n/strings';

import { SubmitButton } from './submit-button';

/**
 * Record one fill.
 *
 * The optional thesis link is a select over the reader's own theses — an empty
 * option is first and is the default, because recording a trade before you have
 * articulated why is normal, and forcing a link would either block that or
 * produce an arbitrary attachment.
 */

const initialState: FormState = {};

const inputClass =
  'w-full rounded-[var(--radius-input)] border border-border bg-surface px-3 py-2 text-sm text-text outline-none placeholder:text-text-faint focus:border-accent';

export interface ThesisOption {
  id: string;
  label: string;
}

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p role="alert" className="text-xs text-incorrect">
      {message}
    </p>
  );
}

function Label({ htmlFor, children }: { htmlFor: string; children: ReactNode }) {
  return (
    <label
      htmlFor={htmlFor}
      className="text-[11px] font-medium uppercase tracking-[0.14em] text-text-faint"
    >
      {children}
    </label>
  );
}

export function TradeForm({ theses }: { theses: ThesisOption[] }) {
  const [state, formAction, isPending] = useActionState(createTradeAction, initialState);

  const [assetSymbol, setAssetSymbol] = useState('');
  const [side, setSide] = useState<string>('buy');
  const [quantity, setQuantity] = useState('');
  const [price, setPrice] = useState('');
  const [fees, setFees] = useState('');
  const [currency, setCurrency] = useState('USD');
  const [tradedAt, setTradedAt] = useState('');
  const [broker, setBroker] = useState('');
  const [notes, setNotes] = useState('');
  const [thesisId, setThesisId] = useState('');

  const ids = {
    assetSymbol: useId(),
    side: useId(),
    quantity: useId(),
    price: useId(),
    fees: useId(),
    currency: useId(),
    tradedAt: useId(),
    broker: useId(),
    notes: useId(),
    thesisId: useId(),
  };

  const fieldErrors = state.fieldErrors ?? {};

  return (
    <form action={formAction} method="post" className="flex flex-col gap-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={ids.assetSymbol}>{FIELD_LABELS.assetSymbol}</Label>
          <input
            id={ids.assetSymbol}
            name="assetSymbol"
            className={inputClass}
            value={assetSymbol}
            onChange={(event) => setAssetSymbol(event.target.value)}
            placeholder="BTC"
            autoComplete="off"
          />
          <FieldError message={fieldErrors.assetSymbol} />
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor={ids.side}>{FIELD_LABELS.side}</Label>
          <select
            id={ids.side}
            name="side"
            className={inputClass}
            value={side}
            onChange={(event) => setSide(event.target.value)}
          >
            {TRADE_SIDES.map((value) => (
              <option key={value} value={value}>
                {SIDE_LABELS[value]}
              </option>
            ))}
          </select>
          <FieldError message={fieldErrors.side} />
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor={ids.quantity}>{FIELD_LABELS.quantity}</Label>
          <input
            id={ids.quantity}
            name="quantity"
            type="number"
            step="any"
            min={0}
            className={`${inputClass} tnum`}
            value={quantity}
            onChange={(event) => setQuantity(event.target.value)}
            placeholder="0.5"
          />
          <FieldError message={fieldErrors.quantity} />
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor={ids.price}>{FIELD_LABELS.price}</Label>
          <input
            id={ids.price}
            name="price"
            type="number"
            step="any"
            min={0}
            className={`${inputClass} tnum`}
            value={price}
            onChange={(event) => setPrice(event.target.value)}
          />
          <FieldError message={fieldErrors.price} />
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor={ids.fees}>
            {FIELD_LABELS.fees}（{UI.form.optional}）
          </Label>
          <input
            id={ids.fees}
            name="fees"
            type="number"
            step="any"
            min={0}
            className={`${inputClass} tnum`}
            value={fees}
            onChange={(event) => setFees(event.target.value)}
          />
          <FieldError message={fieldErrors.fees} />
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor={ids.currency}>{FIELD_LABELS.currency}</Label>
          <input
            id={ids.currency}
            name="currency"
            className={inputClass}
            value={currency}
            onChange={(event) => setCurrency(event.target.value)}
            autoComplete="off"
          />
          <FieldError message={fieldErrors.currency} />
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor={ids.tradedAt}>{FIELD_LABELS.tradedAt}</Label>
          <input
            id={ids.tradedAt}
            name="tradedAt"
            type="datetime-local"
            className={`${inputClass} tnum`}
            value={tradedAt}
            onChange={(event) => setTradedAt(event.target.value)}
          />
          <p className="text-xs text-text-faint">留空表示现在。</p>
          <FieldError message={fieldErrors.tradedAt} />
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor={ids.broker}>
            {UI.trades.broker}（{UI.form.optional}）
          </Label>
          <input
            id={ids.broker}
            name="broker"
            className={inputClass}
            value={broker}
            onChange={(event) => setBroker(event.target.value)}
            autoComplete="off"
          />
        </div>

        <div className="flex flex-col gap-1.5 sm:col-span-2">
          <Label htmlFor={ids.thesisId}>{UI.trades.linkThesis}</Label>
          <select
            id={ids.thesisId}
            name="thesisId"
            className={inputClass}
            value={thesisId}
            onChange={(event) => setThesisId(event.target.value)}
          >
            <option value="">{UI.trades.linkThesisNone}</option>
            {theses.map((thesis) => (
              <option key={thesis.id} value={thesis.id}>
                {thesis.label}
              </option>
            ))}
          </select>
          <p className="text-xs text-text-faint">{UI.trades.linkThesisHint}</p>
          <FieldError message={fieldErrors.thesisId} />
        </div>

        <div className="flex flex-col gap-1.5 sm:col-span-2">
          <Label htmlFor={ids.notes}>
            {UI.trades.notes}（{UI.form.optional}）
          </Label>
          <textarea
            id={ids.notes}
            name="notes"
            className={`${inputClass} min-h-20`}
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
          />
        </div>
      </div>

      {state.error ? (
        <p role="alert" className="text-sm text-incorrect">
          {state.error}
        </p>
      ) : null}

      <div>
        <SubmitButton
          label={UI.trades.submit}
          pendingLabel={UI.form.submitting}
          isPending={isPending}
        />
      </div>
    </form>
  );
}
