# Validation and acceptance

Ontology is an optional structured requirements-analysis and requirements/implementation-tracking model. The IDE **校验与发布** / **Validation and publication** panel and Agent tools use the same backend rules and report; a tool returning successfully does not mean the report is current, diagnostics are empty, implementation is complete or publication is allowed. Use backend `ontology_validate` and `ontology_drift` for live diagnostics.

Errors concern uninterpretable structure, missing/ambiguous stable identities, explicit internal references and authorization. Warnings describe requirements or implementation differences, changed/missing authorized sources and cross-object policy associations. Missing implementations, missing business keys, unused objects, valid terminal states or lifecycle cycles are not publication errors. Pending inferred elements retain their original provenance; do not bulk-confirm them to make a check pass.

Implementation, risk/confirmation/security, audit and idempotency are optional tracking details.
Unknown implementation kinds, extra clues or incomplete declared bindings produce a consolidated
non-blocking `ONT-IMPL-407` **实现关联待核实 / Implementation association needs verification**
warning at the affected property. It means existing association information needs verification,
not that the action is unimplemented. Pure requirements design with no implementation association
does not produce this warning. Keep the original content;
warnings do not establish a supported binding, runnable operation or authorization. The canonical
Schema's diagnostic annotations govern structural severity, including the offline checker;
do not invent a second list of relaxed paths or suppress all errors. Core structure, stable
identities, explicit internal references and authorized source access retain their protections.

`ONT-SEM-109` identifies the action's target object and the policy's object with business names
and stable IDs. A reasonable cross-object relationship may remain. Explain which business
relationship justifies it and which object's permission the real implementation must check;
do not remove the association or rewrite a shared policy solely to silence this warning.
The model association itself grants neither access nor execution permission.

## Complete a saved draft change

Read the current canonical Schema before generation, save the intended edits, then independently
read the same native file identity and compare its body and revisions. Obtain the shared backend
validation/drift report for that exact saved input. Repair blocking core errors and repeat after
every correction. Include unresolved tracking warnings with their codes/paths and the evidence
still needed in the delivery. Saving, a schema read or an empty stale report cannot complete this
loop. Do not discard existing associations to obtain an empty report.

For an IDE repair, use a diagnostic's **定位** / **Locate** to open the corresponding inspector
property. The **实现追踪（可选）** section provides **implementation 属性 JSON** for direct
editing; other complex diagnostic properties also have a local JSON editor. Choose **应用修改**
or **取消**, then **保存当前文件** to persist an applied edit. Preserve unrelated fields and
associations, reopen/read back the saved content and rerun the check. **移除实现追踪** is only
for an explicitly intended removal, never a way to silence a warning. A red highlight or an
unapplied edit is not a repair receipt; a tracking warning can remain legitimately pending when
no verified replacement is available.

In embedded ShenBi, specialized tool discovery starts again for each new user run. A name in
conversation history, a Skill or model prose is not evidence that its definition is available now.
When live diagnostics are needed and their tools are absent, request the exact names together:

```json
{
  "query": "Validate the saved ontology draft and detect implementation drift",
  "names": ["mcp__locode_ontology__validate", "mcp__locode_ontology__drift"]
}
```

Use `ToolSearch` for that request, confirm the returned activated/available names, then call those
tools with the real applicationId and moduleId. A broad query may activate only part of the catalog;
refine it or supply exact names when the needed operation is missing. `mcp__locode_ontology__schema`
only reads JSON Schema and cannot substitute for live draft validation, drift checks or publication.
Do not repeat schema reads while claiming to validate the document. If exact discovery reports a
required tool unavailable, report that capability boundary instead of inventing or retrying a
different operation.

Local repository verification uses `locode-platform-core/src/test/scripts/ontology/Run-OntologyTests.ps1` for service-level regression. For an arbitrary `.ontology.json` file, run `scripts/validate-ontology-json.mjs` with the canonical schema returned by `ontology_schema`. This offline check covers the JSON Schema contract only and preserves annotated review warnings without a failing exit code; backend `ontology_validate` additionally checks internal identities/references, authorized source boundaries and declared implementation contracts. Read its report metadata and `diagnostics` together; do not parse it as an old bare diagnostic array. Compare results only for the same actual input hash, rules version and file/module scope. The IDE checks the current file's editing content plus other ontology files' saved content; saved-module tools check their reported saved input. A failed or stale report is not an empty successful check.

Publication requires current saved draft revisions and authorized design review. Only error diagnostics block publication; warnings do not require a second confirmation receipt. Do not reuse stale receipts after source/draft changes, invent reviewer identities, or bulk-change inferred to verified. Automated isolated fixtures may simulate review only in their test data.

The current publication route is the ontology editor's Model Review panel in the **bottom panel**.
Keep the ontology file active, use the top layout button **切换控制台** / **Toggle Console**
(or `Ctrl+J` with focus outside an input), then select **校验与发布** / **Validation and publication**.
The canvas **更多操作** / **More actions** menu only offers canvas operations and advanced JSON;
the generic artifact publication center is not this model review route.
Save and verify native synchronization first; run **技术检查** / **Technical check**, resolve blocking
errors, acknowledge the complete draft and enter review comments, then submit the current design
review. After approval, use **发布新版本** / **Publish new version**. Review relevant warnings as
analysis/tracking information; warnings require no separate confirmation request.
Edits invalidate the current check/review evidence; check the saved content again.
That native module
operation creates the immutable ontology version; saving its document does not publish it.
Neither Browser nor stdio currently exposes a native ontology publication tool.
`mcp__locode_artifact__publish` accepts saved API/page/mobile/flow drafts only. Never label an
ontology document ID as `api`, `flow` or another supported type, and do not invent a fallback publish
call. If the required capability is unavailable, record awaiting developer publication/blocked
and stop those publication attempts. Independent work can continue under the actual plan.

Keep a task requiring a published model incomplete until its native published identity/version
is observed. Design approval or supported reviewed-draft generation does not fulfill that task;
do not silently replace a publication prerequisite with draft readiness.

Context filtering excludes inaccessible objects, sensitive hidden properties and unconfirmed definitions. A cross-object policy warning does not relax that filtering or make the action discoverable. Reading a definition grants no permission to read object instances, execute commands, change policy or publish. Do not recover hidden fields from other tools. Report stable diagnostic codes and paths, without tokens, connection credentials or Java stack traces.

Acceptance evidence must distinguish local contract tests, real HTTP/MCP consumption, and a business execution loop. Stage5 database tests use simulated workflow events; a complete approval loop requires actual login, request creation, workflow start, assignment, approval, terminal state and record verification. Preserve postponed items as pending.

For model-to-artifact acceptance, compare requirement sources and selected/reviewed elements with
actual downstream fields/nodes and runtime behavior. A read or model assertion does not prove
adoption or quality; an inferred draft or non-executing fragment is not published or runnable.
Use `skill://locode/references/cross-domain-acceptance.md` for the shared version-bound evidence row.
