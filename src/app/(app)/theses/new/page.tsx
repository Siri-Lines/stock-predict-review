import { ThesisForm } from '@/components/domain/thesis-form';
import {
  earliestResolveDate,
  exampleResolveDate,
  serverTimeZone,
  toDateInputValue,
} from '@/lib/domain/form-rules';
import { CLAIM_GUIDANCE, UI } from '@/lib/i18n/strings';

export const metadata = { title: UI.newThesisTitle };

/**
 * The create screen has no data dependency, so it needs no loading state — it is
 * static apart from the session guard in the layout.
 *
 * The date-related strings are computed here, on the server, and passed down:
 * the server action enforces the boundary, so the form should show the boundary
 * that will actually be enforced rather than one derived from the reader's
 * clock, and the claim example should not be a date that has already passed.
 */
export default function NewThesisPage() {
  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="text-xl font-semibold tracking-tight">{UI.newThesisTitle}</h1>
        <p className="mt-1 max-w-prose text-sm text-text-muted">{UI.newThesisBody}</p>
      </header>

      <ThesisForm
        minResolveDate={toDateInputValue(earliestResolveDate())}
        claimExample={CLAIM_GUIDANCE.good(toDateInputValue(exampleResolveDate()))}
        timeZone={serverTimeZone()}
      />
    </div>
  );
}
