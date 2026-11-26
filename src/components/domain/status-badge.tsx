import type { ThesisStatus } from '@/lib/db/queries';
import { STATUS_LABELS } from '@/lib/i18n/strings';

/**
 * Status is derived by the database, so this component never decides it — it
 * only decides how to show it. The label is always present: colour is
 * reinforcement, never the carrier of meaning.
 */

const STATUS_CLASS: Readonly<Record<ThesisStatus, string>> = {
  active: 'border-accent-dim text-text',
  pending_resolution: 'border-warn text-warn',
  resolved: 'border-border-strong text-text-muted',
  cancelled: 'border-border text-text-faint',
  reviewed: 'border-correct text-correct',
};

export function StatusBadge({ status }: { status: ThesisStatus }) {
  return (
    <span
      className={`inline-flex items-center rounded-[var(--radius-input)] border px-2 py-0.5 text-[11px] font-medium tracking-[0.08em] ${STATUS_CLASS[status]}`}
    >
      {STATUS_LABELS[status]}
    </span>
  );
}
