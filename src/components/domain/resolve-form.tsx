'use client';

import { useActionState, useId, useState } from 'react';

import { resolveThesisAction, type FormState } from '@/lib/actions/theses';
import { UI, VALIDATION } from '@/lib/i18n/strings';

import { ConfirmPanel } from './confirm-panel';
import { SubmitButton } from './submit-button';

/**
 * Settle a thesis: choose the verdict, then confirm it.
 *
 * The verdict is phrased "命题为真 / 命题为假", never "对 / 错". The record is a
 * judgement about a statement, not a grade of the person who wrote it, and after
 * it is written nothing can revise it.
 *
 * Two steps rather than one button, because settlement closes the record for
 * good: no more updates, no changing your mind, no correcting a mis-click.
 */

const initialState: FormState = {};

const inputClass =
  'w-full rounded-[var(--radius-input)] border border-border bg-surface px-3 py-2 text-sm text-text outline-none placeholder:text-text-faint focus:border-accent';

export function ResolveForm({ thesisId }: { thesisId: string }) {
  const [state, formAction, isPending] = useActionState(resolveThesisAction, initialState);
  const [step, setStep] = useState<'edit' | 'confirm'>('edit');
  const [outcome, setOutcome] = useState<'' | 'true' | 'false'>('');
  const [price, setPrice] = useState('');
  const [note, setNote] = useState('');
  const [fieldError, setFieldError] = useState<string | null>(null);

  const ids = { true: useId(), false: useId(), price: useId(), note: useId() };

  const verdict = outcome === 'true' ? UI.detail.outcomeTrue : UI.detail.outcomeFalse;

  function goToConfirm() {
    if (outcome === '') {
      setFieldError(VALIDATION.outcomeRequired);
      return;
    }
    setFieldError(null);
    setStep('confirm');
  }

  if (step === 'confirm') {
    return (
      <form action={formAction} method="post" className="flex flex-col gap-4">
        <ConfirmPanel
          title={UI.outcome.resolveStep2}
          body={UI.outcome.resolveConfirmBody}
          warning={UI.outcome.resolveWarning}
          rows={[
            { label: UI.outcome.resolveTitle, value: <span className="text-text">{verdict}</span> },
            { label: UI.outcome.resolutionPrice, value: price.trim() || UI.freeze.empty },
            {
              label: UI.outcome.note,
              value: <span className="whitespace-pre-wrap">{note.trim() || UI.freeze.empty}</span>,
            },
          ]}
        />

        <input type="hidden" name="thesisId" value={thesisId} />
        <input type="hidden" name="outcome" value={outcome} />
        <input type="hidden" name="resolutionPrice" value={price} />
        <input type="hidden" name="note" value={note} />

        {state.error ? (
          <p role="alert" className="text-sm text-incorrect">
            {state.error}
          </p>
        ) : null}

        <div className="flex flex-wrap gap-3">
          <SubmitButton
            label={UI.outcome.resolveFinal}
            pendingLabel={UI.form.submitting}
            isPending={isPending}
          />
          <button
            type="button"
            disabled={isPending}
            onClick={() => setStep('edit')}
            className="rounded-[var(--radius-input)] border border-border px-4 py-2 text-sm text-text-muted hover:border-border-strong hover:text-text disabled:opacity-50"
          >
            {UI.form.back}
          </button>
        </div>
      </form>
    );
  }

  return (
    <form
      method="post"
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        goToConfirm();
      }}
    >
      <fieldset className="flex flex-col gap-2">
        <legend className="text-[11px] font-medium uppercase tracking-[0.14em] text-text-faint">
          {UI.outcome.resolveStep1}
        </legend>

        <div className="grid gap-2 sm:grid-cols-2">
          {[
            { value: 'true' as const, label: UI.detail.outcomeTrue, id: ids.true },
            { value: 'false' as const, label: UI.detail.outcomeFalse, id: ids.false },
          ].map((option) => (
            <label
              key={option.value}
              htmlFor={option.id}
              className={`flex cursor-pointer items-center gap-2 rounded-[var(--radius-input)] border px-3 py-2 text-sm ${
                outcome === option.value
                  ? 'border-accent text-text'
                  : 'border-border text-text-muted hover:border-border-strong'
              }`}
            >
              <input
                id={option.id}
                type="radio"
                name="outcomeChoice"
                value={option.value}
                checked={outcome === option.value}
                onChange={() => setOutcome(option.value)}
                className="accent-accent"
              />
              {option.label}
            </label>
          ))}
        </div>

        {fieldError ? (
          <p role="alert" className="text-xs text-incorrect">
            {fieldError}
          </p>
        ) : null}
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor={ids.price}
            className="text-[11px] font-medium uppercase tracking-[0.14em] text-text-faint"
          >
            {UI.outcome.resolutionPrice}（{UI.form.optional}）
          </label>
          <input
            id={ids.price}
            type="number"
            step="any"
            min={0}
            className={`${inputClass} tnum`}
            value={price}
            onChange={(event) => setPrice(event.target.value)}
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label
            htmlFor={ids.note}
            className="text-[11px] font-medium uppercase tracking-[0.14em] text-text-faint"
          >
            {UI.outcome.note}（{UI.form.optional}）
          </label>
          <input
            id={ids.note}
            className={inputClass}
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        </div>
      </div>

      <div>
        <SubmitButton
          label={UI.outcome.resolveSubmit}
          pendingLabel={UI.form.submitting}
          isPending={isPending}
        />
      </div>
    </form>
  );
}
