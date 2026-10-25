# Batch business-contract audit and repair

Read only when auditing or repairing an existing API batch, rather than creating one API.
Read [api-contract-metadata.md](api-contract-metadata.md) for canonical contract fields;
load the Gateway graph schema only when reviewing or changing graph structure.

For existing API batches, inventory only the requested application's paths/IDs first, using
`file_search` or the embedded workspace's file listing. Pass the selected native moduleId together
with query/fileType to limit file_search to that exact module, and keep filters while paging; this
module count does not replace the registered full task scope. Do not read every complete document before
making the first edit. Group independent targets within the actual tool/context limits; read only
the current documents and bound-page/metadata evidence needed for the repair. Save through the
active workspace or external transaction channel, reusing observed save/readback evidence. Finish every
inventoried file; batching is a working method, not a smaller task scope.

Track pending/completed/unresolved paths and concise verified findings in the task list. After
context compaction, resume the first unfinished batch; do not reread completed files or restart the
whole inventory. If exact text is needed for an edit, reread only the current file or relevant line
range, subject to the tool's read-before-edit contract: the embedded `Edit` tool requires a full
`Read` of that file before editing; a range read alone does not satisfy it. Reuse already verified
shared dictionary codes and metadata instead of reloading them for
every API. Avoid holding the entire directory's JSON, repeated Swagger and execution graphs in
context. Preserve IDs, graph behavior, permissions and unrelated `extProps`.

Review `contractAudit` separately from structural `ok`: missing findings do not prove semantic
completeness. In the embedded editor, edit the workspace file first, then pass that batch's `paths`
to artifact tools; do not put full artifact JSON into those tool arguments. External MCP clients
use the advertised `artifacts` schema instead. Follow the actual tool schema for the current host.

Use `api_read_contract_context` and real database metadata for each affected API. Reconcile actual
request reads/validation nodes and page submit payloads with canonical `extProps.params` or
`requestBody.schema`: meaning, type, requiredness, nesting, enum code vs label, dictionary/query
source, verified bounds/units/conditional rules. Describe actual outputs and verified execution
effect. Never fabricate required fields, enum codes, business constraints or read-only effects to
make the audit pass; report unresolved evidence precisely. API documentation and MCP consume the
same canonical metadata; do not maintain a separate Swagger snapshot.

Follow the shared canonical contract. Obsolete object-form parameter descriptions are
evidence to reconcile with actual request reads, not a reason to copy body fields into query
parameters. Do not rewrite unrelated defaults during a metadata-only task.

Include the purpose in `meta.optDesc` and confirmed mock examples in `meta.fakeData` where relevant.
Return a per-file before/after summary with evidence and unresolved items. Apply evidence-supported
changes through the actual save channel; use validation/diff when useful, not as repeated save prerequisites.
For metadata-only changes, the reviewed-field save workflow in [api-contract-workflow.md](api-contract-workflow.md)
is also available; do not replay both save paths for the same edit. Read back saved metadata.
Publishing remains a separate action within the user's authorized scope.
No business writes are needed to audit or enrich descriptions.
The completion list must reflect the read-back descriptions, not intended edits or facts found only
in the script: explicitly check that verified bounds, aliases and conditional rules were saved.
