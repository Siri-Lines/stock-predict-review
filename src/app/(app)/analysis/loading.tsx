import { UI } from '@/lib/i18n/strings';

/** Skeleton for the analysis page: one block per section, same order as the page. */
export default function AnalysisLoading() {
  return (
    <div className="flex flex-col gap-5" aria-busy="true">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">{UI.analysis.title}</h1>
        <p className="mt-1 text-sm text-text-faint">{UI.loading}</p>
      </div>

      {[0, 1, 2].map((section) => (
        <div
          key={section}
          className="rounded-[var(--radius-card)] border border-border bg-surface p-5"
        >
          <div className="h-3 w-32 rounded-sm bg-surface-2" />
          <div className="mt-3 h-3 w-64 rounded-sm bg-surface-2" />
          <div className="mt-5 flex gap-6">
            {[0, 1, 2, 3].map((cell) => (
              <div key={cell} className="h-8 w-16 rounded-sm bg-surface-2" />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
