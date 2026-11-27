import type { ReactNode } from 'react';

/**
 * The last screen before something that cannot be undone.
 *
 * Four actions in this product are permanent — freeze, settle, cancel, review —
 * and all four use this shape: restate every value that will be written, then
 * say plainly that there is no way back. Not a modal: a page section, so it is
 * reachable by keyboard, readable by a screen reader in document order, and
 * survives a reload.
 *
 * The warning is rendered in the `warn` token rather than `incorrect`. It is not
 * an error — the reader has not done anything wrong yet — it is the moment
 * before an irreversible commit.
 */
export function ConfirmPanel({
  title,
  body,
  rows,
  warning,
}: {
  title: string;
  body: string;
  rows: Array<{ label: string; value: ReactNode }>;
  warning: string;
}) {
  return (
    <section className="rounded-[var(--radius-card)] border border-border bg-surface p-5">
      <h2 className="text-base font-semibold tracking-tight">{title}</h2>
      <p className="mt-1 text-sm text-text-muted">{body}</p>

      <dl className="mt-5 grid grid-cols-[6.5rem_1fr] gap-x-4 gap-y-3 text-sm">
        {rows.map((row) => (
          <div key={row.label} className="col-span-2 grid grid-cols-subgrid">
            <dt className="text-text-muted">{row.label}</dt>
            <dd className="break-words">{row.value}</dd>
          </div>
        ))}
      </dl>

      <p className="mt-5 border-t border-border pt-4 text-sm text-warn">{warning}</p>
    </section>
  );
}
