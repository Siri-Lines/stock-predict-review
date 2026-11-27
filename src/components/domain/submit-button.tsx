'use client';

import { useHydrated } from '@/lib/use-hydrated';
import { UI } from '@/lib/i18n/strings';

/**
 * Submit button: disabled until React is listening.
 *
 * Before hydration a click is handled by the browser. On a form with no action
 * that means a GET, which puts the fields in the query string and throws away
 * the state the reader just typed — the failure is silent and looks like the app
 * forgot everything. `useHydrated()` closes that window: the button is inert
 * until the handlers exist, and it says "准备中…" so a disabled button is not a
 * mystery.
 *
 * One component rather than a copy in each form, because this is exactly the
 * kind of guard that gets dropped from the fifth form somebody writes.
 */
export function SubmitButton({
  label,
  pendingLabel,
  isPending = false,
  variant = 'primary',
  disabled = false,
  className = '',
  name,
  value,
}: {
  label: string;
  pendingLabel: string;
  isPending?: boolean;
  variant?: 'primary' | 'secondary';
  disabled?: boolean;
  className?: string;
  /** For forms that branch on which button was pressed, e.g. sign in / sign up. */
  name?: string;
  value?: string;
}) {
  const hydrated = useHydrated();
  const blocked = !hydrated || isPending || disabled;

  const styles =
    variant === 'primary'
      ? 'bg-accent text-bg hover:bg-accent-hover'
      : 'border border-border text-text-muted hover:border-border-strong hover:text-text';

  return (
    <button
      type="submit"
      name={name}
      value={value}
      disabled={blocked}
      className={`rounded-[var(--radius-input)] px-4 py-2 text-sm font-medium disabled:opacity-50 ${styles} ${className}`}
    >
      {!hydrated ? UI.form.hydrating : isPending ? pendingLabel : label}
    </button>
  );
}
