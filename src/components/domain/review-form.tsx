'use client';

import { Fragment, useActionState, useId, useState } from 'react';

import { submitReviewAction, type FormState } from '@/lib/actions/theses';
import { LIMITS, REGRET_FIELDS, type RegretField } from '@/lib/domain/limits';
import { REGRET_LABELS, UI } from '@/lib/i18n/strings';

import { ConfirmPanel } from './confirm-panel';
import { SubmitButton } from './submit-button';

/**
 * The five-dimension review: once, and then never again.
 *
 * Every dimension defaults to "不适用" rather than to 0. That is the whole point
 * of the form. `reviews.*_regret` is nullable, so "I have no opinion on position
 * sizing here" and "position sizing was perfect" are different values; a slider
 * that starts at 0 would quietly record the second for anyone who skips the row,
 * and the resulting average would be a fiction. The price of the default is one
 * extra click per dimension, which is the right trade.
 *
 * A dimension marked not-applicable is submitted as an absent field, so the
 * column stays null instead of being written as 0.
 */

const initialState: FormState = {};

type Scores = Record<RegretField, { na: boolean; value: number }>;

const EMPTY_SCORES: Scores = {
  thesisRegret: { na: true, value: 5 },
  timingRegret: { na: true, value: 5 },
  positionRegret: { na: true, value: 5 },
  executionRegret: { na: true, value: 5 },
  opportunityRegret: { na: true, value: 5 },
};

const inputClass =
  'w-full rounded-[var(--radius-input)] border border-border bg-surface px-3 py-2 text-sm text-text outline-none placeholder:text-text-faint focus:border-accent';

export function ReviewForm({ thesisId }: { thesisId: string }) {
  const [state, formAction, isPending] = useActionState(submitReviewAction, initialState);
  const [step, setStep] = useState<'edit' | 'confirm'>('edit');
  const [scores, setScores] = useState<Scores>(EMPTY_SCORES);
  const [mainReason, setMainReason] = useState('');
  const [lesson, setLesson] = useState('');
  const [redoPlan, setRedoPlan] = useState('');

  const baseId = useId();

  const update = (field: RegretField, patch: Partial<Scores[RegretField]>) =>
    setScores((previous) => ({ ...previous, [field]: { ...previous[field], ...patch } }));

  const summary = (field: RegretField) =>
    scores[field].na ? UI.review.notApplicable : UI.review.scoreSuffix(scores[field].value);

  if (step === 'confirm') {
    return (
      <form action={formAction} method="post" className="flex flex-col gap-4">
        <ConfirmPanel
          title={UI.review.confirmTitle}
          body={UI.review.confirmBody}
          warning={UI.review.onlyOnce}
          rows={[
            ...REGRET_FIELDS.map((field) => ({
              label: REGRET_LABELS[field].label,
              value: (
                <span className={scores[field].na ? 'text-text-faint' : 'tnum'}>
                  {summary(field)}
                </span>
              ),
            })),
            {
              label: UI.review.mainReason,
              value: <span className="whitespace-pre-wrap">{mainReason.trim() || UI.freeze.empty}</span>,
            },
            {
              label: UI.review.lesson,
              value: <span className="whitespace-pre-wrap">{lesson.trim() || UI.freeze.empty}</span>,
            },
            {
              label: UI.review.redoPlan,
              value: <span className="whitespace-pre-wrap">{redoPlan.trim() || UI.freeze.empty}</span>,
            },
          ]}
        />

        <input type="hidden" name="thesisId" value={thesisId} />
        <input type="hidden" name="mainReason" value={mainReason} />
        <input type="hidden" name="lesson" value={lesson} />
        <input type="hidden" name="redoPlan" value={redoPlan} />
        {REGRET_FIELDS.map((field) => (
          <Fragment key={field}>
            <input type="hidden" name={`${field}Na`} value={scores[field].na ? 'on' : 'off'} />
            <input
              type="hidden"
              name={field}
              value={scores[field].na ? '' : String(scores[field].value)}
            />
          </Fragment>
        ))}

        {state.error ? (
          <p role="alert" className="text-sm text-incorrect">
            {state.error}
          </p>
        ) : null}

        <div className="flex flex-wrap gap-3">
          <SubmitButton
            label={UI.review.confirm}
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
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        setStep('confirm');
      }}
    >
      {REGRET_FIELDS.map((field) => {
        const sliderId = `${baseId}-${field}`;
        const naId = `${baseId}-${field}-na`;
        const { na, value } = scores[field];

        return (
          <fieldset key={field} className="flex flex-col gap-1.5">
            <legend className="sr-only">{REGRET_LABELS[field].label}</legend>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <label htmlFor={sliderId} className="text-sm font-medium text-text">
                {REGRET_LABELS[field].label}
              </label>
              <span className={`text-sm ${na ? 'text-text-faint' : 'tnum text-text'}`}>
                {summary(field)}
              </span>
            </div>
            <p className="text-xs text-text-faint">{REGRET_LABELS[field].hint}</p>

            <input
              id={sliderId}
              type="range"
              min={LIMITS.regret.min}
              max={LIMITS.regret.max}
              step={1}
              value={value}
              disabled={na}
              onChange={(event) => update(field, { value: Number(event.target.value) })}
              className="w-full accent-accent disabled:opacity-40"
            />

            <label htmlFor={naId} className="flex w-fit items-center gap-2 text-xs text-text-muted">
              <input
                id={naId}
                type="checkbox"
                checked={na}
                onChange={(event) => update(field, { na: event.target.checked })}
                className="accent-accent"
              />
              {UI.review.notApplicable}
            </label>
          </fieldset>
        );
      })}

      <div className="flex flex-col gap-1.5">
        <label
          htmlFor={`${baseId}-main`}
          className="text-[11px] font-medium uppercase tracking-[0.14em] text-text-faint"
        >
          {UI.review.mainReason}（{UI.form.optional}）
        </label>
        <textarea
          id={`${baseId}-main`}
          className={`${inputClass} min-h-20`}
          value={mainReason}
          onChange={(event) => setMainReason(event.target.value)}
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <label
          htmlFor={`${baseId}-lesson`}
          className="text-[11px] font-medium uppercase tracking-[0.14em] text-text-faint"
        >
          {UI.review.lesson}（{UI.form.optional}）
        </label>
        <textarea
          id={`${baseId}-lesson`}
          className={`${inputClass} min-h-20`}
          value={lesson}
          onChange={(event) => setLesson(event.target.value)}
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <label
          htmlFor={`${baseId}-redo`}
          className="text-[11px] font-medium uppercase tracking-[0.14em] text-text-faint"
        >
          {UI.review.redoPlan}（{UI.form.optional}）
        </label>
        <textarea
          id={`${baseId}-redo`}
          className={`${inputClass} min-h-20`}
          value={redoPlan}
          onChange={(event) => setRedoPlan(event.target.value)}
        />
      </div>

      <div>
        <SubmitButton
          label={UI.review.submit}
          pendingLabel={UI.form.submitting}
          isPending={isPending}
        />
      </div>
    </form>
  );
}
