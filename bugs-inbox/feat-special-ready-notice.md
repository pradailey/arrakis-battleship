# Bugs inbox: feat/special-ready-notice (F25)

| ID and title | Found by, how | Symptom | Root cause | Fix | Regression test | Severity / status |
| --- | --- | --- | --- | --- | --- | --- |
| F25-1 Reduced-motion global rule suppressed SpecialReadyBanner static fade | F25, Playwright e2e (`reducedMotion: 'reduce'`) | Under `prefers-reduced-motion: reduce`, `.special-ready-banner` computed `animation-name: none` instead of the static opacity fade `special-ready-fade`. | `src/index.css` applies `*, *::before, *::after { animation: none !important }` under `@media (prefers-reduced-motion: reduce)`, overriding the non-`!important` rule in `SpecialReadyBanner.css`. | `8e855c9` | `e2e/special-ready.spec.ts` "shows on moves 7, 14 (behind worm banner) and 21 (full), never on other moves" | minor / fixed |
