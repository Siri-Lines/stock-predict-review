import Link from 'next/link';
import { redirect } from 'next/navigation';

import { getCurrentUser } from '@/lib/auth';
import { APP_NAME } from '@/lib/constants';
import { UI } from '@/lib/i18n/strings';

/**
 * A signed-in visitor has no reason to be here, so they are sent to the journal.
 * A guest gets the one paragraph that explains what the product is, and one way
 * in. Anonymous demo mode arrives in a later stage; until then sign-in is the
 * only door.
 */
export default async function HomePage() {
  const user = await getCurrentUser();
  if (user) redirect('/theses');

  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center gap-8 px-5 py-16">
      <header className="flex flex-col gap-3">
        <h1 className="text-3xl font-semibold tracking-tight">{APP_NAME}</h1>
        <p className="text-sm text-text-muted">{UI.appTagline}</p>
        <p className="max-w-prose text-sm leading-relaxed text-text-muted">
          写下一条能被判定真假的预测，提交后立刻冻结。之后只能追加，不能修改，不能删除。
          结算后按五个维度复盘：判断、时机、仓位、执行、机会。
        </p>
      </header>

      <Link
        href="/login"
        className="w-fit rounded-[var(--radius-input)] bg-accent px-4 py-2 text-sm font-medium text-bg hover:bg-accent-hover"
      >
        {UI.signIn}
      </Link>
    </main>
  );
}
