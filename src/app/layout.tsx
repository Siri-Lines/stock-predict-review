import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import { HydrationSignal } from '@/components/domain/hydration-signal';
import { APP_DESCRIPTION, APP_NAME, DEFAULT_LOCALE } from '@/lib/constants';

import './globals.css';

export const metadata: Metadata = {
  title: { default: APP_NAME, template: `%s · ${APP_NAME}` },
  description: APP_DESCRIPTION,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang={DEFAULT_LOCALE}>
      <body>
        <HydrationSignal />
        {children}
      </body>
    </html>
  );
}
