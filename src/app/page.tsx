import { APP_NAME } from '@/lib/constants';

/**
 * Placeholder only. Stage 1a verifies the toolchain — build, tokens, lint,
 * typecheck, tests. No product UI exists yet; the first real screen is Stage 2.
 */
export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl flex-col justify-center gap-8 px-6 py-16">
      <header className="flex flex-col gap-2">
        <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-text-faint">
          Stage 1a · Foundation
        </p>
        <h1 className="text-3xl font-semibold tracking-tight">{APP_NAME}</h1>
        <p className="max-w-prose text-text-muted">
          Toolchain is wired. Database layer is frozen and verified — 43 pgTAP
          assertions green from a clean reset. No product screens yet.
        </p>
      </header>

      <section className="rounded-[var(--radius-card)] border border-border bg-surface p-5">
        <h2 className="mb-3 text-[11px] font-medium uppercase tracking-[0.14em] text-text-faint">
          Token check
        </h2>
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
          <dt className="text-text-muted">Price signal</dt>
          <dd className="tnum flex items-center gap-2 font-medium">
            <span className="text-signal-up">▲ +2.41%</span>
            <span className="text-signal-down">▼ -0.87%</span>
            <span className="text-text-faint">
              — colour + glyph, never colour alone
            </span>
          </dd>
          <dt className="text-text-muted">Verdict</dt>
          <dd className="flex items-center gap-2">
            <span className="text-correct">settled true</span>
            <span className="text-incorrect">settled false</span>
          </dd>
        </dl>
      </section>
    </main>
  );
}
