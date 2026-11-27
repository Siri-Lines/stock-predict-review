import Link from 'next/link';

import type { ThesisStatus } from '@/lib/domain/limits';
import { THESIS_STATUSES } from '@/lib/domain/limits';
import { STATUS_LABELS, UI } from '@/lib/i18n/strings';

/**
 * Status filter, as links rather than as a control.
 *
 * Every state is a URL, so a filtered view can be bookmarked, shared, and reached
 * by keyboard with no JavaScript. `aria-current` is what tells a screen reader
 * which one is active — colour alone would not.
 */
export function StatusFilter({ current }: { current?: ThesisStatus }) {
  const options: Array<{ value: ThesisStatus | undefined; label: string }> = [
    { value: undefined, label: UI.filter.all },
    ...THESIS_STATUSES.map((status) => ({
      value: status,
      label: STATUS_LABELS[status] ?? status,
    })),
  ];

  return (
    <nav aria-label={UI.filter.label} className="flex flex-wrap gap-2">
      {options.map((option) => {
        const active = option.value === current;
        const href = option.value ? `/theses?status=${option.value}` : '/theses';

        return (
          <Link
            key={option.label}
            href={href}
            aria-current={active ? 'page' : undefined}
            className={`rounded-[var(--radius-input)] border px-2.5 py-1 text-xs ${
              active
                ? 'border-border-strong bg-surface-2 text-text'
                : 'border-border text-text-muted hover:border-border-strong hover:text-text'
            }`}
          >
            {option.label}
          </Link>
        );
      })}
    </nav>
  );
}
