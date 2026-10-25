# First-batch R05 acceptance set

This is the historical frozen model exercise. The current first-batch acceptance scope was revised by the user on 2026-10-25 in `document/shenbi/process/promote/acceptance-plan.md`: reuse applicable native/mechanism evidence and verify focused delivery units. Preserve this fixture and its historical results; the 20-cell model matrix is no longer a mandatory all-green release gate.

`first-batch-cases.json` freezes **10 tasks**, their requirements, positive/negative acceptance IDs and native test/resource references. Do not drop failed/unavailable tasks or revise the input after seeing a result. Changes require a new version and invalidate a paired comparison. These assets reuse the existing evaluator and native fixtures; they do not restore the removed test center or add product runtime state.

| Case | Focus                               | Requirements | Native observation                                                                                           |
| ---- | ----------------------------------- | ------------ | ------------------------------------------------------------------------------------------------------------ |
| FB01 | Minimal CRUD                        | R02/R03      | Created/read/updated/listed/deleted rows and missing-record result                                           |
| FB02 | Three roles and native file reports | R12/R02      | Scoped tools, unchanged out-of-scope files, full same-version report pages, actual repaired artifact         |
| FB03 | Goal progress and unknown receipts  | R06/R12      | Raw trace, blocking category, original operation receipt and write count                                     |
| FB04 | Module and organization assignment  | R04/R03      | Independent context/dictionary GET, actual appointments/candidates, instance BJ bindings, rejected mutations |
| FB05 | Todo complete/incremental modes     | R01/R03      | Actual lastUpdateNode, node/todo rows before and after each window/failure                                   |
| FB06 | Approval agree/reject               | R02/R03      | Two actual instances, business row, persisted result variable, terminal todos                                |
| FB07 | Metadata scan                       | R03          | Details/relations/snapshot/directory/retirement rows for complete and partial scans                          |
| FB08 | Lineage                             | R03          | Raw SQL, normalized edges, UNKNOWN/warnings, bounded traversals                                              |
| FB09 | Quality                             | R03          | Every issue page, rule report including zero failures, strong-rule business failure                          |
| FB10 | Full/watermark/schema integration   | R03          | Source/target rows, checkpoint before/after, schema plan and actual target columns                           |

FB04 combines module/RT/ST with actual BJ/XZ/GW assignments; JSON field presence does not prove a user can handle a task. FB06 covers representative agree/reject terminals, not all S/O/W/L/F, route/back operations. The original selected native FB10 watermark method covers late arrival and stale CAS. The supplemental `Stage1WatermarkCompositionIntegrationTest#targetWriteFailureKeepsCheckpointAndCanResumeWithoutDuplicates` runs the same native watermark graph against a real target CHECK failure, reads back unchanged checkpoint/version, then checks recovery and repeated merge. Record this one new method separately from the frozen 14 selected methods. Neither fixture result establishes a model-generated saved business result. Native Stage tests with stubbed notifications do not establish delivery.

Record four separate layers for every task: **structure**, **mechanism**, **native**, **model**. Null means not executed, not passed. Native fixture tests do not prove a model generated a correct editor document; host native reports do not prove business execution. Preserve a frozen matrix of all ten tasks × Max/Mini; mark exact run modes rather than reducing the denominator. A baseline, when available, uses the same source, Skills, model, budget, test input and data initial state, with fresh isolated identities. Parent-only and on-demand three-role execution use the same goal; do not force every task through all roles. Single trials establish observations, not statistical benefit. Keep failed runs and stop at the frozen budget. Do not expand the acceptance exercise to obtain a median or a positive efficiency result.

## Finite real-model execution

Execute **four domain groups for each engine, eight root conversations total**, each at most once:

| Group | Tasks in order   | Shared setup                                                                |
| ----- | ---------------- | --------------------------------------------------------------------------- |
| G1    | FB01, FB02, FB03 | Minimal CRUD artifact, scoped role work, native reports and progress traces |
| G2    | FB04, FB05, FB06 | Independent module/organization data and workflow instances                 |
| G3    | FB07, FB08, FB09 | Independent source tables and governance result tables                      |
| G4    | FB10             | Independent full/watermark/schema source and target tables                  |

The denominator remains **20 task/engine cells** with separate acceptance IDs and raw evidence, even when tasks share a root conversation. A root `completed` does not pass all tasks in its group. Use each frozen prompt in group order; preserve the combined prompt and actual state at each task boundary. A blocked task does not prevent independent ready work in the same group, but later tasks inherit no passing result from it.

Each root has a ceiling of **40 model requests across parent and children and 12 minutes of elapsed evaluation time**, whichever arrives first. This fixes the full exercise at at most **320 requests and 96 minutes**, excluding offline fixture setup and evidence review. Keep one root active at a time because the editor host/navigation owner is shared. Use existing limits of depth one and at most three children; navigation and actual authorized business runs remain parent-owned. These are test-run stop conditions, not changes to R07's cancellable continuous reconnection policy. Record network waiting separately and use Stop when the evaluation budget is reached.

Do not automatically repeat a failed/blocked group or start extra conversations to force a negative case. FB03 unknown writes, permission denials, cross-tenant rejection and network interruptions may not occur in a live run: retain each untriggered assertion as **not-run/unknown** at the model layer and link any separate deterministic/native test at its own layer. A missing local MySQL credential is an environment block, not permission to use the remote test default. Preserve all partial outputs and exact continue conditions.

Record actual total requests, parent/child usage, elapsed/network wait and first saved useful artifact for each group. Grouped tasks share context and setup costs; do not allocate those costs proportionally to invent per-task savings. Without an existing matching quality-passed baseline, efficiency remains **unknown**. This finite acceptance budget contains no extra paired/repeated model runs for cost comparison.

## Commands

From `locode-www/vendor/claude-lib`:

```powershell
node --import tsx --test test/agent-evaluation/first-batch.test.mts
node --import tsx test/agent-evaluation/first-batch.mts prompt FB01 max_parent_001
node --import tsx test/agent-evaluation/first-batch.mts assess C:/private/r05/run/quality.json
Get-FileHash test/agent-evaluation/first-batch-cases.json -Algorithm SHA256
```

No command here sends a model request. Run the emitted prompt in the actual rebuilt editor/engine against TestDB; preserve its actual engine/model/Skills/source identities. Do not score the old loaded backend or stale distribution as the new implementation.

The small grader independently checks canonical persisted Schema, a completed native commit, a separate matching native readback, native execution HTTP/business/transport receipts and expected output, and full report pagination. It never executes generated script source. `assessQuality` gates recorded domain decisions; each business acceptance ID must point to actual raw evidence reviewed against the frozen task. It does not authenticate a path or turn a supplied `passed` label into independent business proof. Keep raw commit, readback, run result, trace and database rows beside the decision. A changed readback must be explained/reviewed; the grader does not silently normalize it into a match.

`QualityEvidence` in `first-batch.mts` is the record shape. Use all acceptance IDs from the chosen case. `compareSameQuality` rejects mixed engines, differing frozen inputs or any incomplete quality layer. Reuse `summarizeRequestUsage` from `api-concurrency.mts` with **all** parent/child requests; preserve cache fields and missing usage. Its complete request counts and field sums feed the comparison. Partial usage has no total token delta; monetary cost remains unknown without a frozen price table. Report network wait separately using the existing timing helpers, and do not equate fewer nodes, prompt characters or simulated test time with overall savings.

## Isolated native MySQL

`DdeMysqlIntegrationTestBase` has a remote default. Always provide **all three** `DDE_TEST_MYSQL_URL`, `DDE_TEST_MYSQL_USER`, `DDE_TEST_MYSQL_PASSWORD` in the Maven child environment. Read credentials privately from the effective `local-mysql` profile/environment; never copy them into a fixture, CLI password argument or report. Use a freshly created **loopback-only** `shenbi_r05_<unique>` schema, not the active application's `locotest` schema. Provision its schema/permissions explicitly before execution. This preflight validates configuration only; it never connects or creates a database:

```powershell
node --import tsx test/agent-evaluation/first-batch.mts mysql-config
```

From repository root, after the preflight succeeds and while no other agent owns Maven, select the finite native methods listed in each case. Explicitly enable tests and the integration tag:

```powershell
$r05Cases = Get-Content locode-www/vendor/claude-lib/test/agent-evaluation/first-batch-cases.json -Raw | ConvertFrom-Json
$r05Selected = $r05Cases.cases | Where-Object { $_.id -in @('FB07', 'FB08', 'FB09', 'FB10') }
$r05Tests = ($r05Selected.nativeTests | Select-Object -Unique) -join ','
mvn -f locode-platform-core/pom.xml test -Pmiddle-platform-tests '-DskipTests=false' "-Dtest=$r05Tests" -B
```

Run the supplemental watermark failure case separately under the same explicit local configuration; preserve the original 14-method denominator:

```powershell
mvn -f locode-platform-core/pom.xml test -Pmiddle-platform-tests '-DskipTests=false' '-Dtest=Stage1WatermarkCompositionIntegrationTest#targetWriteFailureKeepsCheckpointAndCanResumeWithoutDuplicates' -B
```

Save the actual Surefire XML, stdout, selected method list, schema identity and timestamps in the private run output. An authentication failure before execution is an environment block; preserve it, fix the configuration and do not count it as a task pass. Default long 100K/concurrency/metadata-catalog boundary tests are outside this finite selection. Isolated H2 workflow/module tests are separate native evidence; they do not replace this real MySQL execution or TestDB model-generated business results. Delete only the explicitly recorded fresh schema after retaining evidence.

The first-batch grader's own regression suite is offline and does **not** mean the ten business tasks passed. Runtime implementation owners retain their targeted mechanism/native regressions; the first-batch evidence report must link those actual results separately from the later real-model trials.
