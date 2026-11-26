import { UI } from '@/lib/i18n/strings';

/**
 * Route-level loading state.
 *
 * A skeleton rather than a spinner: the layout is known in advance, so the page
 * does not shift when the data arrives. `aria-busy` is what a screen reader
 * announces; nothing here animates, by instruction.
 */
export default function ThesesLoading() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">{UI.theses}</h1>
          <p className="mt-1 text-sm text-text-faint">{UI.loading}</p>
        </div>
      </div>

      <div className="rounded-[var(--radius-card)] border border-border bg-surface">
        {[0, 1, 2].map((row) => (
          <div key={row} className="border-b border-border px-4 py-4 last:border-b-0 sm:px-5">
            <div className="h-3 w-24 rounded-sm bg-surface-2" />
            <div className="mt-3 h-3 w-full max-w-md rounded-sm bg-surface-2" />
            <div className="mt-2 h-3 w-40 rounded-sm bg-surface-2" />
          </div>
        ))}
      </div>
    </div>
  );
}
