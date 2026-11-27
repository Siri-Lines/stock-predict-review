import Link from 'next/link';

import { TradeForm, type ThesisOption } from '@/components/domain/trade-form';
import { listTheses } from '@/lib/db/queries';
import { createServerSupabase } from '@/lib/db/server';
import { UI } from '@/lib/i18n/strings';

export const metadata = { title: UI.trades.newTitle };

/**
 * The thesis picker lists the reader's own theses — RLS already scopes the read,
 * so the options cannot include somebody else's record. Open theses come first
 * because a fill is far more likely to belong to a live position than to one
 * that settled months ago; the label carries the claim so two BTC theses are
 * distinguishable.
 */
export default async function NewTradePage() {
  const db = await createServerSupabase();
  const theses = await listTheses(db);

  const options: ThesisOption[] = (theses.ok ? theses.data : [])
    .slice()
    .sort((a, b) => {
      const rank = (status: string) => (status === 'active' || status === 'pending_resolution' ? 0 : 1);
      return rank(a.status) - rank(b.status);
    })
    .map((thesis) => ({
      id: thesis.id,
      label: `${thesis.assetSymbol} · ${thesis.claim.slice(0, 40)}`,
    }));

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-col gap-2">
        <Link href="/trades" className="text-xs text-text-faint hover:text-text">
          ← {UI.trades.title}
        </Link>
        <h1 className="text-xl font-semibold tracking-tight">{UI.trades.newTitle}</h1>
      </header>

      <TradeForm theses={options} />
    </div>
  );
}
