import { OUTCOME_GLYPH, UI } from '@/lib/i18n/strings';

/**
 * A verdict, rendered once and consistently.
 *
 * Deliberately colourless. An earlier version coloured 命题为真 green and
 * 命题为假 red, which is the wrong signal twice over: a verdict is a fact about
 * the world rather than a gain or a loss, and in a Chinese finance UI green reads
 * as 跌 — so a claim that came true looked like a loss. The glyph carries the
 * distinction, the words carry the meaning, and neither depends on hue.
 *
 * The glyph is hidden from assistive technology because the adjacent words
 * already say it; announcing "check mark 命题为真" is noise.
 */
export function OutcomeMark({ outcome }: { outcome: boolean }) {
  return (
    <span className="inline-flex items-baseline gap-1.5 text-text">
      <span aria-hidden="true" className="text-text-muted">
        {outcome ? OUTCOME_GLYPH.true : OUTCOME_GLYPH.false}
      </span>
      <span>{outcome ? UI.detail.outcomeTrue : UI.detail.outcomeFalse}</span>
    </span>
  );
}
