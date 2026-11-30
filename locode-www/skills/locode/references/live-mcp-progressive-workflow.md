# Live artifact work

Use the tools needed for the requested result. Reuse current context, source documents and user
decisions; read another reference when a contract is missing or unclear, not to complete a reading
checklist. A small edit does not require application discovery or a full delivery pipeline.

## Scope and dependencies

- Resolve the actual application, module and existing target before changing it. Use `context_get`
  for missing project context and `file_search` for unknown targets; a known ID can be read directly.
  Complete discovery pagination only when the task needs the complete matching set.
- Preserve native IDs and unrelated edits. Allocate a new ID when a new target needs one, and use
  actual stable IDs in references. See `artifact-identity.md` for document-specific identity fields.
- Reuse existing folders and naming conventions. Create a folder only when the requested output
  needs it; a business capability does not require a new directory or a fixed artifact set.
- Follow real dependencies, not a universal API → form → list → menu order. Independent targets may
  be prepared, read, checked or saved together within the advertised tool limits. Dependent runtime
  work waits for the required saved/published target. A failure blocks its consumers, not other work.

## Save through the active transport

### Embedded workspace

Ordinary `Write`/`Edit` queues native draft synchronization. Use the save acknowledgement and
available native receipt for that revision. Pending, failed or unknown synchronization is not saved;
recover its original outbox operation rather than staging or writing the same content again.

Read the current workspace file before `Edit` when its read/CAS guard requires it. A backend
`file_read` does not populate that guard. Do not add a workspace reread after every successful save
merely to run the same proof chain again.

When independent native readback is requested, saving is uncertain, or content/ownership needs
verification, use `file_read` on the saved ID and compare the relevant complete content. Reuse an
already observed native readback for the same version; do not reread it for a task-list update.
Use a tree read when location or membership is in question, not after every file by default.

Artifact `stage`/`commit` is for a proposal that actually needs that transaction. It is not a flush
or a second save for content already synchronized by the workspace. Embedded artifact tools use
their advertised `paths` input; do not pass an external inline envelope to them.

Ontology edits use the ordinary workspace route; artifact batches do not accept ontology. New
typed plans use `mcp__locode_plan_host__create_plan`; ordinary Markdown Write defaults to a requirement
document. Keep an existing document's stored type and identity.

### External MCP or an artifact transaction

Use the advertised `artifacts`, or trusted-project `localFiles` when configured. Do not combine
those transports or send virtual paths to local filesystem tools. File paths cannot escape the
configured root. The tool schema owns the supported file types and batch size.

Prepare the actual proposal with `artifact_stage`, then commit its returned stage within the
authorized scope. `artifact_validate` and `artifact_diff` are useful diagnostics/review tools,
not mandatory preliminary calls for every save. Stage snapshots the content and original project
generation; changed intent needs a new reviewed stage rather than editing the frozen request.

Check the actual commit status and per-target identity/result. An aggregate success message is
not evidence for a failed member. Use an existing observed native receipt/readback instead of
requiring another tree/read/validate/diff cycle. If the result does not establish the needed fact,
read that fact once. A saved draft is not automatically published or business-tested.

## Project Git and file versions

Use `project_version_read` to inspect project status/configuration, Git history, application releases
or original operation receipts. `project_version_save` captures all drafts already saved to the
backend; it does not collect uncommitted external files or browser edits. `project_version_publish`
archives the platform's existing publication sources into the application release/tag, without
publishing individual pages, APIs, flows, ontologies or database designs.

Preview either operation with just `applicationId`. To confirm, set `confirmWrite:true` and put
the returned plan's unchanged CAS fields, a stable `idempotencyKey` and optional `note` in
`command`. For a release, also include `command.versionLabel`. Preserve the original request
after an uncertain result and query its receipt through
`project_version_read`; do not create another plan/key to replay it. Report the actual state/phase
and distinguish `LOCAL_ONLY` from `REMOTE_VERIFIED`. These tools do not modify Git configuration,
accept Git credentials, force-push or perform manual synchronization.

For one file, call `file_version_read` with `kind`, native `sourceId` and `view:history` to select
a commit. Read that body with `view:content` and the full `commitId`. To create a Git file version,
save the desired draft first. `file_version_create` previews the current saved object and returns
`status.generation`. Confirm with `confirmWrite:true`, that `expectedGeneration` and one stable `idempotencyKey`.
Execution reads the then-saved body at the same generation. `file_version_restore` takes `kind`,
`sourceId` and `commitId` and returns an ordinary artifact stage with the current target identity.
Commit that stage when the user requests a persisted restoration. Use this route for PageSchema,
mobile, API, flow, requirement, plan, tableDesign, ontology and ontoCandidate. Check the advertised
schema and keep React TSX outside this restore route.

## Checks and runtime work

Choose checks for the changed behavior. Reuse a matching recipe, example or current canonical
contract; do not read each one solely because it is linked. Structural diagnostics are advisory,
and neither a warning nor a missing diagnostic call is a separate save/publication gate.

Group independent ordinary `Read` calls and independent native `file_read` calls in one assistant
turn. Each `file_read` is single-target; do not invent a `paths` argument. Related artifacts can use
one `artifact_validate` call through its existing array input. Keep each target's identity and
version distinct. Batch support does not imply cross-resource atomicity.

Native file-problems tools may navigate the shared editor: serialize competing navigation. Consume
all same-version pages when complete diagnostics are requested or claimed; partial/stale reports
do not prove a complete or empty report. This does not serialize unrelated reads or generation.

Run only the authorized business checks. Draft APIs can use `gateway_run mode:"draft"`; publication
is needed for a published entry point, not for every draft test. Use the API's actual method and
body/query contract. Report actual HTTP/business results and uncertain effects; static validity,
publication and runtime acceptance are different facts.

For an authorized release, use the owning publication tool's preview/confirm contract. The preview
and digest protect the reviewed version; an already authorized operation does not need another
human permission question. Reuse unchanged matching publication evidence. DB DDL, menus, ontology
and React pages retain their own actual tool contracts.

## Authorization and recovery

The user's requested scope authorizes its normal creation, edits and tests. Reuse that authorization;
do not ask again merely because a target already exists or a tool has a confirmation field. Ask
when a material choice or destructive/scope-expanding action is not covered by the instruction.

Preserve CAS, tenant/application/module ownership and project-generation checks. A conflict needs
the current target and the retained intent reviewed; do not fetch a new token just to resend stale
content. A missing common-module binding is not repaired by inventing an ID from applicationId.

For an unknown commit, retain its stage, operation/transaction IDs and original generation. Read
the original operation receipt; unknown, denied or mismatched evidence does not authorize a
replacement POST or new ID. Use `artifact_resolve_uncertain` only through its advertised recovery
contract; it does not replay the write. Other writes follow their owning tool's recovery contract.
Retry a read when the write succeeded but refresh failed. Do not blindly replay publication or
other uncertain writes, clear recovery storage, or alter pending flags.

Keep confirmed results and continue independent authorized work. Respect cancellation and actual
runtime limits. Progress documents are ordinary outputs when assigned; failure to save one does
not undo saved business artifacts or require their regeneration. State the remaining work and the
specific evidence still missing without forcing another per-file workflow or confirmation cycle.
