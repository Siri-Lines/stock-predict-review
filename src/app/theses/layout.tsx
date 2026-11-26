import type { ReactNode } from 'react';

import { AppShell } from '@/components/domain/app-shell';

/**
 * Everything under `/theses` requires a session. The guard is in `AppShell`, so
 * adding a route here cannot accidentally skip it.
 */
export default function ThesesLayout({ children }: { children: ReactNode }) {
  return <AppShell>{children}</AppShell>;
}
