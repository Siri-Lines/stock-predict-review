'use client';

import { useEffect } from 'react';

/**
 * Marks the document once React has taken over.
 *
 * Server-rendered HTML is interactive-looking before it is interactive: a click
 * on a submit button in that window runs the browser's default form submission
 * instead of the handler, which for this app means a naked GET that discards
 * everything the visitor typed. The window is short but it is real, and it is
 * exactly what the end-to-end test hit.
 *
 * An attribute on `<html>` is the smallest honest signal. It costs one effect,
 * it is set with a DOM write rather than state (so it cannot cascade a render),
 * and it is also the hook a future stylesheet would use to suppress transitions
 * during the first paint. The e2e suite waits for it — see
 * `waitForHydration()` in tests/e2e/smoke.spec.ts.
 */
export function HydrationSignal() {
  useEffect(() => {
    document.documentElement.setAttribute('data-hydrated', 'true');
  }, []);

  return null;
}
