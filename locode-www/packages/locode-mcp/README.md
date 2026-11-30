# @locode2/mcp

领域中心的 `mcp__locode_domain_knowledge__*` 工具在现有 `serve` 中按 Java 授权发现，使用 8080 主 API，无需选择项目。持编辑委托的 PAT 可编修或删除未发布候选，持发布委托的 PAT 可按准确修订和内容摘要直接发布。[领域知识维护与授权](../../../document/domain-knowledge/Description/operations.md)

领域检索返回摘要，以命中项的 `entry.entryId` 调用 `read({entryId})` 读取最新正文及来源。以 `sourceRegion` 筛选来源省或市，以 `documentNumber` 和 `clause` 定位公开标准条款。续页时保留原条件，将 `nextCursor` 作为请求的 `cursor`。发布前查重须核对 `watermark` 已覆盖 `confirmedSeq`，落后时核对发行增量或稍后重新检索。

编修前先用 `search` 检索相同业务问题，用 `read` 核对当前正文的适用条件、结论和来源，并据返回的 `ref` 和 `contentHash` 确定编修基线。已覆盖的条目直接复用。补充已有问题时沿用编号，独立问题新建并关联相关条目。候选的 `rationale` 记录检索结果及理由，发布前复查同题新版本并核对候选与差异。[整理方法](../../skills/locode-domain-knowledge-curation/SKILL.md)


Version 6.0.0 preserves Gateway parameter dependencies and checks their port types.
Execution-order edges can connect ports with different types.
Version 5.0.5 previews a project release with just `applicationId`. When confirming, pass the
reviewed plan fields, `idempotencyKey`, `versionLabel` and optional `note` together in `command`.
Upgrade MCP and Skills together against the matching backend, then reconnect the client.
The 5.0.0 `fileType` inputs are no longer accepted. Plans, requirements and table designs retain
their real types. Version 5.0.4 preserves an empty business code when reading a stored workflow node.
The matching backend accepts PAT requests for the workflow module tools.
Install the matched public packages `@locode2/mcp@6.0.0` and `@locode2/skills@6.0.0`.
Version 6 replaces the 5.0.0 `fileType` protocol with semantic `docType` inputs;
upgrade both packages together and reconnect every client.

For a Gateway binary download, `gateway_run` returns `structuredContent.result.file` with a
filename, MIME type, raw byte length, SHA-256, `encoding: "base64"` and `base64`. Decode the
field and verify its length and digest before using the file. The per-response limit is 1 MiB
(1,048,576 raw bytes). A size error describes an execution that was already attempted.

Project Git and file version tools share the implementation documented in the
[shared MCP package](../../vendor/claude-lib/packages/locode-mcp/README.md). Use
`project_version_read`, `project_version_save` and `project_version_publish` for native project
receipts, saved-draft snapshots and application Git releases. Use `file_version_read`,
`file_version_create` and `file_version_restore` for a selected object's history,
server-saved Git commit, or restoration stage. `file_version_restore` only stages the selected
version; `artifact_commit` performs the later draft save. Neither restoration staging nor an
application Git release invokes a domain publisher. Source availability does not establish that
an installed npm version already contains these tools; inspect that server's advertised schema.

Development plans are ordinary Markdown (`docType: plan`) read and saved through the existing
file and artifact tools. Developers choose which tasks to delegate and when to update progress.
There is no plan binding, progress projection, special plan tool, or plan-wide acceptance input.
Native validation/publication/approval results and uncertain-operation receipts remain independent.
Version 5.0.0 removes the retired Test Center tools and saved-test workflows. Use artifact validation and explicitly authorized runtime/API checks; static validation is not runtime acceptance. Upgrade MCP and Skills together, then reconnect the client.

Menu saves require the native GET/PUT `/app/module/menu/{applicationId}` snapshot/batch contract,
with frozen project generation and menu fingerprint. Deploy a backend that provides this contract
before upgrading clients; there is no fallback to per-module writes.

`artifact_publish` supports saved `flow` drafts with a fresh preview and exact reviewed digest.
The native backend locks/checks the draft before release; readback requires the same semantic
content and a runnable version. Uncertain publication is never replayed. Draft save is not release,
and publication is not actor/field/dual-terminal runtime acceptance.

Standalone Locode MCP server for Codex, OpenCode, Claude Code, and other MCP clients.

The external MCP package exposes Locode project development and global domain knowledge tools.
Agent Bubble handles business conversations, application knowledge, navigation, queries,
parameter preparation, and charts in the application runtime.

The configuration dialog uses the repository release status to disable installation and copying
until the exact MCP/Skills pair has been verified in the registry. It does not fall back to an
older MCP. Release tests run the installed CLI directly. The frontend release status is not part of the npm tarball.

Current source contracts use one semantic `docType` for workspace files, artifact inputs,
validation and returned identities. For example, table designs use `docType: tableDesign`,
requirements use `requirement`, plans use `plan`, and APIs/pages/flows use `api`/`page`/`flow`.
Formats and extensions are derived from this type; callers do not supply a separate `fileType`.
Existing table designs still require a stable existing `fileId`; committing saves the design
as a draft and does not publish physical DDL. The `locode` and `locode-db` Skills describe this workflow.

The published 4.1.0 MCP/Skills pair introduced the requirements Skill and database draft-artifact
contract. Its original inputs and validation evidence are preserved in
[the dated 4.1.0 checklist](RELEASE_CHECKLIST-4.1.0.md); that historical contract does not describe
the 6.0.0 protocol changes above.

The 4.0.0 pair adds bounded file-tree and diff results, guarded database draft saves, explicit
saved-artifact publication and native resolution of uncertain creates. Workflow layout protection
remains available, and authored workflow intent survives draft/runtime conversions. Publishing
these npm packages does not deploy the backend or browser editor; verify those components
separately against the target environment.

## Breaking changes: migrate from 3.0.0

**4.0.0 changes file-tree/diff responses, database draft-save inputs and uncertain-commit recovery.
External MCP and embedded Agent tools use the same contracts. Deploy the matching native backend
before upgrading clients; it must expose project generations, operation receipts and publication
status/digest checks.**

- `file_tree_list` returns a flat `nodes` page and `nodePage`, without `flatNodes` or nested
  `children`. Follow `nodePage.nextOffset` with the same filters and the first page's
  `workspaceSync.revision` as `expectedRevision`; restart from offset 0 when it changes.
  `pathPrefix` includes the exact path and descendants, not sibling prefixes. A partial page
  cannot establish that a file is absent.
- `artifact_diff.changes` replaces full `before` / `after` values with typed `beforeValue` /
  `afterValue` summaries. Follow `changePage.nextOffset` and supply every returned `snapshot`
  in `expectedSnapshots`, preserving artifact order. If either content changes, restart the
  comparison. An unreadable baseline returns `changed: null`, `operation: "unknown"` and
  `baseReadback: "unavailable"`; it never proves a new artifact. Use `file_read` for full content.
- `mcp__locode_db__save_draft_table_columns` now requires `expectedFingerprint` from the latest
  draft context's `draftFingerprint`. Read before editing; stale fingerprints reject the save.
  Column definitions require a supported `fieldType` and `columnName`; physical codes are
  uppercase, `identity` expresses auto-increment, and `list` is not a database column type.
- `WORKSPACE_COMMIT_UNCERTAIN.recovery` is now `read-before-retry`. Retain the original stage,
  operation and frozen request. Reinvoking `artifact_commit` reads the original receipt without
  another commit POST. Missing or mismatched evidence stays unknown. Do not create another
  request or change the original identity to bypass uncertainty.
- `artifact_resolve_uncertain` defaults to reading that original outcome. For a supported
  single new, unpublished API, `confirmResolve: true` can ask the native resolver to prove
  absence and permanently fence the original operation. It does not commit or publish. Only
  exact, independently read `not-committed` proof closes the old stage; a later new intent needs
  fresh read/diff/review and staging. A lost resolver response permits receipt reads only.
- Write baselines include the native project generation. Import/reset or a changed generation
  invalidates the session; open a new project session and review again. Old stages lacking a
  frozen generation must be reviewed and staged under the new contract.

`artifact_publish` supports saved API, PageSchema, mobile, React page and workflow drafts. Its default preview
returns the exact draft digest and a `nextAction` for a valid, reviewed confirmation. Under an
authorized release scope, submit that input unchanged. A changed digest, failed validation or
uncertain response never authorizes replay. Publication is separate from draft commit and does
not prove actor, field or business runtime acceptance. React pages use their real `react-page`
type and native page resource ID; the existing React project validator checks saved source,
modules and parameter metadata. Ontology publication is not covered by this tool.

## Earlier migration: 2.0.1 to 3.0.0

**3.0.0 changes the public `context_get` and `gateway_run` response contracts. Update response
consumers before upgrading. External MCP and embedded Agent tools follow the same contracts.**

- `context_get` now returns a compact application/module index, paged `modules` with
  `modulePage`, and full-catalog `artifactCounts` (`total` / `byType`). It no longer returns
  `artifacts` or draft bodies: consumers must stop reading `context.artifacts`.
- Enumerate artifacts with `file_search` using `offset` / `limit` (default 50, maximum 100).
  Follow the returned `nextOffset` while `hasMore` is true, then call `file_read` with each
  returned stable `fileId` for content. A single page is not the complete catalog. Module
  enumeration follows `context_get.modulePage.nextOffset` / `hasMore` similarly. These pages
  reflect a live catalog; restart enumeration if it changes.
- Application/module descriptions are omitted by default. For full requirements, explicitly
  call `context_get` with `includeDescriptions: true`, optionally restricted by `moduleId`;
  follow module pagination when requesting all modules. Counts and discovery results do not
  establish publication or runtime permissions.
- `gateway_run.data` now preserves the actual backend payload. For an envelope
  `{code: 0, data: {endpoint: "/example"}}`, the endpoint is at `result.data.data.endpoint`,
  not `result.data.endpoint`; unwrapped objects and arrays stay unwrapped. Check
  `executionAttempted`, HTTP `status`, `businessCode`, `failureKind` and `error` separately.
  HTTP 200 alone does not establish business success, and a lost response is not permission
  to replay a potentially completed execution. Do not unwrap arbitrary payloads twice or
  interpret an inner business record's `code` as the envelope status.

## Run

Requires Node.js 20.19 or newer.

```bash
npx --yes @locode2/mcp@6.0.0 serve
```

Configure `LOCODE_BASE_URL`, `LOCODE_AUTH_MODE`, and `LOCODE_AUTH_TOKEN`. Set
`LOCODE_MCP_STATUS_SCOPE` whenever `LOCODE_MCP_STATUS_URL` is enabled. When the
status service is protected, set its separate `LOCODE_MCP_STATUS_TOKEN`; optionally set
`LOCODE_APPLICATION_ID`.
No Locode source checkout or working-directory setting is required.

Use `LOCODE_AUTH_MODE=bearer` with a Locode PAT (`loc_pat_...`). Bearer mode
sends only `Authorization: Bearer ...` to the Locode backend; the PAT is never sent to
the MCP status service. `LOCODE_MCP_STATUS_TOKEN` is a separate, least-privilege
credential used only for status/activity reports. Existing configurations remain compatible: when `LOCODE_AUTH_MODE` is
omitted, the server uses `session` mode and sends only `x-auth-token`.
Authentication failures never trigger an automatic fallback between modes.

The backend selects PAT storage with `framework.session-redis.enabled`, using
the same storage backend as browser sessions. With `true`, PAT metadata uses
the Session Redis connection and the separate `locode:mcp:pat:v1` key namespace.
With `false`, it uses a dedicated table in the existing
`${framework.app.file-db-dir}/locode-sessions` H2 file database. Schema creation
is automatic; cache Redis is not required for PATs. Both stores persist token
metadata and the secret hash, never the plaintext credential.

PATs have their own expiry and revocation lifecycle. Browser logout or Session
expiry does not revoke a PAT; revoking a PAT does not sign the user out of the
browser. Preserve the selected Redis data or H2 file across restarts. Removing
PAT records or switching to another store makes those credentials unusable in
that store. Clearing the entire shared Redis database or H2 file also removes
browser sessions. Choosing a different storage backend does not transfer records
between Redis and H2.

Validate a new credential before replacing an existing client configuration:

```bash
npx --yes @locode2/mcp@6.0.0 doctor
```

`doctor` verifies the current user and tenant list and reports network, 401, and
403 failures separately. Pass `--application-id <id>` (or set
`LOCODE_APPLICATION_ID`) to also verify Workspace snapshot access, mode, and
revision before replacing an existing client configuration.
This release requires the backend tenant endpoint `/sys/auth/userTenants`;
deploy the matching backend before upgrading clients from 1.x.

Workspace V2 projects use the versioned snapshot and atomic commit endpoints.
File structure batches support `mkdir`, `rmdir`, `rename`, `move`, and `copy` in order;
`rmdir` is restricted to empty directories, so it cannot remove files. A directory
can be created and populated in one staged commit. A valid Workspace V2 snapshot is required;
repair or migrate old workspaces on the server before using the new tools. There is no legacy
`tableDesign` fallback. Artifact commits atomically save drafts and directory nodes without
publishing runtime versions. Menus no longer create hidden permission APIs, and removing a menu
does not cascade into business page/API deletion.

## Safe local artifact files

`mcp__locode_artifact__diff` reports complete counts and a bounded page of paths/typed previews;
it does not echo entire nested documents. Use `offset:nextOffset` and all returned `snapshot`
digests in `expectedSnapshots` (same artifact order) to continue. Either compared content changing
rejects the page. An unavailable baseline reports `changed:null` and cannot prove a new artifact.
Workflow node and edge changes include an `elementId` when the native ID fits the preview (160 characters) and both versions identify the same element, or when the element was added or removed. Use the path and a draft read if two different IDs occupy the same array position.
Read necessary source explicitly; comparison digests do not prove publication or runtime acceptance.

Large page/API/flow definitions can be validated, diffed, and staged without embedding the full
document in a tool argument. Set `LOCODE_MCP_LOCAL_ARTIFACT_ROOT` to one explicit, absolute project
directory before starting the server, then pass exactly one of `artifacts` or `localFiles`:

```json
{
  "applicationId": "Pexample123",
  "localFiles": [{ "path": "账号管理/账号列表.page.json" }]
}
```

The server resolves every path below the configured root, rejects `..` and symbolic-link escapes,
and accepts only `.page.json`, `.mobile.json`, `.api.json`, `.flow.json`, and `.page.tsx`. Each file
is limited to 2 MiB. React Page files carry their TSX source directly.
`artifact_stage` stores an in-memory content snapshot, so later changes to the source file cannot
alter the staged commit. The root is optional for legacy `artifacts` calls and is never inferred
from the home directory or a system temporary directory.

Use doctor to check an explicitly configured root before restarting the MCP client:

```bash
LOCODE_MCP_LOCAL_ARTIFACT_ROOT=/absolute/project/root npx --yes @locode2/mcp@6.0.0 doctor --offline
```

## Portable skills

`flow_layout` is a read-only, application-independent tool backed by the editor's shared workflow
layout engine. It accepts a complete `workflow-flow` document, optional `direction` and
`mainPathEdgeIds`, plus `operation` (`optimize` default / `rearrange` / `route`), `scope`
(`{type: "all"}` default or `{type: "selection", nodeIds?, groupIds?, stageIds?}`), and
`manualRoutes` (`preserve` default / `reset`). Stage IDs are `stageCode` values. The result includes
the complete document, quality/version, candidate status, changed element IDs, protection reasons
and before/after metrics. Fixed elements remain fixed; old elements without ownership metadata
are treated as manual during optimization without a migration write.

Use layout when automatic placement or routing is needed; valid manual geometry can be saved
directly. Validate and diff when useful for the task. External MCP saves use stage/commit; embedded
workspace edits use the host save/synchronization path. Report the actual native save and readback
evidence. Existing drawings default to protected previews; a candidate does not authorize a save
or batch rewrite. Root/per-transition `editorLayout` preserves ports
and routes, while per-node/group/stage `editorLayout` preserves ownership and fixed markers.
New overlapping or unrouted graphs are rejected before writes; existing drafts receive geometry
warnings without implicit relayout. Page ActionChains are unaffected. Reconnect local clients
after upgrading. Verify MCP initialize version 6.0.0, skill_list bundleVersion 6.0.0, current
Skill digests, tool options and result shape; a green connection indicator alone does not prove
that the active process loaded the new package. Consult the current locode and locode-flow guidance
when needed.

Standalone workflows give start/business nodes at most one outgoing edge and end nodes none;
multiple outlets belong to routing nodes. Branches allow zero or one ELSE, with a condition on
each other outlet. Preserve the original expressions and branch order. Approval outcome routing
uses an approval node's single exit to a branch and its persisted `_approveResult_<nodeCode>`.
Set new workflows' actual business owner in `attrs.moduleId` and preserve it on updates; a root
`moduleId`, directory or stage argument is not a substitute. Validation, staging and unfinished
commits check the submitted topology, while completed commits keep their idempotent receipts.

The Locode Skills are distributed independently in `@locode2/skills`.
The MCP server exposes the same bundle as MCP resources, prompts, and the
`skill_list` / `skill_read` fallback tools. Install native skills before starting
an external agent:

```bash
npx --yes @locode2/skills@6.0.0 install --client codex
npx --yes @locode2/skills@6.0.0 doctor --client codex
```

Codex and OpenCode use `~/.agents/skills`; Claude Code uses
`~/.claude/skills`. The installer records ownership, performs atomic updates,
and backs up recognized old user-level copies. It never mutates files during
`serve`; raw MCP JSON/TOML configuration alone does not install Skills.

The compatibility commands `@locode2/mcp skills update|status|remove` remain
available and delegate to `@locode2/skills`.

## Tool names and staged commits

`tools/list` exposes short wire names such as `context_get`,
`artifact_stage`, and `artifact_commit`. Legacy `mcp__locode_*` calls remain
accepted in 4.0, except for the removed application-map tools. Application-map
tools, the associated Skill, and map fields in generation requests are no longer supported.

The metadata/dictionary tools intentionally retain their exact public names in `tools/list`:

- `mcp__locode_dictionary__list`
- `mcp__locode_dictionary__read`
- `mcp__locode_dictionary__create`
- `mcp__locode_dictionary__update`
- `mcp__locode_db__update_metadata_columns`

Dictionary create/update tools preview by default, derive the tenant from the selected application,
and create associates the catalog to that application. Dictionary update incrementally upserts
entries without deleting omitted values. The metadata update tool changes only supported behavior
fields, returns per-field diffs, and rereads columns after success or partial failure. Confirmed
writes retain native authorization, target identity and version checks. Skill documents are
available as guidance; loading or listing them is not a write prerequisite.

Artifact, menu, and file-operation stages are persisted outside the source
tree in the current user's state directory. Commits are leased and
checkpointed; a repeated commit of a completed stage returns its cached result.
Stages are retained for 24 hours. Stages created before the atomic Workspace contract must be
reviewed and staged again after upgrading. For an atomic Workspace stage whose request may
already have reached the server, retain the stage and frozen operation identity and follow the
structured recovery result below; a package upgrade does not justify creating a replacement stage.
Override the state location with
`LOCODE_MCP_STATE_DIR` when needed.

Workspace artifact failures return a structured `error` with the stage, operation, affected
file identity and available base/current revisions. `WORKSPACE_COMMIT_UNCERTAIN` uses
`recovery: "read-before-retry"`: a lost receipt or server failure may follow a successful write.
Keep the frozen stage and read the native operation receipt and original file first. Reinvoking
an uncertain stage only reads the receipt; missing, denied or mismatched receipts stay unknown,
and no POST is replayed. A confirmed CAS rejection returns
`WORKSPACE_STAGE_STALE` with `recovery: "read-diff-restage"`; retain both versions, reread and
compare, then stage the chosen content with the original file ID. Module/validation rejections
identify the affected file and require repair before restaging. Backend payload bodies are not
included in these diagnostics.

When validating or staging, artifact ownership must resolve to an existing module in the current
application. Arbitrary, missing or foreign ownership is never silently replaced. New flows still
require a business module. Previously frozen
atomic requests retain their original identity and generation; uncertain outcomes are resolved by
receipt reads, never a replay POST.
Commit receipts report the resolved module when supplied by the backend. This does not publish a
runtime version.

Database draft writes have a separate failure boundary: if saving succeeds but the independent
readback is missing, malformed, stale or refers to another draft, the tool raises a partial-write
error with the completed write receipt. Re-read the draft to resolve that state; do not repeat
the database write merely because readback failed. Uncertain Workspace commits likewise retain
their frozen transaction and resolve the original receipt before any later action.

For a newly committed API, `gateway_run` defaults to `mode: "draft"` and `/dde/runDraft/{fileId}`.
Select `mode: "published"` explicitly for `/dde/run/{fileId}`. Draft execution requires developer access
and can modify business data; it does not establish published runtime permissions. Public 1.6.1
used automatic publishing and did not support draft execution; restarting that version does not
apply the new behavior.

## Commands

源码构建会打包共享 `@local/claude-code-agent-locode-mcp`，因此将它声明为工作区开发依赖，使 pnpm 先构建共享包及其流程布局依赖。共享私有包不作为发布后的运行时依赖。公开 CLI 将 `@locode2/skills` 与 `pdf-parse` 声明为运行时依赖；PDF.js 的原生 canvas 与 worker 通过已安装的 PDF 包解析，不内联到 CommonJS CLI。5.0.0 包含此 PDF 分发修复。

- `serve` (default): run the stdio MCP server.
- `setup --client <name>`: install the client-specific native skills and print a path-free MCP config.
- `doctor [--application-id <id>]`: check Node, bundled skills, authentication, tenant access, optional local artifact root, and optional Workspace access.
- `skills status|update|remove --client <name>`: compatibility proxy to the independent Skills package.
- `version`: print the package version.

### Resource identities

Workspace node IDs identify editor files; artifact IDs identify backend pages, APIs and flows.
They may differ. Explicit `fileId` inputs are resolved within the selected application's Workspace V2
metadata before reads, staging or Gateway execution. Paths continue to resolve through the workspace.
Ambiguous or incompatible references are rejected. Execution uses the resolved artifact once; failures
do not retry a different identity or switch between draft and published definitions.
`X-Locode-Application-Id` and `X-Locode-Reference-Kind` are reserved transport headers, never business
query/body fields. Deploy the server compatibility changes before upgrading clients.
