'use client';

import { useActionState, useId, useState } from 'react';

import { appendThesisUpdate, type FormState } from '@/lib/actions/theses';
import { LIMITS } from '@/lib/domain/limits';
import { UI, VALIDATION } from '@/lib/i18n/strings';

/**
 * The only way to change a thesis after it is frozen: append an event.
 *
 * There is no "edit" affordance anywhere on this page, and that is not an
 * oversight — the ledger rejects updates and deletes at the trigger level. What
 * the form offers instead is a correction channel: say what happened, optionally
 * move the probability, and the history shows both numbers side by side.
 */

const initialState: FormState = {};

const inputClass =
  'w-full rounded-[var(--radius-input)] border border-border bg-surface px-3 py-2 text-sm text-text outline-none placeholder:text-text-faint focus:border-accent';

export function AppendUpdateForm({ thesisId }: { thesisId: string }) {
  const [text, setText] = useState('');
  const [probability, setProbability] = useState('');
  const [reason, setReason] = useState('');
  const [fieldError, setFieldError] = useState<string | null>(null);

  /**
   * The action is wrapped rather than passed directly, so a successful append
   * can clear the inputs. Clearing here instead of in a render-time guard means
   * there is no "already handled" state to get right: once this resolves with
   * `ok`, the fields are emptied exactly once.
   */
  const [state, formAction, isPending] = useActionState<FormState, FormData>(
    async (previous, formData) => {
      const result = await appendThesisUpdate(previous, formData);
      if (result.ok) {
        setText('');
        setProbability('');
        setReason('');
        setFieldError(null);
      }
      return result;
    },
    initialState,
  );

  const ids = { text: useId(), probability: useId(), reason: useId() };

  function guard(): boolean {
    if (text.trim().length === 0) {
      setFieldError(VALIDATION.required(UI.detail.updateText));
      return false;
    }

    if (probability.trim().length > 0) {
      const value = Number(probability);
      if (
        !Number.isInteger(value) ||
        value < LIMITS.probability.min ||
        value > LIMITS.probability.max
      ) {
        setFieldError(VALIDATION.probabilityRange);
        return false;
      }
    }

    setFieldError(null);
    return true;
  }

  return (
    <section className="rounded-[var(--radius-card)] border border-border bg-surface p-5">
      <h2 className="text-sm font-medium text-text">{UI.detail.appendTitle}</h2>
      <p className="mt-1 text-sm text-text-muted">{UI.detail.appendHint}</p>

      <form
        action={formAction}
        className="mt-4 flex flex-col gap-4"
        onSubmit={(event) => {
          if (!guard()) event.preventDefault();
        }}
      >
        <input type="hidden" name="thesisId" value={thesisId} />

        <div className="flex flex-col gap-1.5">
          <label
            htmlFor={ids.text}
            className="text-[11px] font-medium uppercase tracking-[0.14em] text-text-faint"
          >
            {UI.detail.updateText}
          </label>
          <textarea
            id={ids.text}
            name="updateText"
            required
            className={`${inputClass} min-h-24`}
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder="发生了什么？证据是什么？"
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor={ids.probability}
              className="text-[11px] font-medium uppercase tracking-[0.14em] text-text-faint"
            >
              {UI.detail.newProbability}（{UI.form.optional}）
            </label>
            <input
              id={ids.probability}
              name="newProbability"
              type="number"
              inputMode="numeric"
              min={LIMITS.probability.min}
              max={LIMITS.probability.max}
              step={1}
              className={`${inputClass} tnum`}
              value={probability}
              onChange={(event) => setProbability(event.target.value)}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor={ids.reason}
              className="text-[11px] font-medium uppercase tracking-[0.14em] text-text-faint"
            >
              {UI.detail.reason}（{UI.form.optional}）
            </label>
            <input
              id={ids.reason}
              name="reason"
              className={inputClass}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </div>
        </div>

        {fieldError ? (
          <p role="alert" className="text-xs text-incorrect">
            {fieldError}
          </p>
        ) : null}

        {state.error ? (
          <p role="alert" className="text-sm text-incorrect">
            {state.error}
          </p>
        ) : null}

        <div>
          <button
            type="submit"
            disabled={isPending}
            className="rounded-[var(--radius-input)] bg-accent px-4 py-2 text-sm font-medium text-bg hover:bg-accent-hover disabled:opacity-50"
          >
            {isPending ? UI.form.submitting : UI.detail.appendSubmit}
          </button>
        </div>
      </form>
    </section>
  );
}
