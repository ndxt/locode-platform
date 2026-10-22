# Saved page/API tests

Use only when the developer requests creating, running or repairing Locode Test Center cases;
reuse an existing explicit agreement. Do not create or execute saved cases by default. Otherwise
use authorized direct API probes, manual page checks or structural validation and record their
actual evidence layers. Test Center unavailability does not block unrelated development.
Preserve agreed or registered checks, existing cases and failed/unknown results; without actual
evidence, keep the affected acceptance unverified rather than removing it or marking it passed.

Discover the current test tools and use their advertised schemas. Read existing target definitions
and cases first; preserve manual cases. API case shapes and execution semantics are in
`skill://locode-api/references/api-test-workflow.md`.

- API coverage: structure, normal request, parameter placement, list/detail result shape,
  negative parameter validation, and authorized write lifecycle with isolated `AI_TEST` cleanup.
- Page coverage: structure, visibility, query/reset, pagination/sorting, modal/drawer, form
  validation/submission, delete confirmation and actual Gateway payload. Behavior cases need
  concrete locators, input values for fill/select/check, and expected data for key assertions.
- Read back saved case IDs and the target version. Inspect any returned `testRun`. For failed
  cases, read the relevant page/API and failure details, repair the affected draft, verify its
  saved version, then use `mcp__locode_test__run_saved_test_cases` for those target IDs only when
  reruns are authorized. Allow at most three repair/rerun rounds, or fewer if the user sets a
  tighter limit. Report unresolved failures and the recovery point explicitly; do not silently
  stop or erase failing cases.
- Run only within task authorization; a saved case can mutate real data. Uncertain writes
  require readback before retry. Do not rerun business operations merely to clear failed cases.
  Static or simulated results do not establish live behavior,
  authorization or cleanup. Keep those evidence levels separate in the plan.
- Preserve the actual test result and current target version in the test service and browser
  execution ledger. When a plan update is assigned, read the current ordinary Markdown file,
  merge a short result/evidence reference, save through the normal document channel and read back.
  Plan-save conflict or failure never reruns a business case merely to rewrite progress. Static
  checks do not provide runtime proof; failed or unobserved layers remain explicit.
