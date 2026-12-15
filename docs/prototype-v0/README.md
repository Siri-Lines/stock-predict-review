# v0 prototype — "Mirror"

A single HTML file, written on 2026-11-26, before this repository existed. It is
kept for provenance, not for use: nothing here is built, imported or maintained,
and it is not a preview of the current app.

Open `index.html` in a browser. No build step, no dependencies, no network — the
whole product fits in one file with inline CSS and a little vanilla JavaScript.

## What carried over

The product thesis, which has not changed: a journal of falsifiable predictions,
each one with a probability **frozen before the outcome is known**, and the
verdict scored separately from the money. Calibration is the point of the product
rather than a vanity chart, and every figure is set in a monospace face so digits
line up in a column.

Two visual decisions also survived: the mainland convention of red for up and
green for down, and an accent colour held deliberately apart from the signal
colours so that "this is interactive" never reads as "this went up".

## What the real build changed, and why

**The calibration curve is gone.** v0 drew a fitted line through the deciles —
5 points per bucket at best. The current page prints every bucket with its own
`n`, marks any bucket below 5 as 样本不足, and draws no line at all. A curve
through five observations asserts a shape the data cannot support, and a line is
very good at looking like evidence.

**The overconfidence index is gone.** v0 reported a single number, "过度自信指数
（70–90 档缺口）". The current page shows the gap for each bucket and stops there:
telling someone they are overconfident is a claim about a person, and a handful of
settled theses is not enough to make it. `tests/e2e/analysis.spec.ts` fails if
those words ever appear on the page.

**The animation is gone.** v0's spec asked for count-up numbers, SVG paths drawn
with `stroke-dashoffset`, 3D card flips and staggered fade-ins. The current build
has none. A number that animates is a number you cannot read at a glance, and a
score that counts up invites watching it instead of asking whether the sample
supports it.

**The record became immutable.** v0 kept state in a JavaScript object, so the
"frozen" probability was frozen only by convention. The current version is a
Postgres append-only ledger: theses cannot be updated or deleted at all, and the
only way to change anything is to append an event through a `SECURITY DEFINER`
function. That is what makes the promise enforceable rather than a label.

**Two states did not exist yet.** Early settlement and cancellation were not in
v0. Cancelling is now the one action in the app with an incentive attached — it
removes a thesis from the accuracy statistics — which is why the reason is
mandatory and the analysis page is obliged to show the cancelled count
(design-notes §8).

**The name came back**: the Stage 1 scaffold was briefly called Market Mind; the
product is Mirror again, matching `package.json`, `APP_NAME` and the title this
prototype was built under.

## Files

- `index.html` — the prototype itself, unmodified apart from one fix: the gauge
  needle rotated the wrong way (a CSS `rotate()` sign), so it pointed below the
  baseline under a half-filled arc. It now turns into the arc.
- `2026-11-26-note.md` — the design note written the day it was built, verbatim.
  It records what was believed before any of it had been tested, which is exactly
  why it is worth keeping next to the code that later disagreed with it: the
  first version of a thesis is evidence about the person who wrote it.
