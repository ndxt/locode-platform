# Locode MCP

Project Git tools reuse the native `/app/git` and `/app/version` services. Public wire names are
`project_version_read`, `project_version_save`, `project_version_publish`, `file_version_read`,
`file_version_create`, and `file_version_restore`; the registry maps their internal names.
Project save/publish preview the frozen content with just `applicationId`. Execute with
`confirmWrite:true` and include the unchanged plan fields, stable `idempotencyKey` and optional
`note` in `command`. Release confirmation also requires `command.versionLabel`.
Project save captures all server-saved drafts;
project publication archives existing publication sources without invoking domain publishers.
Read the original operation after an uncertain response; do not allocate a new key to replay it.

`file_version_read` takes `view`, native `kind` and `sourceId`. Set `view` to `history`, `current`
or `content`. For `content`, include the full 40-character `commitId`. `file_version_create`
previews the current saved object and project status. Confirm with `confirmWrite:true`, the
preview's `status.generation` as `expectedGeneration`, and a stable `idempotencyKey`. The preview
does not freeze a content revision. Execution reads the saved object at that generation, so finish
`artifact_commit` first to include an external edit.

`file_version_restore` takes `kind`, `sourceId` and `commitId`. It returns an ordinary artifact
stage preserving the current target identity. A later `artifact_commit` saves that draft. Supported
targets are PageSchema, mobile, API, flow, requirement, plan, tableDesign, ontology and ontoCandidate.
React TSX is outside the restore scope.
Staging restoration does not write the database, create a Git commit, publish, or restore the whole
project. Configuration writes, Git tokens, manual synchronization and arbitrary Git commands are
not exposed by this tool group. Tool schemas remain the authority for fields and supported types.

`mcp__locode_db__stage_design_document` stages the first native ER document only after a complete
current-application native inventory has zero active `tableDesign` documents. Supply an actual
`moduleId`, `name`, optional workspace `path`, and `expectedNoDesignDocuments:true`. The tool stages
an empty V2 design with independent empty `resources` and `tables`; it does not select a database,
create tables, execute DDL, publish, or save a document. The root agent uses the normal reviewed
`artifact_commit` permission channel. Commit locks the application/workspace, checks the exact
discovery revision and all native active design documents, writes the original UUID/module identity,
then independently reads back that identity and complete content before reporting completion.

The durable first-design create slot is an index to the original artifact stage, never a second
execution ledger or a committable stage. A native application/tenant/user fingerprint lets the same
authenticated owner recover across token refresh while keeping other owners isolated. Undispatched
or uncertain intent reuses the original stage; changed intent is rejected. Unknown outcomes read
only the original receipt. Slot and original stage evidence survive ordinary cleanup. A definite
rejection, or a completed document later deleted with fresh native zero-candidate discovery, may
produce a newly reviewed stage without overwriting the original. Browser persistence failures or
missing cross-tab locks fail closed for these protected keys, while other stage behavior is unchanged.
The selected database resource and selected ER document remain independent; a multi-resource document
does not select a default database. Host selection checks run again after write permission and writer
lease acquisition, before native dispatch; receipt-only recovery keeps its original identity.

Embedded discovery uses the host-only `readNativeDesignDocuments()` service method: one fresh native
application document-list request with identity/application/deletion/duplicate validation. It returns
all active `tableDesign` summaries without resource, module or format filtering. Local VFS placeholders
and editor UI merged file lists cannot supply native document IDs or establish zero candidates.
Database resource discovery also reads every native page with a fixed database-only query; malformed
identities, duplicate/partial pages or changing totals fail instead of becoming a unique candidate.

For draft column saves, copy `expectedFingerprint` only from `db_read_context`'s
`tableContext.draftFingerprint`, paired with its complete native draft columns. The model-facing
projection omits `rawTable.draftFingerprint`: catalog rows may omit lazy draft content, so that
computed value is not a valid editing baseline. Internal raw reads and stale-save rejection remain.

The managed HTTP API writer receives start/end scaffolding from its internal compiler after
complete work-order/native-context validation. Its actual target binding, scope, generation,
dependency versions and write CAS remain separate; business nodes, edges and output remain pending.
Ordinary API creation and edits use the existing workspace/artifact authoring tools and exact node
contracts at `skill://locode-api/references/nodes/index.md`. Non-HTTP task types such as shared
submodule `S` use their native document metadata rather than a fabricated HTTP method.

Development plans are ordinary editable Markdown documents (`docType: plan`). Use the
existing file read/write, artifact stage/commit and native CAS operations. Planning does not
bind a session, allocate machine checks, execute tasks, or project progress automatically.
Developers choose the tasks ShenBi should execute and when to update the plan. Test, publication
and approval operations return their actual native results independently of the plan. Host-only
acceptance uses the existing task ledger and fresh resource readback, never Markdown claims.

For retained uncertain writes, `artifact_resolve_uncertain` reads the original outcome. Under
explicit repair authorization, `confirmResolve:true` can prove and fence one unpublished new API
or one existing Markdown plan update with its original request identity. It never
replays the original commit or changes the plan. The server must retain a complete receipt/history
window; unsupported requests or mismatched proof remain unresolved. A lost resolver response allows only
original receipt reads. Defer an unresolved file's write and continue independent work; deleting
storage or changing a stage flag is not a recovery action.

Missing native drafts fail readback instead of becoming ID-only documents; a diff with an unavailable baseline reports `changed: null`.

Confirmed API/page/mobile/react-page/flow publication and DB publication may provide only the `published`
layer through actual native status/readback and DB attempt identities. Save/static validation cannot
provide runtime or published proof. Approval business dual
terminal acceptance has no independently readable native terminal contract wired to these tools;
it remains unavailable, even when its workflow definition publishes successfully. Stored plan
receipts are historical records after restoration and never a fresh acceptance claim.

`mcp__locode_permission__read_context` discovers application roles, modules, API targets and
existing data-scope codes, with an optional complete role/application M/A snapshot and fingerprint.
Roles come from the native application catalog, not the tenant-wide directory: current-application
business roles, unbound current-tenant general roles and actual system public/anonymous roles.
Native application records and the authenticated user's development authority determine access;
a PAT is not bound to the application selected by its client. Native atomic writes validate role
eligibility again under the role lock and reject data scopes owned by another application.
`mcp__locode_permission__stage` reviews explicit selected grants/revocations without a backend write.
API scope is required explicitly: native null/empty disables filtering, `all` is unrestricted,
and named codes must belong to the application. Menu permissions carry no scope.
`mcp__locode_permission__commit` uses the native atomic fingerprint and project-generation contract,
preserves unselected grants, and independently rereads the complete snapshot. Both transports share
this service; embedded commits use the runtime permission channel. Unknown writes retain their
original stage beyond expiry and retry only reads. Readback checks the original generation before
and after observing permissions; reset/import cannot turn equal new-epoch grants into old success.
An explicit rejection requires a newly reviewed plan. Permission readback proves grant persistence,
not published business authorization or an end-to-end role acceptance test.

`menu_list` reads the native editable-module snapshot and opaque fingerprint, including hidden
`O` modules. Menu staging freezes that content and generation; commit sends one atomic CAS batch
to `/app/module/menu/{applicationId}` and independently reads it back. Same-generation content
changes reject stale previews. An unknown write receipt retains its stage and permits only reads,
never another mutation. Unselected module configuration is preserved; internal `C` and application
entry `A` modules are excluded. Menu commits neither create hidden permission APIs nor grant roles.

The pure `mcp__locode_flow__build_approval_fragment` tool constructs the same ordinary
S/O/W/L/F approval fragment as the workflow editor macro. Browser and stdio expose the same
name and input: `mode`, `nodeCode`, optional `param`/`reject`, actual
`approveProperties`/`expansionProperties` and `position`. It returns canonical nodes/edges
and result-variable/branch information. It has no application lookup, assignment, save or
publication effect; callers connect the fragment to their business workflow.

Saved workflow drafts now use `artifact_publish` with `docType: "flow"`, the same read-only
preview, reviewed-digest confirmation and independent readback contract as API/page/mobile.
Native publication locks the draft and rejects stale digests. Runtime-generated IDs are normalized
only for semantic comparison; role/page/condition/topology changes remain visible. A runnable
published version is required for observed publication. Business dual terminal acceptance is separate.

Page/mobile/API/flow definition checks use the single schema `validateDocument` implementation.
Validation and stage responses carry its unchanged issues in `diagnostics`, grouped by artifact
index. These are reminders: their level and count never reject staging, committing or publishing.
Publication keeps its reviewed native digest, identity and independent operation status checks;
it does not scan cross-file references or run a second definition checker.

Locode MCP exposes live Locode backend context, artifact IO and ontology-based draft generation to
external agents. The agent chooses and assembles artifacts using the `locode`, `locode-page`,
`locode-api`, and `locode-flow` skills, then uses these tools for context, validation, staging, and
confirmed atomic workspace draft commits. Publishing is a separate explicit operation.

Page, mobile and React page stages retain the reviewed artifact `moduleId` in the native
PageDraft payload, alongside API and flow ownership. The module travels in the persisted
workspace prepared request; commit does not recalculate it from a path or later caller edits.
An uncertain commit retains that same request and reads its original operation receipt.

The internal host method `recoverArtifactStageReceipt` recovers an already-dispatched artifact
stage by reading its original workspace operation only, under the original stage lease and owner.
It supports existing Markdown plan updates independently of the narrower API absence resolver below.
A matching application/operation/transaction/generation, advanced revision and native receipt nodes
must acknowledge every frozen artifact identity/type before local completion. Unknown, mismatched,
forbidden or failed reads retain the original request and pending marker; this method never sends a
commit, resolver or status-notification POST. An undispatched stage is rejected atomically.
This host method is not registered as a model tool and does not authorize restaging an unknown write.

`artifact_resolve_uncertain` is a separate recovery operation for an already-dispatched,
uncertain stage containing one new, unpublished API or one existing Markdown plan update.
Other scopes, including existing API updates, are rejected before the original outcome GET,
even with the default read-only option. Inspect the same retained stage and operation first.
Only a confirmed `workspaceCommitPending:true` stage uses `artifact_commit` to read its
original receipt without another commit POST; committing an undispatched stage is a write.
For supported scopes, the default reads the original native operation outcome only.
`confirmResolve:true` can ask the native transaction resolver to prove
non-commit and fence that operation permanently; it sends the exact retained request JSON and
original generation, never a refreshed generation or a commit replay. The resolver does not
write the API draft. A not-committed result closes the stage only after exact application,
operation, transaction, client, base/generation, UTF-8 request digest, fingerprint, target and
durable fence proof checks. A resolver POST is followed by independent matching GET readback.
Unknown or mismatched results remain frozen; a lost resolver response permits later GETs only.
`closed-not-committed` stages cannot be committed. New intent needs fresh read/diff/review and
a new stage, preserving the resource identity. A committed original receipt completes the
local stage without replay. Recovery does not publish or execute any business API.
Normal stage expiry never deletes pending workspace-write evidence or a fenced closure;
file-backed cleanup shares the dispatch lease before checking expiry. Observed committed
recovery refreshes the embedded host workspace; negative or unknown results do not.

`context_get` returns a compact application/module index, complete artifact counts and default
module IDs. It does not return all draft bodies or raw backend records. Module pages and
`file_search` use offset/limit (default 50, maximum 100), stable ID order, total/hasMore/nextOffset;
follow every page for full-scope discovery. Search returns identity, path, route and document type;
use `file_read` for content. `file_search.moduleId` selects one exact native module ID and combines
with `query` and `docType` by AND before pagination. It is not a module name or substring match;
an unknown module has zero matches. Omit it to search the current application catalog. Keep the
same module/query/type filters while following `nextOffset`; a module-filtered count is not the
whole application denominator. Request `includeDescriptions:true`, optionally `moduleId`, when
application/module requirements are needed. These are live catalog pages, not a frozen snapshot.
Internal backend context caching remains unchanged; this reduces model-visible output, not
backend fetch count or proven memory allocation. Discovery never proves runtime authorization.

`context_get` includes normalized application workspace settings without exposing the remaining
`appSetUp`. PageSchema `file_read` results include a `workspace` summary of navigation and
refresh targets, `onRefresh`, dynamic titles and dirty declarations. This read-only summary
supports page review and test planning; cross-tab behavior still needs application-workspace
integration tests. It uses the current file-reading tools and does not restore the removed
Test Center tools.

Previously message-only basic artifact errors now expose a stable `code` and an artifact-relative JSON Pointer in
`target`, with `artifactIndex` locating the item in the submitted batch. Existing specialized
page/Gateway/flow diagnostics keep their own rule codes and target forms. Repair only the located,
evidence-supported fields and validate again; a diagnostic never changes the submitted document.
Browser input admission and stdio input diagnostics retain at most four schema-only `issues`;
`issueCount` records the real total and `issuesTruncated` states whether others are omitted.
These counts also survive directed recovery and exhaustion. Rejected argument values are not
echoed; the existing required-field and enum hints come from the declared schema.

ShenBi ToolSearch host `searchTerms` add Chinese capability keywords for discovery. They are not
tool aliases, authorization, or model-facing input-schema fields; stdio wire names and arguments
retain their canonical contracts.

Embedded artifact staging and commit results carry the affected workspace paths. The runtime
captures intended content only for a successful stage's targets and reads back the committed
targets, never an unrelated prefix of the task ledger. Failed staging does not refresh intent;
missing target identity keeps verification incomplete. A later explicit verify still compares
saved content and acceptance checks; it cannot reset mismatches or waive readback.

Embedded `.flow.json` files carry business ownership in `attrs.moduleId`, matching the editor's
draft serializer. Validate/diff report `FLOW_MODULE_REQUIRED` for a missing or blank owner;
stage preflights only workflow ownership before flushing drafts, so an unsaved invalid flow has
an actionable field/path diagnostic. It still flushes and rereads authoritative content, identity
and versions before staging. A root module field is not an alias; no module is chosen or rewritten.

Database draft column saves preserve parsed metadata (including indexes), then independently
GET the saved draft. Missing/malformed columns, a different draft identity or changed submitted
fields raise a partial-write error. Its payload is the intent, never substituted as `draftTable`
readback. The confirmed write is not replayed. This establishes draft persistence only, not DDL,
physical constraints or business behavior.

Ordinary `db__read_context` discovery returns only the selected table and its incident relations,
or catalog pages sorted by tableId (offset/limit, default 50, maximum 100). Follow nextOffset for
the full catalog; live changes require restarting enumeration. `catalogTableCount` retains the
catalog denominator. Missing targets do not expand to the full catalog. Raw catalog/resource
records and duplicate column views are omitted; target rawTable, complete columns and distinct
draftColumns remain. columnsSource identifies columns; draft-only results return them once as
columns. Internal editor reads and native verification retain their complete representations.
Catalog and selected metadata-column reads share the bounded complete-page reader; truncated,
malformed or overlapping pages fail rather than claim a smaller denominator. This projection
reduces model-visible output, not backend request count or proven end-to-end token cost.

`db__read_context` accepts `verificationLayer: draft | metadata | physical` with explicit
resourceId and native tableId (draft ID for draft, metadata ID for metadata/physical). Strict
snapshots independently read native sources, traverse bounded complete column/relation pages,
reject malformed/overlapping/truncated responses, preserve native null/default/type values and
exclude volatile audit fields. They expose `locode-db://<layer>/<resource>/<id>` targets with
encoded identities. The runtime resource verifier bypasses workspace path resolution and requires
complete `/columns` equality checks plus metadata `/relations` checks before completion. It
compares requirements/approved intent against the fresh snapshot, not the snapshot against itself.
Physical targets preserve requested and native table names, the JDBC identifier case rule and
resolution mode. Only exact or driver-declared folding is accepted; ambiguous native identities fail.
Draft/metadata targets also require full `/tableProperties` equality. Content changes in dictionary,
validation or ORM behavior invalidate the snapshot just as structural column changes do.
`read_context` with `compareLayers=true`, `resourceId`, metadata `tableId` and `draftTableId`
returns bounded differences, full field counts and content SHA-256 for fresh independent layer reads.
It is diagnostic, not completion evidence; unavailable layers keep null counts and digests.
Physical targets use `/res/meta/database/{resource}/{name}/verification` with no ordinary-table
fallback. They also require complete `/primaryKeys`, `/indexes`, `/importedKeys`, `/exportedKeys`
checks. The JDBC reader preserves constraint names, composite order, index direction and unique
flags, native column types/precision and `defaultDefinition.present/expression`, and propagates
partial read failures. No data/DDL/sync writes occur. CHECK constraints, triggers, driver fields
listed as unknown and runtime behavior remain unverified; these reads are not atomic DDL snapshots.

Gateway runtime results retain actual HTTP `status`, a separate `businessCode`, and the original
JSON/text response body in `data` exactly once. `failureKind` distinguishes HTTP, business, protocol and
transport errors; failures are marked `isError` in embedded and stdio responses. No request is
replayed to classify a result. No HTTP response means `status: null`, never a fabricated 500/422;
an attempted request does not prove delivery or committed side effects.

Successful attachments (an attachment disposition or declared non-text MIME) instead return
`file: {fileName, mimeType, byteLength, sha256, encoding:"base64", base64}` without text decoding.
Read the complete file at `structuredContent.result.file` over stdio or `ToolResult.data.file`
in the embedded runtime; ordinary text `content` contains metadata and the base64 location only.
The filename is a safe basename, falling back to `download.bin`, never an output path. Delivery is
bounded to 1 MiB = 1048576 raw bytes, before base64 expansion. An oversized response cancels reading
and returns `GATEWAY_RESPONSE_TOO_LARGE` with the original HTTP status and no partial file. It does
not retry or write a file; execution may already have completed. Decode once and verify byte length,
SHA-256 and the requested file format/content before reporting acceptance.
JSON business-error envelopes retain their original diagnostics even under an export MIME and
attachment header; successful JSON attachments remain files. HTTP errors never expose binary
error bytes as files. Responses without a declared MIME or attachment header retain existing
JSON/text `data` and empty-body behavior.

The development tool defaults to the saved draft. When `method` is omitted, it reads only the
selected draft/published native definition and derives the HTTP method from its task type. Select
`mode:"published"` explicitly for a published-version test; no failure switches versions. An explicit
method executes directly under the existing native rules without an additional definition read.
A failed target read leaves `executionAttempted:false`, `status:null` and `method:null`; its
`failurePhase` is `contract-read`. Business-assistant and application runtime calls retain their
independent published execution paths.
ShenBi's `mcp__locode_gateway__run` accepts an optional JSON object `body`, for example
`{"body":{"value":1,"rows":[{"id":1}]}}`. Arrays can be nested in object fields; omit `body` when
unused. Top-level arrays, strings, numbers, booleans and null are rejected by the shared tool
schema before the Gateway handler. Object-shaped JSON text is not automatically parsed.
The underlying platform transport still supports general JSON. A native component can parse
object text and successfully write it while later field access still receives a string and
returns null; a successful write does not establish an object contract for subsequent nodes.
Pass actual objects through the ShenBi tool. Native components validate their business fields.
Actual native HTTP/business failures are retained. GET/DELETE bodies are rejected instead of
silently discarded. `executionAttempted` and `failurePhase` distinguish local transport rejection
from execution.
The `./browser` entry is also loaded by the embedded IDE agent. Its local runtime dependency
graph must not import Node builtins, including in shared React source validators. Virtual module
paths are resolved without filesystem APIs. `test/browserEntry.test.ts` checks this boundary;
the ordinary Node test runtime alone cannot detect Vite browser externalization failures.

API read/edit/save carries the complete `extProps` through `gatewayDraft.ts`, including MCP
input/output schemas and effect. Descriptor arrays are not overwritten by debug defaults;
API documentation and MCP discovery share canonical `params/requestBody/responses`, `optDesc`
and response examples in `fakeData`. Page input contracts reuse `params/paramsSchema`,
with optional `description/aliases` for discovery, preserved by the existing page split/merge.
No additional page database column or business-assistant registry is required.
When saving existing APIs, Gateway serialization preserves stored node exception/logging settings
that are absent from the editor document. Explicit editor changes take precedence; new APIs retain
their existing defaults. Omitting a stored `exceptionAsError: false` would change Java's behavior.

`api_read_contract_context` / `api_save_contract_metadata` manage the shared API contract.
Read returns current canonical metadata plus inference candidates for review. Its `agentForm` result
checks the draft inputs using the same parameter schema builder and card compiler as the runtime.
A supported schema returns `supported: true`. An unsupported one also returns the first field path
and reason so the author can choose a business page. Runtime permissions and publication are separate.
Save requires explicit
`reviewedMetadata` fields: omitted fields are preserved; `params: []`, `responses: []`,
`requestBody: null`, and empty `optDesc` / `fakeData` strings explicitly clear those fields.
`fakeData` is text (JSON examples are JSON text). Saving requires at least one reviewed field
and does not automatically adopt inferred schemas. The tool merges only the selected metadata
into the latest draft and independently reads back the draft before reporting verification.
No separate Swagger/OpenAPI snapshot is persisted. On an uncertain save/readback, inspect the
current draft before retrying. Graphs, ownership and unrelated extension fields are preserved.
The old Swagger tools, aliases and duplicate OpenAPI response have been removed; clients use
the current tool schema directly. There is no legacy tool or snapshot migration path.

This saves a draft only. `/dde/meta/{optApiId}` dynamically returns a custom `ApiDocView` from the
formal API, while the MCP catalogue derives its schemas from the same formal canonical fields.
Neither endpoint proves unpublished draft changes. The metadata save tool does not call the formal
`PUT /dde/meta/{id}` path, publish APIs, or execute business operations to infer response schemas.

`artifact_validate` audits API/page batches through `contractAudit`, alongside structural `issues`.
It identifies canonical metadata gaps and unverified parameter-to-form bindings without altering
artifacts or inventing business rules. API audits inspect every response descriptor and nested
field/item, require canonical string status codes, identify duplicate statuses, and distinguish
malformed/invalid execution declarations from unknown effects. One valid success response cannot
hide a missing error response schema. No coercion, saved-metadata rewrite or runtime proof is implied.
Agents repair only evidence-supported fields using existing
read/context/diff/stage/commit tools. Runtime verification remains explicit: metadata alone cannot
prove prefill. Page defaults enter existing initialization actions and state/props flow once per
opening; user events, Form field collection and submission retain their original ownership.

Ontology tools support design and artifact generation. The independent `action_preview` placeholder
has been removed; execution and parameter validation belong to the existing DDE/workflow paths.
`query_draft` no longer accepts the unused `candidateIds` argument (including an empty array).
Explicit candidate selection remains available for the transition generation that consumes it.

JSON page generation remains the default. `react-page` inputs carry TSX in `source`;
page/API/flow artifacts use JSON `content`. Runtime storage support determines whether an embedded
host can accept TSX; no separate reason token is required.

React artifacts may additionally provide `content` for page metadata, including `params`,
the native `paramsSchema` field map, `description` and `aliases`. Source-only updates preserve
existing metadata and data structure; `read` returns both source and merged content, and metadata
changes participate in `diff`. Published hosts provide resolved defaults and route inputs through
`locode.params`. No second parameter database field is introduced.

## Environment

Artifact diff returns complete change counts and bounded typed previews (25 changes by default,
maximum 100), not full before/after documents. Further pages require `offset:nextOffset` and
`expectedSnapshots` containing the returned base/proposed SHA-256 digests in artifact order.
Either content changing rejects that page. Use `file_read` for needed source; comparison digests
are not native publication versions. An unavailable baseline is explicit (`changed:null`,
`baseReadback:"unavailable"`, unknown count), never a create decision.

- `LOCODE_BASE_URL`: Locode host, such as `http://localhost:5173` or the deployed shell origin.
- `LOCODE_API_PREFIX`: Backend API prefix. Defaults to `/locode2/api`.
- `LOCODE_AUTH_TOKEN`: Existing Locode `x-auth-token`.
- `LOCODE_APPLICATION_ID`: Optional legacy default application id. New configurations omit it and
  pass `applicationId` on each application-scoped tool call.
- `LOCODE_MCP_STATUS_URL`: Optional realtime MCP status endpoint, usually
  `<Locode origin>/locode2/agents/mcp/status`.
- `LOCODE_MCP_STATUS_SCOPE`: Optional account/browser status scope generated by the Locode setup
  dialog and shared by that user across applications. Newer shells require this value before the
  key button turns green.
- `LOCODE_MCP_STATUS_TOKEN`: Optional status-channel-only bearer token. It is never reused as the
  Locode backend credential and is required when the status Hub enables the same setting.
- `LOCODE_MCP_CLIENT_NAME`: Optional display name for status reporting. Defaults to `Codex`.
- `LOCODE_MCP_DEBUG`: Set to `1` to write request/response debug logs.
- `LOCODE_MCP_LOG_FILE`: Optional log file path. Defaults to `%TEMP%\locode-mcp.log` on Windows.

## Recommended Setup

After signing in to the Locode shell, click the `Locode MCP` key button in the top toolbar; entering
an application first is no longer required.
The setup dialog reads the current origin, API prefix, login token, and account-level status scope,
then generates one client configuration that can access every application the account participates
in. Codex should call `mcp__locode_application__list` and pass the selected `applicationId` to each
application-scoped tool.

For Codex it generates:

- a `~/.codex/config.toml` snippet
- a PowerShell `codex mcp add locode ...` command

The browser does not write `~/.codex/config.toml` directly. Copy one of the generated outputs into
your local Codex configuration flow. The displayed token is masked, but copied configuration includes
the real token. If you regenerate the status scope, copy the MCP configuration again; the old
configuration can still call Locode tools, but it will no longer light the current user's key button.

## Manual Run

Build the package first:

```bash
pnpm --filter @local/claude-code-agent-locode-mcp build
```

Then point the MCP client command to the package bin wrapper:

```bash
locode-mcp-server
```

For local Codex configuration, this is usually more stable as an explicit `node` command:

```toml
[mcp_servers.locode]
command = "node"
args = ["vendor/claude-lib/packages/locode-mcp/bin/locode-mcp-server.mjs"]
cwd = "C:\\Users\\zhang\\Code\\Centit\\locode-platform\\locode-www"
startup_timeout_sec = 20
tool_timeout_sec = 120
default_tools_approval_mode = "prompt"

[mcp_servers.locode.env]
LOCODE_BASE_URL = "http://localhost:5173"
LOCODE_API_PREFIX = "/locode2/api"
LOCODE_AUTH_TOKEN = "replace-with-x-auth-token"
LOCODE_MCP_STATUS_URL = "http://localhost:5173/locode2/agents/mcp/status"
LOCODE_MCP_STATUS_SCOPE = "copy-account-scope-from-locode-mcp-dialog"
LOCODE_MCP_STATUS_TOKEN = "copy-status-token-from-locode-mcp-dialog"
LOCODE_MCP_CLIENT_NAME = "Codex"
# Optional debug:
# LOCODE_MCP_DEBUG = "1"
# LOCODE_MCP_LOG_FILE = "C:\\Users\\zhang\\AppData\\Local\\Temp\\locode-mcp.log"
```

The server runs over stdio and provides these tools:

- `mcp__locode_application__list`
- `mcp__locode_context__get`
- `mcp__locode_db__list_resources`
- `mcp__locode_db__read_context`
- `mcp__locode_db__read_table_data`
- `mcp__locode_db__insert_table_rows`
- `mcp__locode_db__update_table_rows`
- `mcp__locode_db__delete_table_rows`
- `mcp__locode_db__seed_mock_data`
- `mcp__locode_db__create_draft_table`
- `mcp__locode_db__save_draft_table_columns`
- `mcp__locode_db__preview_publish_table_sql`
- `mcp__locode_db__publish_table`
- `mcp__locode_db__sync_metadata`
- `mcp__locode_db__save_metadata_relation`
- `mcp__locode_file__read`
- `mcp__locode_artifact__diff`
- `mcp__locode_artifact__validate`
- `mcp__locode_artifact__stage`
- `mcp__locode_artifact__commit`

Confirmed persistent writes emit versioned `McpActivityEventV1` status events with ordered
`started` and `succeeded`/`failed` phases. Tool calls keep their legacy JSON text result and also
return `{ result, activity? }` as MCP structured content. When the client supplies a progress
token, confirmed writes publish standard `notifications/progress`. Delivery uses an ordered,
bounded in-memory retry queue; a status outage never rolls back or fails a successful business
write.

`mcp__locode_application__list` discovers all participating applications across the authenticated
user's tenants and caches the result for five minutes. Pass `refresh: true` to refresh immediately.
All backend-reading, backend-writing, and staged-operation tools accept `applicationId`. If the
server was started without the legacy `LOCODE_APPLICATION_ID`, omitting the tool-level selector is
an error. Artifact, menu, and file-operation stages remain isolated per application; a commit is
routed back to the application that created its `stageId` and rejects a conflicting selector.

`mcp__locode_db__list_resources` reads only resources already bound to the selected application.
It does not query the tenant-wide resource catalog or capture every candidate's write state.
Multiple bound resources still require an explicit `resourceId`; read the selected resource's
context or run a preview before a confirmed structural write to capture its shared project baseline.
Unbound tenant resources must be configured through the platform's resource management workflow
before this application can use them.

Database data write tools call the backend metadata data APIs under `/res/data/{tableId}`. They
accept metadata `tableId`, or `tableName` / `tableKey` plus optional `resourceId`. Row fields may
use metadata `propertyName` or physical `columnName`; requests are normalized to `propertyName`
before calling the backend. Write tools only preview by default and require `confirmWrite: true` to
insert, update, delete, or seed real data.

For related mock data, first read `mcp__locode_db__read_context` so Codex can see table columns and
top-level `relations`. Codex should generate explicit parent primary-key values, then call
`mcp__locode_db__seed_mock_data`. The seed tool orders parent tables before child tables and can
fill child foreign-key columns from `_mockRef` / `_relationRefs`; it does not generate mock content
by itself and does not create physical foreign keys.

Database structure tools are conservative by default. Draft table creation, draft column saving,
metadata sync, and metadata relation saving only preview unless `confirmWrite: true` is supplied.
Physical table publishing previews SQL first. To execute it, pass `confirmPublish: true` together
with the exact `fingerprint` returned by the reviewed preview. The server recomputes the preview and
rejects a missing or changed fingerprint before DDL; after publishing, read back the native and
physical table state independently.

`commit` saves backend drafts and their workspace nodes atomically. It returns `published: false`.
Publish a reviewed saved draft separately through `artifact_publish` and verify its native status.

For `react-page`, `commit` writes the TSX source into the existing page draft interface under
`pageDefinition.config = { type: "react-page", version: 1, source }` and updates the shared file
tree as `.page.tsx`. Local modules
remain embedded in `pageDefinition.config.modules`; no separate module publication is required.

## Debugging

For MCP-side backend IO, add these env values to the Codex MCP config and restart Codex:

```toml
LOCODE_MCP_DEBUG = "1"
LOCODE_MCP_LOG_FILE = "C:\\Users\\zhang\\AppData\\Local\\Temp\\locode-mcp.log"
```

The log is JSON lines and includes request URLs, methods, payload summaries, response payloads, and
errors. It never logs `x-auth-token`.

For Locode shell file-tree sync logs, open the app with:

```text
http://localhost:5173/?id=<applicationId>&debugSyncedVfs=1
```

Then check Chrome DevTools Console for `[LocodeSyncedVfs]` messages.

## Ontology discovery options

`ontology_schema` returns the shared authoring schema as guidance. Ontology documents are auxiliary
structured requirements and bookkeeping: saving, importing and generating do not require complete
business references or an approved design review. The other tools read authorized auxiliary facts
or module drafts; ordinary artifact formats and native project permissions remain enforced.

Call `ontology_scope` with a module ID to discover the latest published storage `ontologyId`,
semantic ID, ontology version, and aggregate source dependency hash. The embedded Preview runtime
uses the module from the current route when it is available; external MCP callers pass `moduleId`.

The published ontology summary accepts optional `keyword` and `limit` (1–200, default 50).
Search includes business descriptions and related discoverable actions. Neighborhood accepts
`depth` (1–2, default 1) and `limit` (1–200, default 50). Context responses retain `ontologyId`,
ontology `version`, aggregate `sourceVersion`, and truncation metadata; results remain project/module-authorized. These tools read definitions, not business
instances, and do not confirm inferred models or execute business actions.

`ontology_query_draft` generates the existing owner/time-bounded SQL fragment or complete GET
Gateway draft from the auxiliary object model. Pass `moduleId` and `options`; omit `candidateIds`
(including an empty array). Queries do not consume action/lifecycle candidates. Both external MCP
and embedded Agent calls reject that obsolete parameter before backend access. Approval and
transition generation support explicitly selected candidates regardless of review status. Candidate
identity, scoped reads and frozen revision/hash evidence remain required; generation preserves the
actual status and reports that business confirmation is still needed. No candidate is auto-accepted.
All three generation tools compare native scope, complete source documents, definition, revisions
and content hash across two context reads. They return non-runnable drafts without a design-review
prerequisite or a designReviewId receipt. Normal artifact staging/publication checks still apply.

## Workspace and module ownership

Artifact staging captures an exact Workspace V2 request before confirmation. Committing sends the drafts
and their directory nodes in one transaction. Before dispatch the stage durably marks its frozen
request uncertain. Later invocations only read the native operation receipt; a matching committed
receipt resolves it without another POST. Unknown, denied or mismatched receipts stay unresolved.
The exact request and original identities are retained; this does not automatically publish drafts.

Supplied business `moduleId` and parent references are trimmed before the native 32-character
capacity check. Preview, creation and readback use that same canonical ID. The module target is
required; UUID22 is a default generation strategy, not a required input length.

Workspace paths are independent of business modules. Page modules remain optional; an explicitly
selected module or the existing page's recorded owner is retained in its native draft. APIs keep their
selected business module and new unclassified APIs use the application's common module. Flows require
an explicit business module for variables, roles, organizations and stages. Context inventory queries
are application-wide. Workspace directories and files are not modeled as business modules.

Markdown files use `source` with `docType: requirement` or `docType: plan`. New plain Markdown uses `requirement`; an existing artifact must retain its observed `docType`. The host resolves the selected file identity and type together. Copy and rename retain the text and document type. JSON
documents continue to use `content`; table design documents require `docType: tableDesign`, and a stable existing `fileId`. The `locode-db` Skill provides guidance
as needed; reading it is not execution permission. `artifact_diff` compares a table design against a fresh native read
without writing; stage/commit saves the reviewed document and does not publish physical DDL.
This does not add Markdown or table-design support to `localFiles`.

The embedded runtime also accepts Markdown checkpoints through the workspace-only artifact tools:
`paths: [{ path: "/workspace/plan.md", fileId: "<stable remote document id>", docType: "plan" }]`.
Resolve an existing document ID with `file_search`/`file_read` before updating. An explicit stable ID
is required because Markdown has no JSON identity field; never allocate a new ID to retry an
uncertain save. Retain the observed `docType` when updating, and use `plan` for a new plan.
The adapter reads exact workspace text into `source`. Validate, diff, stage, commit, then independently
`file_read` the returned ID and compare `source`. Local `Write`/`Edit` does not satisfy this checkpoint.
Page/API/flow JSON identity still comes from its content. Table-design documents use the stable
remote `fileId` and explicit `docType`; Markdown identity overrides cannot be used for JSON/TSX.

Artifact, file and menu commits invalidate application context, including completed
stage replays and uncertain responses. Concurrent context loads from an older generation cannot
restore stale inventory. A replay returns the saved receipt without new writes.
Retries retain their original prepared request and backend idempotency identifiers.

Menu tools read `/app/module/menu/{applicationId}` as `{applicationId, fingerprint, modules}`.
The complete directory contains editable O modules, including hidden entries, and excludes C/A
modules. `menu_list` returns `{application, fingerprint, menus}` with full native rows in `raw`.
`menu_stage` freezes the opaque server fingerprint and complete before/after directory; it never
rebases an old stage. `menu_commit` sends one atomic PUT with `{expectedFingerprint, creates,
updates, deleteModuleIds}` and the frozen project generation. Update objects are presence patches:
omitted menu fields retain their native values, and explicit `pageCode:null` clears the binding.
Configuration, description, source IDs, and unrelated modules remain unchanged. Independent GET
readback must match the entire planned directory before status is `completed`. Unknown outcomes
return `uncertain` with no committed items; the persisted original stage permits only GET recovery,
including after process restart or normal stage expiry, and never repeats PUT. Completed stages
only replay their saved result. Menu grants and API grants use the separate permission tools.

Project reads establish the session's original decimal-string `generation`. Stages freeze that epoch;
ordinary writes send it as `X-Project-Generation`. Dispatch never reads a new generation to make an
old write eligible. Missing baselines or a stage without its prepared request fail before dispatch.
After `PROJECT_GENERATION_CHANGED`, retain the original content and identities, then review in a new
project session. An uncertain workspace stage only reads its original operation receipt, even if a
new session has observed a later project generation. The receipt's application, operation,
transaction and original generation must all match. Unknown or mismatched receipts remain unresolved.

Database resource listing, context reads and read-only structure previews also freeze
`/res/service/{resourceId}/write-state` once per resource in that session. Structure creation/saving,
publication, metadata sync, revert, column behavior and relation writes send the retained
`expectedGenerations` map as `X-Project-Generations`, covering every project associated with that
shared resource. Confirmed writes without a resource baseline fail before backend IO. Dispatch does
not obtain a newer map; conflicting epochs across resource baselines close further session writes.
This does not change runtime row-data operations into project configuration writes.

### Database structure layers (V2)

Saved-artifact publication retains actual version checks, write authorization and native readback.
Skill documentation is available for guidance; reading it is not a permission token or a write prerequisite.
The native menu batch accepts at most 100 final creates/updates/deletes. Authoring operation counts
are not used as a substitute for that transaction limit. Workspace commits retain their native limit
of 100 operations; document reads split identities into native batches without limiting the whole task.

Database writes require explicit `resourceId` for multi-resource applications. A canvas node ID, a draft table ID and a metadata table ID are independent. Reverse engineering (`mcp__locode_db__sync_metadata`) updates formal metadata from the physical database and recalculates draft publication status without creating or replacing draft bodies. `mcp__locode_db__revert_table` previews and restores fields and ORM from formal metadata, with indexes and view SQL read from the current physical table; execute with the returned fingerprint and write authorization. Draft-only tables and missing or unreadable physical tables are skipped. No stored historical baseline is required.

Publication previews include SQL, metadata before/after and a fingerprint; `mcp__locode_db__publish_table` requires that fingerprint and separate publish confirmation. For both preview and publish, `tableId` means the editable draft table ID returned as `draftTableId`; a metadata table ID targets a different layer and must not be passed as the draft selector. Unknown DDL results must not be replayed automatically. Successful writes with failed context refresh return a warning; retry the read. Design files use explicit docId and V2 per-table database references; file save/delete does not publish or delete shared tables. No npm release is implied by this source change.

### Authored flow save projection

The shared schema projection derives only missing redundant identities: root name/flowName,
id/flowCode, current node kind/type/nodeType/routerType/optType/default label and missing node
name/code, transition renderer type, and an explicitly supplied layout direction. It never
generates layout provenance or business defaults. A conflicting supplied identity is rejected
with its JSON pointer before any draft write. Custom node labels use the current editorLabel presentation field; edge label is retained in
the native JSON. A field the current transport cannot preserve is retained in author intent
and rejected with its pointer before saving, rather than dropped to make readback match. Open attrs and declared groups/stages/roles/organizes/variables
remain in flowJsonDesc even when layout is absent. Null, blank, false and zero are supplied values.
A stored node with a missing or null `nodeCode` has no business code. Preserve that on read and save
so its runtime variable names stay stable.

Root name is the business name authority and a title edit updates name and attrs.flowName
together. The workspace filename/path is separate: ordinary save preserves it, and an explicit
file rename or Move preserves the flow's business title. A new file's explicit path determines
its filename; a saved file's path must identify its current native workspace object. Copying a
flow creates a new identity and retains its explicit business-title rekey contract.
Workflow files authored by an Agent still supply their actual module; direct writers
may bind an omitted attrs.moduleId from an already resolved actual owner. A supplied different
module or flow ID is rejected. Unknown attrs stay in flowJsonDesc.attrs, rather than overriding
protected FlowInfo metadata.

Both codecs keep the existing formal optParam business wrappers. Current draft-only
editorOptParam preserves a supplied object, null, empty binding or formatted JSON text;
its value is never the business authority. Readback restores it only if the formal optParam
equals its current wrapper semantics; independent business mutations fail at the parameter
pointer. Native definitions without this provenance read their formal optParam normally.
Current editorTransId records a transition's authored handle identity so published ID remapping
can rebind generated handles without rewriting custom handles or dropping custom ports.
These are current presentation fields inside flowJsonDesc, not resource aliases or duplicate
business parameters. Publishing changes IDs inside the same JSON while retaining other fields;
operational node/transition tables do not expose presentation provenance.

The host prepares expected content from authored workspace source through the same pure
projection. Actual content comes from an independent native read and codec. No backend
roundtrip supplies frozen expected content, and no readback difference is mirrored into intent.
The portable definition checker consumes the generated document-validation.mjs bundle from the shared schema validateDocument source. Diagnostics are reminders and do not block saving or publication.

## Read-only approval acceptance

`mcp__locode_flow__verify_approval` binds reviewed expectations and actual instance/node IDs to the
trusted requirement/target/dependency ledger. Authenticated
native GET routes independently reread current application/tenant/generation, published flow
version/node mapping, explicit database resource membership, complete table metadata and one
business record by its single primitive primary key. Resource requests carry the host's fixed
native application scope. Public input cannot provide readback, evidence, authorization or SQL;
the output omits unrelated business columns. Composite/nonprimitive keys, missing permissions,
unknown/nonterminal outcomes and changed native sources remain explicitly unverified.

This closed loop covers normal completion `C` and immediate rejection `F`, with the approval node
completed `C` and both outcome and business terminal state matched. Rejection additionally requires
the published native `approve.reject: "end"` rule. Routing/return rejection policies and generic
workflow branch/convergence reasoning are unsupported and remain unverified, not failed proof.
The operation does not read or update a development plan and cannot mutate a business record or approval.
Fixture coverage validates native routes, ACL/resource misbinding and external version changes;
it does not claim that a live approval loop has been executed or accepted.

## Requirement research sources

`mcp__locode_research__extract/fetch/search/read` share native application/tenant/session scope,
source hashes and bounded cursors. Node material extraction reuses the existing Word/PDF/text
extractor; local paths require the separately configured `LOCODE_MCP_RESEARCH_ROOT`. Platform file
metadata and downloads reuse native login and file ACLs. Fetching reuses existing `WEB_FETCH_*`
budgets and owned binary responses. Search uses the shared `ResearchSearchProvider` contract;
ordinary model text is never treated as retrieved evidence.

The agent server selects an explicit research service with `LOCODE_RESEARCH_PROVIDER`:
`model` (the default) collects completed native model search events, while `zhipu_mcp` calls
the official Search MCP independently. For `zhipu_mcp`, the server reads the existing
`ZHIPU_API_KEY` in memory and authenticates to
`https://open.bigmodel.cn/api/mcp/web_search_prime/mcp` using the official Bearer contract.
This research choice does not change the configured model URL, API format or model selection.
It does not require enabling the model's native web-search setting. Unknown provider modes
return `unsupported`; a missing server key returns `not_configured`, without switching providers.

The stdio host uses an explicit full `LOCODE_RESEARCH_RUNTIME_URL`, for example
`http://localhost:3100/api/agent/research/search`; it is never inferred from the business API URL.
The Locode browser host resolves the same public `/api/agent/research/search` through its
configured agent prefix. Both use normal native Locode login/PAT credentials and the same
application, tenant and session contract. Native developer authorization precedes provider access;
the provider key stays on the server and is not delivered to the browser or stored in MCP config.

The official native tool is exactly `web_search_prime`. Each independent search uses finite
discovery and one tool call (8 HTTP exchanges, 30 seconds and 2 MiB aggregate response bytes,
without transport retries). The observed response is one text JSON value containing a JSON
string, parsed once more into records with `title`, `link`, `content` and `refer`; other shapes
fail explicitly. Search snippets are untrusted source data, not verified standards or instructions.
The domain option is only an upstream hint: host services independently filter public URLs,
domains, duplicate URLs and `maxResults`. Thus an upstream success can correctly become `empty`
when none of its records match the requested domain. Unavailable or failed services retain
explicit `not_configured`, `unsupported` or `failed` states instead of simulated sources.

Source catalogs may use the host's existing agent metadata storage. A recreated host with the same
trusted scope can read its original source ID/hash/cursor. A new isolated MCP connection does not
inherit another connection's source IDs; reimport its URI and compare the recorded hash. Browser
attachments reuse the configured server extractor; browser local paths are unavailable and
platform files/binary web documents require trusted host readers. DNS preflight alone does not
guarantee protection at the actual connection; the host's network policy still applies.

Live `artifact_validate` and `artifact_stage` for `db` documents share canonical V2 structure checks and the application-scoped read-only source gate. New document `fileId` remains optional; update binds the actual native document/module/type. New or changed source snapshots require actual native table identities and current application resource access. The native gate refreshes their columns and shared-draft fingerprint from the corresponding authoritative sources; it never applies document snapshots to shared tables. Updated candidates are exposed as `normalizedContents` and adopted before freezing the stage. Exact unchanged old snapshots remain comparison baselines, not new proof. `artifact_commit` rechecks through the ordinary native document write guard, also used by editor Write/Edit saves; corrected saved bodies are returned in the workspace receipt. These operations never create a shared table or execute DDL; use the separate reviewed database tools for those actions.

Skill reads provide authoring guidance. Validation, staging, publication and native writes do not
require a session Skill-read history; their native identity, version and operation contracts still apply.
