---
name: update-goldens
description: Use when pipeline golden tests fail after an intended change, when files under pipelines/tests/fixtures/expected need regenerating, or when seed/cities.json, a pipeline stage, a bundle model or pipelines/config changes the expected output or its counts.
---

# Update the pipeline goldens

`UPDATE_GOLDEN=1` rewrites the generated files only. The same numbers are also typed by hand into pipeline, API and web tests, and those go stale silently until CI.

## Steps

1. **Regenerate**, in `pipelines/`. Each file writes its own goldens, so they can run together:

   ```bash
   for t in golden stay_golden bundle covers contract; do
     UPDATE_GOLDEN=1 uv run pytest "tests/test_$t.py" &
   done; wait
   ```

   Each run reports 1 skipped: that is the test that rewrote its files.

   If anything in `seed/` changed, also run `node scripts/home-airports.mjs` from the repo root. It rebuilds `apps/web/public/data/home-airports.json`, which a web unit test compares with the seed.

2. **Read the diff**, from the repo root: `git diff -- pipelines/tests/fixtures/expected apps/web/public/data`. Explain every changed value by the change you made. If you can't explain one, it is a regression: stop and fix the code, not the golden.

3. **Find the hand-written copies.** For each old value in the diff, search from the repo root. For example, when 208 cities became 209:

   ```bash
   grep -rnwE "208|206" --include="*.py" --include="*.ts" --include="*.tsx" pipelines/tests apps/api/test apps/web/e2e apps/web/src packages/*/test
   ```

   Search for every old number, including ones worked out from others (206 is 208 less the 2 cities with Airbnb data). Change only the matches that mean the same thing.

4. **Run the readers** without `UPDATE_GOLDEN`:

   | Where | Command |
   |---|---|
   | `pipelines/` | `uv run pytest` |
   | root | `pnpm test` (contracts reads the bundles and `contract.json`) |
   | root | `pnpm --filter @gadaboo/api exec vitest run test/stay-unit.test.ts` (no database needed) |
   | root | `pnpm test:integration` (needs `pnpm db:up`) |
   | root | `pnpm test:e2e stays` (needs `pnpm db:up`) |

   If `contract.json` changed, the contracts test names the zod schema in `packages/contracts/src` to change with it.

5. **Report** the values that changed and why, the hand-written tests you updated, and any reader you could not run.

## Not a golden problem

Errors saying DuckDB's `icu` extension could not be loaded mean the machine can't download it. They show up in `test_stage.py` and `enrich/test_run.py`, with or without your change; the other results still count.
