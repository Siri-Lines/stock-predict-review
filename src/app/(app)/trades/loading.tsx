import { UI } from '@/lib/i18n/strings';

/** Skeleton for the trade log: same row height as the real list, so nothing jumps. */
export default function TradesLoading() {
  return (
    <div className="flex flex-col gap-5" aria-busy="true">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">{UI.trades.title}</h1>
        <p className="mt-1 text-sm text-text-faint">{UI.loading}</p>
      </div>

      <div className="rounded-[var(--radius-card)] border border-border bg-surface">
        {[0, 1, 2].map((row) => (
          <div key={row} className="border-b border-border px-4 py-3 last:border-b-0 sm:px-5">
            <div className="h-3 w-48 rounded-sm bg-surface-2" />
            <div className="mt-2 h-3 w-32 rounded-sm bg-surface-2" />
          </div>
        ))}
      </div>
    </div>
  );
}
