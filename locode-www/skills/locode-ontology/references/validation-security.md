# Validation and acceptance

Structural schema validity, semantic references, source freshness, implementation contracts, publish eligibility and business approval are separate checks. Use backend `ontology_validate` and `ontology_drift` for live diagnostics. A tool returning successfully does not mean diagnostics are empty or publication is allowed.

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

Local repository verification uses `locode-platform-core/src/test/scripts/ontology/Run-OntologyTests.ps1` for service-level regression. For an arbitrary `.ontology.json` file, run `scripts/validate-ontology-json.mjs` with the canonical schema returned by `ontology_schema`. This offline check covers the JSON Schema contract; backend `ontology_validate` additionally checks references, semantic graph, source implementations and policies.

Publication requires current draft revisions, authorized review and any current warning confirmation receipt. Do not reuse stale receipts after source/draft changes, invent reviewer identities, or bulk-change inferred to verified. Automated isolated fixtures may simulate review only in their test data.

The current publication route is the ontology editor's Model Review panel in the **bottom panel**.
Keep the ontology file active, use the top layout button **切换控制台** / **Toggle Console**
(or `Ctrl+J` with focus outside an input), then select **校验与发布** / **Validation and publication**.
The canvas **更多操作** / **More actions** menu only offers canvas operations and advanced JSON;
the generic artifact publication center is not this model review route.
Save and verify native synchronization first; run **技术检查** / **Technical check**, resolve blocking
errors, acknowledge the complete draft and enter review comments, then submit the current design
review. After approval, use **发布新版本** / **Publish new version** with the actual warning
acknowledgement. Edits invalidate the current check/review evidence; check the saved content again.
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

Context filtering excludes inaccessible objects, sensitive hidden properties and unconfirmed definitions. Reading a definition grants no permission to read object instances, execute commands, change policy or publish. Do not recover hidden fields from other tools. Report stable diagnostic codes and paths, without tokens, connection credentials or Java stack traces.

Acceptance evidence must distinguish local contract tests, real HTTP/MCP consumption, and a business execution loop. Stage5 database tests use simulated workflow events; a complete approval loop requires actual login, request creation, workflow start, assignment, approval, terminal state and record verification. Preserve postponed items as pending.

For model-to-artifact acceptance, compare requirement sources and selected/reviewed elements with
actual downstream fields/nodes and runtime behavior. A read or model assertion does not prove
adoption or quality; an inferred draft or non-executing fragment is not published or runnable.
Use `skill://locode/references/cross-domain-acceptance.md` for the shared version-bound evidence row.
