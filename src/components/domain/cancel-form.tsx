'use client';

import { useActionState, useId, useState } from 'react';

import { cancelThesisAction, type FormState } from '@/lib/actions/theses';
import { UI, VALIDATION } from '@/lib/i18n/strings';

import { ConfirmPanel } from './confirm-panel';
import { SubmitButton } from './submit-button';

/**
 * Cancel a thesis: say why, then confirm.
 *
 * Cancelling is not the same as settling. A cancelled thesis never enters the
 * accuracy statistics — it is a record that the prediction stopped being a
 * prediction, which is worth keeping precisely because it would otherwise be
 * tempting to quietly delete it.
 *
 * That exemption is also an incentive, which is why the reason is mandatory:
 * the one action that can remove a prediction from the accuracy numbers now
 * always leaves a written justification behind it. The form says so plainly
 * rather than pretending the field is housekeeping.
 */

const initialState: FormState = {};

export function CancelForm({ thesisId }: { thesisId: string }) {
  const [state, formAction, isPending] = useActionState(cancelThesisAction, initialState);
  const [step, setStep] = useState<'edit' | 'confirm'>('edit');
  const [reason, setReason] = useState('');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const id = useId();

  function goToConfirm() {
    if (reason.trim().length === 0) {
      setFieldError(VALIDATION.required(UI.outcome.cancelReason));
      return;
    }
    setFieldError(null);
    setStep('confirm');
  }

  if (step === 'confirm') {
    return (
      <form action={formAction} className="flex flex-col gap-4">
        <ConfirmPanel
          title={UI.outcome.cancelStep2}
          body={UI.outcome.cancelConfirmBody}
          warning={UI.outcome.cancelWarning}
          rows={[
            {
              label: UI.outcome.cancelReason,
              value: <span className="whitespace-pre-wrap">{reason}</span>,
            },
          ]}
        />

        <input type="hidden" name="thesisId" value={thesisId} />
        <input type="hidden" name="reason" value={reason} />

        {state.error ? (
          <p role="alert" className="text-sm text-incorrect">
            {state.error}
            {state.fieldErrors?.reason ? (
              <span className="block">{state.fieldErrors.reason}</span>
            ) : null}
          </p>
        ) : null}

        <div className="flex flex-wrap gap-3">
          <SubmitButton
            label={UI.outcome.cancelFinal}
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
      <p className="text-sm text-text-muted">{UI.outcome.cancelBody}</p>

      <div className="flex flex-col gap-1.5">
        <label
          htmlFor={id}
          className="text-[11px] font-medium uppercase tracking-[0.14em] text-text-faint"
        >
          {UI.outcome.cancelReason}
        </label>
        <textarea
          id={id}
          required
          className="min-h-20 w-full rounded-[var(--radius-input)] border border-border bg-surface px-3 py-2 text-sm text-text outline-none placeholder:text-text-faint focus:border-accent"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
        <p className="text-xs text-text-faint">{UI.outcome.cancelReasonHint}</p>
        {fieldError ? (
          <p role="alert" className="text-xs text-incorrect">
            {fieldError}
          </p>
        ) : null}
      </div>

      <div>
        <SubmitButton
          label={UI.outcome.cancelSubmit}
          pendingLabel={UI.form.submitting}
          isPending={isPending}
        />
      </div>
    </form>
  );
}
