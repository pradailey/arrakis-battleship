# Lead, Round 6 merge

- **L-3** Special-ready banner never showed after the multiplayer session merge (major, fixed). F25 queued the banner from `useGame`, but F27 moved the battle screen onto `useMatchSession`, which never built the notice, so `e2e/special-ready.spec.ts` failed on `main`. Found by the post-merge e2e run. Fix: `specialReadyForSession` in `src/mp/sessionAdapters.ts` mirrors `specialReadyForMove` for both local and networked sessions, and `useMatchSession` queues it after the move's events. Regression: `src/mp/specialReady.test.ts` and `e2e/special-ready.spec.ts`.
