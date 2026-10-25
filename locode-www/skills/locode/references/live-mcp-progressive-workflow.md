# Live MCP Progressive Workflow

Use this workflow for ordinary live MCP creation of a multi-file Locode business capability. Its
goal is to expose useful progress after every committed folder or file while keeping static ids and
cross-file references stable.

For explicitly delegated long or multi-stage work, also follow `durable-task-workflow.md`: use
the original session, read the next task's materials and preserve actual tool receipts. Update
ordinary Markdown progress at agreed points when assigned; no plan binding or automatic progress
projection is required. Embedded plans and notes use normal workspace Read/Edit/save and native
readback: reuse the actual saved ID/type and compare complete remote source. The artifact commit
sequence below does not require committing an already synchronized note again.
Before `Edit`, use workspace `Read` for the complete file in the current run; remote `file_read`
is backend evidence and does not satisfy the host's read guard.

For external MCP authentication, a PAT (`loc_pat_...`) remains valid until its own expiry or
revocation, subject to the real user's status; browser logout does not revoke it. The backend
stores PAT secret hashes and metadata alongside Session storage: Session Redis when
`framework.session-redis.enabled=true`, or a separate table in the existing Session H2 file
database when `false`. PATs are not browser Session records. A storage change does not transfer
credentials between stores; diagnose authentication failures before resuming uncertain writes.

Follow the developer's complete current assignment. Save actual progress and continue the next
dependency-ready work in the same run; a successful file cycle, todo update or internal persistence
does not pause execution. Do not add a fixed number of files or diagnostic attempts as a stopping
boundary. Respect an explicitly requested pause, actual permission decision and runtime limit,
retaining the remaining work and original uncertain receipts. Historical ledger entries do not
expand or block an unrelated new assignment; consult them only for the affected targets.

## 1. Freeze Scope And Stable Ids

1. Call `context_get` for the module index and full artifact counts. A business folder is not a
   business module. When the authorized scope needs a new module, allocate one stable 22-character
   ID, preview `module_create`, then confirm creation with exactly that ID and independently read
   the returned module. This creates an ordinary module only, not a menu or permission grant.
   Resolve uncertain writes by the same ID; never allocate another ID to retry. Load application/module
   requirements with includeDescriptions:true, optionally moduleId. For one selected module,
   file_search accepts its exact native moduleId combined with query/fileType by AND. Enumerate
   pages using nextOffset while hasMore with the same filters; read selected files with file_read.
   A module-filtered total covers that module only. Neither a compact index nor
   its first page is the complete task denominator. Record user-confirmed capability scope before writing.
2. Follow `artifact-identity.md` to allocate the confirmed scope's new document targets and build
   a key-to-id map before the first commit. Keep local graph nodes separate from backend identities;
   preserve existing targets. Allocate added scope separately without changing the stored map.
3. Reuse that map in every API, page, flow, and menu reference. Never regenerate an id merely
   because its file is committed later.
4. Treat an existing target id or path as an overwrite boundary. Read and diff it, then obtain
   explicit confirmation before replacing it.

## 2. Commit One Capability Folder

Process capabilities one at a time. For each capability, create only its business folder first:

1. Use `file_tree_list` with a narrow `pathPrefix` to verify that the target folder does not already exist. Results contain one flat `nodes` page (default 50, max 100), preserving `parentId`, `path`, stable `id` and `remoteId`. Follow `nodePage.nextOffset` with the same filter and `expectedRevision` from `workspaceSync.revision`; restart at offset 0 if that revision changes. A missing match in one page does not establish absence. If it exists, reuse
   it only when it is already inside the confirmed scope; do not issue a duplicate `mkdir`.
2. Call `file_operation_validate` with one `mkdir` operation.
3. Call `file_operation_stage` with that same single operation.
4. Call `file_operation_commit` only when the current scope is authorized.
5. Require the commit result to have `status: "completed"` and a non-empty `revision`. Call
   `file_tree_list`, require its workspace revision to reflect that commit, and find the directory
   node at the expected path. Only then start files in that directory.

Do not combine ordinary capability folders into one operation batch. If folder creation fails,
block every file owned by that capability. Continue with an unrelated capability only when it has
no dependency on the failed folder.

## 3. Save APIs One File At A Time

Create the entity's query, detail, save, delete, and other required APIs before pages that reference
them. For each API, pass exactly one file by one of these mutually exclusive transports:

- Embedded editor: write the file first, then use `paths: ["/workspace/module/file.api.json"]`.
  Do not send inline JSON to embedded artifact tools.
- External MCP: `artifacts: [artifact]`; or
- `localFiles: [{ path }]` in an external stdio session only when
  `LOCODE_MCP_LOCAL_ARTIFACT_ROOT` was explicitly configured to the trusted project root.

For embedded PageSchema pages, an intended module owner is authored as the complete workspace
JSON's root `moduleId`. The existing `paths` hydration reads `content.moduleId` into the artifact's
outer `moduleId`; do not pass `artifacts`, an inline body, or a new ownership argument to the
embedded tool. Apply the save branch below. The draft adapter also
retains the root field in `pageDefinition`; it does not remove it from the body. Confirm the actual
owner with fresh `file_read` raw outer `moduleId`, independently of the body or a commit echo.
No synchronization of other embedded editor/media copies is required. External stdio callers
instead use their advertised artifact envelope's outer `moduleId`; that input contract does not
apply to the embedded editor. Workflow ownership remains in `attrs.moduleId`, not the page root.

Embedded V2 database design updates use one explicit
`paths: [{path:"/workspace/module/design.db.json",fileId:"<selected actual docId>",docType:"tableDesign"}]`.
The path and native document identity must match; resourceId and graph.id cannot replace that
choice. Preserve complete design content and let the canonical service retain and check the
actual module owner. The normal selected-draft/parent/CAS gates still apply. This document
operation does not save F_TABLE_STRUCT, publish tables or authorize DDL/DML.

In external stdio sessions, write large JSON artifacts below that trusted root and prefer `localFiles`. Use a
root-relative path, never `..`, a symbolic link, a home-directory escape, or a system temporary
directory. React Page paths also include `codePageUseCase`. Do not combine `artifacts` and
`localFiles` in one call. Validate and diff the same complete file in either environment.

For ordinary embedded Write/Edit, VFS already queues the native draft save. A fresh workspace Read
must report `nativeSaved:true` for that exact local revision; independently use authoritative
`file_read` to verify the saved ID, ownership and complete graph/contract. When the observed-baseline
diff has no remaining changes, that save is complete: do not create an artifact stage and a second
commit for the same content. Preserve the original outbox operation for pending, failed or unknown
synchronization and use its native recovery; do not write again or use artifact commit to wait.

For known independent targets at the same ready phase, group ordinary `Read` calls in one assistant
turn; likewise group authoritative `file_read` calls after their save prerequisites are confirmed.
`file_read` is single-target: use separate calls, not an invented `paths` argument. Complete related
independent files may share one `artifact_validate` call through its existing `paths` array, within
the advertised limit. Check each target's exact local revision, native save acknowledgement and
complete independent readback separately. Grouping reads/static checks does not combine writes into
an atomic transaction, skip a dependency, or require another task-list update.

Native file problems can open/activate shared editor tabs. Read those reports one target at a time,
consuming every page with the original `reportVersion`; do not group competing navigation with the
independent reads above. Pending/unknown saves still follow original-receipt recovery.

External MCP and genuinely unsaved proposals adopted through the artifact transaction retain the
complete sequence, with the same single file and transport for the first three calls:

1. `artifact_validate`
2. `artifact_diff`
3. `artifact_stage`
4. `artifact_commit`

`artifact_diff` returns complete change counts and a bounded page (default 25, maximum 100) of
paths with typed value previews. It does not echo full nested documents or long source strings.
Use `file_read` only for the source needed for review. To inspect another page, repeat the same
file inputs with `offset:nextOffset` and `expectedSnapshots:[{baseDigest,proposedDigest}]` in the
same artifact order. If either compared content changed, restart at offset 0. These comparison
digests do not prove native publication or runtime acceptance. `baseReadback:"unavailable"` and
`changed:null` mean the baseline is unknown, not that the artifact is new; resolve the read error
and existing identity before deciding to create or replace it. No later stage is a substitute for
that readback.

`artifact_stage` snapshots the resolved bytes and content hash. If the local source changes after
staging, discard that assumption and run validate, diff, and stage again; the existing stage will
not silently change.
It also freezes the original project generation. Dispatch never fetches a newer generation to
authorize an old stage; a missing prepared request requires reviewing and staging again.
Embedded stage preparation still requires a clean, versioned target; this is protection for that
transaction, not a requirement to commit content already saved by normal VFS synchronization.

Advance only when the current call succeeds. After every `artifact_commit`, require all of these
postconditions before advancing:

1. The result has `status: "completed"` and a non-empty `revision`.
2. `committed` contains exactly the current preallocated `fileId`, not merely a same-named file.
3. Record the returned `published` flag. The workspace commit saves drafts and currently returns
   `published: false`; this is a successful draft commit, not a release. Dependent drafts may use
   the verified artifact identity. Before runtime acceptance, publish the reviewed dependencies
   through `artifact_publish` below and verify permissions separately.
4. A fresh `file_tree_list` reports the commit revision and contains the corresponding file node,
   whose remote/file id and location match the frozen id map and intended business folder.
5. `file_read(fileId)` returns the authoritative remote artifact, and its id/content matches the
   artifact just committed. Compare semantic parsed content rather than formatting alone.

An API failure or failed postcondition blocks pages that reference that API, but it does not erase
APIs already committed.

### Publish A Saved Dependency

For saved API, PageSchema, mobile and workflow drafts, call `artifact_publish` with the exact native
`fileId` and `fileType`. The default is read-only: it reads native publication status, validates
the saved draft, rereads its version, and returns `status.draftDigest` and `contentRevision`.
First settle local pending/conflict/recovery changes and independently confirm the saved content;
this tool cannot publish an unsaved local proposal. Stage/commit never publish.

Within the user's authorized release scope, confirm the reviewed preview with
the returned `nextAction.input` when `nextAction.kind` is `confirm_publish`; it contains
`confirmPublish:true` and the exact reviewed `expectedDraftDigest`. Do not repeat an unchanged
preview or save an already saved draft to advance publication. `nextAction.kind: none` means the
current validated draft is already published. A failure supplies no confirmation action.
The backend checks that
digest atomically; the tool makes one publish request and independently rereads the native status.
Require `ok:true`, `readback:"observed"`, `status.status:"published"` and matching draft/published
digests. A lost acknowledgment can be reconciled by that fresh state, but an unknown/mismatched
readback remains unfinished: read before another write, never replay blindly. An already matching
published version returns without a POST. Runtime acceptance and permission checks remain separate.
Once this native publication readback matches, use its compact receipt; do not reread the complete
draft solely to prove publication. `file_read.publishTime` is not digest-matching publication evidence.
Read full content again for a new edit, observed version drift, or unresolved content/readback.
Workflow publication checks a runnable native version and semantic content across generated runtime IDs.
This tool does not publish ontology or React-source drafts; follow their own release contracts.

## 4. Commit Form And Detail Pages

After their required APIs succeed, create the form page and detail page independently. Run the same
single-file validation, diff and environment-specific save branch above, including authoritative
tree/content readback; artifact transactions retain all commit postconditions. A form or detail failure blocks a list
page that embeds or navigates to it.

## 5. Commit The List Page

Create the list page only after its query and row-action dependencies, including referenced form
and detail pages, have succeeded. Run the same single-file validation, diff and save branch above.
Verify that every referenced id still equals the frozen id map, then require authoritative
tree/content readback and the applicable commit postconditions before creating the menu.

## 6. Commit The Menu Entry

Create the visible menu entry only after its target list, todo, or dashboard page succeeds. In live
backend mode, a menu is a ModuleInfo record rather than an artifact file:

1. Call `menu_list` as the current-state/diff baseline.
2. Call `menu_validate` with only the current entry operation.
3. Call `menu_stage` with that same operation.
4. Call `menu_commit` when the current scope is authorized.

Do not create a menu that points to a failed or uncommitted page. In offline mode, update the single
root `菜单.menu.json` only after its target pages exist and use the offline file review/write flow.

## Authorization Boundaries

An explicit user instruction to create the currently described capabilities is standing
authorization only for committing their enumerated new folders, files, supported artifact
publication, and new menu entries. Do not interrupt the progressive sequence for a redundant
confirmation before every new file.

Pause and ask for explicit confirmation when an operation would:

- delete a file, folder, menu, or other existing object;
- overwrite or replace an existing target id/path;
- move, rename, or otherwise mutate an existing object outside the agreed creation steps; or
- expand to a capability, artifact, menu, or application outside the confirmed scope.

Do not infer authorization for database publication, schema replacement, production data writes,
or another high-risk operation that was not explicitly included in the confirmed scope. Route an
explicitly requested database operation through `locode-db` and its own preview/confirmation rules.

## Failure And Resume

- Distinguish synchronization failures from content conflicts. A rejected module or malformed
  draft is not resolved by choosing "keep local" or "accept remote" alone. Read the returned
  file identity, error code and recovery guidance before retrying; retain both local and remote
  content until the user has chosen how to resolve an actual content difference.
- For `WORKSPACE_COMMIT_UNCERTAIN` / `recovery: "read-before-retry"`, the server may already
  have committed. Keep the original `stageId`, operation/transaction IDs and frozen request.
  Read its native operation receipt and original file identity first. Reinvoking this stage
  reads the receipt without another POST; an unknown, denied or mismatched receipt does not
  prove absence and remains unresolved. Its original generation must match alongside application,
  operation and transaction identities, even after a newer session observes a project replacement.
  Never replay a confirmed write or allocate replacement IDs.
- For one new, unpublished API whose original stage remains uncertain, use
  `artifact_resolve_uncertain` with that exact stageId. Its default only reads the original
  operation outcome. If resolution is authorized, `confirmResolve:true` asks the native resolver
  to prove absence under the original generation and permanently fence the old operation; it
  never replays commit or writes the draft. Only exact durable `not-committed` proof and matching
  independent readback close the stage as `closed-not-committed`. Missing objects or receipts
  alone are not proof. Unknown, denied, unsupported or mismatched outcomes retain the freeze.
  After an uncertain resolver response, later calls only read the original outcome, not another
  POST. Never edit stage files, change their prepared request/generation, fabricate receipts or
  create a replacement stage to bypass uncertainty. After proven closure, read current state,
  diff and review the retained content before staging a new intent with the same resource ID.
- For `PROJECT_GENERATION_CHANGED`, preserve the original request, content and identities. Review
  in a new project session before preparing new writes; fetching a newer generation only to resend
  older content bypasses the protection and is prohibited.
- For `WORKSPACE_STAGE_STALE` / `recovery: "read-diff-restage"`, the rejection is confirmed.
  Read the latest tree and remote draft, compare with the retained staged content, and resolve
  the difference before validating, diffing and staging again with the original `fileId`.
  Repeating the old stage cannot repair a confirmed version conflict.
- Resolve permission-module errors from the current application's native module records and the
  existing artifact's verified owner. Common/default API and ontology scopes use the single
  moduleType `C` record's stored moduleId; missing or multiple records block the binding. Do not
  synthesize aliases or derive an ID from applicationId, and do not reject or replace a stored C
  identity because it differs from the new-application generation rule. applicationId and moduleId
  are at most 32 characters. New flows still require an explicit business module. A business folder
  path is not module ownership. Inspect the committed receipt and independently read back ownership.
- Stop the failed dependency branch immediately; do not stage or commit artifacts that reference a
  failed or missing dependency.
- Treat a missing/mismatched revision, tree node, `published` flag, or `file_read` content as a
  unresolved save even when the commit call itself returned without an error.
- Preserve every successfully committed folder and file. Do not perform automatic rollback,
  deletion, or compensating overwrite.
- Report the confirmed saved results, the failed artifact, and the blocked dependents. Continue
  independent authorized work; recover the affected artifact with its original frozen ids when resolved.
- Independent branches may continue only when their ids, folders, and references do not depend on
  the failed branch.

## Explicit Batch Or Migration Compatibility

The progressive workflow is the default for ordinary creation, including requests that happen to
contain many files. It does not change the MCP protocol: batch arrays remain supported.

When the user explicitly requests a batch, bulk migration, or atomic migration review, group
multiple folders, artifacts, or menu operations as supported by the relevant tools. Keep stable ids,
dependency validation, overwrite/delete confirmations, and staged review intact. Do not infer batch
mode merely from the number of requested files.
