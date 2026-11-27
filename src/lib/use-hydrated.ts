'use client';

import { useSyncExternalStore } from 'react';

/**
 * True only after React has hydrated this tree.
 *
 * Server-rendered markup looks interactive before the handlers are attached. A
 * click in that window is handled by the browser, not by React, and a form with
 * no action falls back to a GET that discards everything typed. The window is
 * short, but "short" is not "never" — it is what the end-to-end test hit.
 *
 * `useSyncExternalStore` rather than `useState` + `useEffect`: React resolves the
 * hydration render with the server snapshot (`false`) and then re-renders with
 * the client one (`true`), so there is no state to set from an effect, no
 * cascading render, and no hydration warning. The subscribe function is a no-op
 * because the value never changes after mount.
 */
const subscribe = () => () => {};
const getClientSnapshot = () => true;
const getServerSnapshot = () => false;

export function useHydrated(): boolean {
  return useSyncExternalStore(subscribe, getClientSnapshot, getServerSnapshot);
}
