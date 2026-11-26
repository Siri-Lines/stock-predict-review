/**
 * Application-wide constants.
 *
 * Every user-visible string will move to `src/lib/i18n/strings.ts` as the UI is
 * built; these two are here because the root layout needs them before any i18n
 * layer exists.
 */

export const APP_NAME = 'Market Mind';

export const APP_DESCRIPTION =
  'A personal investment decision journal: frozen predictions, append-only updates, multidimensional regret.';

/**
 * Interface language, and — through `<html lang>` — the price-move colour
 * convention. `zh` means red = up, green = down (see globals.css). Changing this
 * single value flips both the copy and the colour semantics.
 */
export const DEFAULT_LOCALE = 'zh' as const;

export type Locale = typeof DEFAULT_LOCALE;
