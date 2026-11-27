'use client';

import { UI } from '@/lib/i18n/strings';

/**
 * Error boundary for the journal routes.
 *
 * It deliberately does not render `error.message`. Anything that reaches this
 * boundary is unexpected — a missing environment variable, a network failure, a
 * bug — and those messages describe the app's internals, not the reader's
 * problem. The digest is the only detail exposed, and it exists so a stack trace
 * can be found in the server log.
 */
export default function ThesesError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <section
      role="alert"
      className="rounded-[var(--radius-card)] border border-incorrect bg-surface p-5"
    >
      <h1 className="text-sm font-medium text-text">{UI.error.title}</h1>
      <p className="mt-1 text-sm text-text-muted">{UI.error.body}</p>
      {error.digest ? (
        <p className="mt-2 text-xs text-text-faint tnum">digest: {error.digest}</p>
      ) : null}
      <button
        type="button"
        onClick={reset}
        className="mt-4 rounded-[var(--radius-input)] border border-border px-3 py-1.5 text-sm text-text-muted hover:border-border-strong hover:text-text"
      >
        {UI.error.retry}
      </button>
    </section>
  );
}
