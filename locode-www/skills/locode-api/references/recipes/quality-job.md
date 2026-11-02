# Paged data quality job

Read for a requested data-quality scan, report or strong-rule failure. Compose registered nodes;
there is no independent `qualityJob`, `assert` or `ruleSetEvaluate` node.

Resolve the application's actual rule definitions, target query, issue/report tables, run identity
and strong-versus-alert-only policy. These are application contracts; do not invent rule codes,
business thresholds or receivers in a platform prompt.

## Evaluate all intended pages

Use bounded [sql-query](../nodes/gateway-database/sql-query.md) pages in stable order. Exhaust the
confirmed target scope with explicit page/row/time bounds; a loop over one page does not fetch
later pages automatically. For profile statistics, read [stat](../nodes/gateway-data-proc/stat.md)
usage only when required.

Load runtime rules through the actual [check](../nodes/gateway-data-proc/check.md) contract and
map its failure rows without confusing them with the original source rows. A check failure is
data; it does not itself stop the API or mark a JobRun failed.

## Separate evidence, report and failure

- Persist failure **issues** with stable run/rule/row keys and safe locator/message fields.
  Preserve the current page identity so replay does not create duplicate issues.
- Build a separate per-rule **report** including zero-failure rules. Accumulate totals over all
  pages; do not replace the complete run's totals with the last page or count a replay twice.
- Optional notification uses the actual [notice](../nodes/gateway-system/notice.md) contract.
  A notification is not a failure gate, and a stubbed notification does not prove delivery.
- When confirmed strong rules fail, persist the required report/evidence and then end with the
  actual [end](../nodes/gateway-endpoints/end.md) error result. This is the editor contract for
  backend `results:error`; it propagates failure to JobRun/downstream dependency semantics.
  Alert-only rules can return their report without that failure policy.

Keep SQL writes, transaction scope and report-before-failure ordering consistent with the chosen
components. Do not promise that raising an error preserves uncommitted evidence; verify the actual
transaction boundary. Required quality checks and error gates are business logic, not redundant
request-validation wrappers.

## Verify

Include a zero-failure rule, mixed strong/alert rules, at least two pages, replay of one page,
an explicit resource bound and a strong-rule failure. Compare issue keys, complete per-rule totals,
the actual JobRun terminal result and downstream behavior. A green editor report or successful
notification call is not proof that the job failed or the downstream task was blocked.
