# Saved page/API tests

Use only when creating, running or repairing Locode Test Center cases. Discover the current
test tools and use their advertised schemas. Read existing target definitions and cases first;
preserve manual cases. API case shapes and execution semantics are in
`skill://locode-api/references/api-test-workflow.md`.

- API coverage: structure, normal request, parameter placement, list/detail result shape,
  negative parameter validation, and authorized write lifecycle with isolated `AI_TEST` cleanup.
- Page coverage: structure, visibility, query/reset, pagination/sorting, modal/drawer, form
  validation/submission, delete confirmation and actual Gateway payload. Behavior cases need
  concrete locators, input values for fill/select/check, and expected data for key assertions.
- Read back saved case IDs and the target version. Inspect any returned `testRun`. For failed
  cases, read the relevant page/API and failure details, repair the affected draft, verify its
  saved version, then use `mcp__locode_test__run_saved_test_cases` for those target IDs. Allow at
  most three repair/rerun rounds, or fewer if the user sets a tighter limit. Report unresolved
  failures and the recovery point explicitly; do not silently stop or erase failing cases.
- Run only within task authorization; a saved case can mutate real data. Uncertain writes
  require readback before retry. Static or simulated results do not establish live behavior,
  authorization or cleanup. Keep those evidence levels separate in the plan.
- To return results to a shared plan, use its exact `progress_read` baseline as `acceptancePlan`.
  A newly initialized plan needs genuine saved/static target, requirement-source and dependency
  verification first. Use `mcp__locode_progress__review`, inspect its exact closure, then
  `mcp__locode_progress__verify` with the returned reviewed baselines; review and explicitly
  commit its stage. These tools cannot run cases or provide runtime proof. Then reread the plan
  and run the selected saved cases once with `acceptancePlan`; review any returned progressStage
  before committing it. Missing proof preserves the actual test result as unverified; repeating
  a business run cannot repair a stale plan binding. Full requirements and unresolved layers stay.
