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
 *
 * **Early settlement gets a third step.** Nothing in the database stops a thesis
 * being settled before its resolve date, and the product does not forbid it
 * either — but a proposition judged before the moment that was supposed to decide
 * it is a different kind of evidence, so it is marked on the record and the note
 * becomes mandatory. The extra step exists so that cannot happen by reflex: the
 * first screen asks what the verdict is, the second reads it back, and only the
 * third says "this is early, and here is how many days you are jumping".
 *
 * `daysLeft` is computed on the server. The browser's clock is not authoritative
 * for a rule about the record's own date, and a client-side countdown would
 * differ from the marker the record gets afterwards.
 */

const initialState: FormState = {};

const inputClass =
  'w-full rounded-[var(--radius-input)] border border-border bg-surface px-3 py-2 text-sm text-text outline-none placeholder:text-text-faint focus:border-accent';

const secondaryButton =
  'rounded-[var(--radius-input)] border border-border px-4 py-2 text-sm text-text-muted hover:border-border-strong hover:text-text disabled:opacity-50';

export function ResolveForm({
  thesisId,
  daysLeft,
  resolveOn,
}: {
  thesisId: string;
  /** Whole calendar days until the resolve date. `0` means settling now is on time. */
  daysLeft: number;
  /** Formatted on the server, so the copy cannot disagree with the calendar. */
  resolveOn: string;
}) {
  const [state, formAction, isPending] = useActionState(resolveThesisAction, initialState);
  const [step, setStep] = useState<'edit' | 'confirm' | 'early'>('edit');
  const [outcome, setOutcome] = useState<'' | 'true' | 'false'>('');
  const [price, setPrice] = useState('');
  const [note, setNote] = useState('');
  /**
   * Two messages, not one. They belong to different controls, and a single slot
   * put "the note is required" under the radio group — pointing the reader at
   * the field they had already filled in.
   */
  const [outcomeError, setOutcomeError] = useState<string | null>(null);
  const [noteError, setNoteError] = useState<string | null>(null);

  const ids = { true: useId(), false: useId(), price: useId(), note: useId(), noteError: useId() };

  const early = daysLeft > 0;
  const verdict = outcome === 'true' ? UI.detail.outcomeTrue : UI.detail.outcomeFalse;

  function goToConfirm() {
    if (outcome === '') {
      setOutcomeError(VALIDATION.outcomeRequired);
      setNoteError(null);
      return;
    }

    // Checked here for a fast, in-place message; checked again in the server
    // action, which is where the rule actually holds.
    if (early && note.trim().length === 0) {
      setNoteError(VALIDATION.earlyNoteRequired);
      setOutcomeError(null);
      return;
    }

    setOutcomeError(null);
    setNoteError(null);
    setStep('confirm');
  }

  if (step === 'confirm' || step === 'early') {
    const isEarlyStep = step === 'early';

    return (
      <form action={formAction} className="flex flex-col gap-4">
        <ConfirmPanel
          title={isEarlyStep ? UI.outcome.earlyTitle : UI.outcome.resolveStep2}
          body={isEarlyStep ? UI.outcome.earlyBody(resolveOn, daysLeft) : UI.outcome.resolveConfirmBody}
          warning={isEarlyStep ? UI.outcome.earlyWarning : UI.outcome.resolveWarning}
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
            {state.fieldErrors?.note ? <span className="block">{state.fieldErrors.note}</span> : null}
          </p>
        ) : null}

        <div className="flex flex-wrap gap-3">
          {isEarlyStep ? (
            <SubmitButton
              label={UI.outcome.earlyFinal}
              pendingLabel={UI.form.submitting}
              isPending={isPending}
            />
          ) : early ? (
            <button
              type="button"
              onClick={() => setStep('early')}
              className="rounded-[var(--radius-input)] border border-accent-dim bg-surface px-4 py-2 text-sm text-text hover:border-accent"
            >
              {UI.outcome.earlyStep}
            </button>
          ) : (
            <SubmitButton
              label={UI.outcome.resolveFinal}
              pendingLabel={UI.form.submitting}
              isPending={isPending}
            />
          )}

          <button
            type="button"
            disabled={isPending}
            onClick={() => setStep(isEarlyStep ? 'confirm' : 'edit')}
            className={secondaryButton}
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
                onChange={() => {
                  setOutcome(option.value);
                  setOutcomeError(null);
                }}
                className="accent-accent"
              />
              {option.label}
            </label>
          ))}
        </div>

        {outcomeError ? (
          <p role="alert" className="text-xs text-incorrect">
            {outcomeError}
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
            {UI.outcome.note}
            {early ? '' : `（${UI.form.optional}）`}
          </label>
          <input
            id={ids.note}
            className={inputClass}
            value={note}
            aria-invalid={noteError !== null}
            aria-describedby={noteError === null ? undefined : ids.noteError}
            onChange={(event) => {
              setNote(event.target.value);
              if (noteError !== null) setNoteError(null);
            }}
          />
          {noteError !== null ? (
            <p id={ids.noteError} role="alert" className="text-xs text-incorrect">
              {noteError}
            </p>
          ) : early ? (
            <p className="text-xs text-text-faint">{UI.outcome.earlyNoteHint}</p>
          ) : null}
        </div>
      </div>

      <div>
        {/*
          Always the neutral label. Reaching the confirmation screen is not yet a
          decision to settle early — that word belongs on the screen after this
          one, where the cost of jumping the date is stated. Putting it here made
          the first step look like a commitment to a path the reader had not been
          asked about.
        */}
        <SubmitButton
          label={UI.outcome.resolveSubmit}
          pendingLabel={UI.form.submitting}
          isPending={isPending}
        />
      </div>
    </form>
  );
}
