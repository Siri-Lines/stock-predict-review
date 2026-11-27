import type { ReactNode } from 'react';

import { AppShell } from '@/components/domain/app-shell';

/**
 * Everything in the signed-in product. The guard lives in `AppShell`, so adding
 * a route under this group cannot accidentally skip it — and `/login` sits
 * outside the group, which is what makes a redirect loop impossible.
 *
 * A route group rather than a shared parent path: the URLs are `/theses` and
 * `/trades`, not `/app/trades`, because they are the product, not a section of
 * it.
 */
export default function AppLayout({ children }: { children: ReactNode }) {
  return <AppShell>{children}</AppShell>;
}
