# Workflow editor

The workflow plugin owns definition/instance rendering, editing, history and backend conversion.
It consumes the pure `@shenbi/workflow-layout` engine shared with external MCP and the built-in agent.
Layout business rules and ELK routing must not be duplicated in this plugin.

Approval topology, rule merging, nodeCode-based result conditions and mode-family changes come
from `@shenbi/schema`'s `workflow-approval` exports. `flow-approve-macro.ts` only adapts canonical
fragments to canvas nodes/edges and preserves existing canvas state during a structure change.
The Agent uses the same constructor. W/L parameters are supplied by the application; the editor
does not insert a sample vote threshold or approver-list variable. Construction does not save,
publish or prove that the configured participants can handle a task.
The palette has three approval macros: parallel (defaults to S), sequential (L) and dynamic (F).
S/O/W are the countersign/any-approval/voting convergence rules within parallel approval.
All entries expand to ordinary nodes with their internal edges connected. Ordered participants,
the first dynamic approver and vote thresholds remain application configuration.
Sequential L advances only after agreement and stops remaining list reviews on rejection, following
the configured rejection policy. The initiator and previous reviewers must act too; A→B→A is retained,
while adjacent repeats are merged at runtime. Ordered user codes use comma-separated text so the
editor preserves repeated entries. Its dedup option applies only to S/O/W/F, where it defaults to true.

The task-page scaffold requires a page name and an existing submission API selected by runtime ID.
Its dialog suggests an unused root filename. Creation adds the local file, queues workspace/draft
synchronization and binds the returned file ID; publication is still separate. The selected POST API
accepts `nodeInstId`, `flowInstId`, `userCode`, `grantorUser` and `form`, verifies the operator against
the server session, and owns any business-data update. Approval pages additionally send
`approvalResult` and `approvalOpinion`; F sends an optional `nextApprover` only for agreement.
The explicit return option sends `approvalResult=reject` and `rejectAction=toStart`, requiring an
initiator correction task at the start of the workflow. Ordinary task pages have no approval controls.
Submission runs inside `validate.onSuccess`, disables repeat clicks while pending, displays errors
without leaving the page, and navigates back only after API success. Generated parameter contracts
use `paramsSchema.kind` and include `mode` and `flowOptId`. View mode disables the generated form
and its submit method; application APIs still enforce authorization. No empty API placeholders or speculative approval-record requests are
created. The optional native `FlowInstanceView` (enabled by default) loads progress and node handling
records by `flowInstId`; applications can add their own record table against a known API contract.

Platform labels use the shared i18n instance and the paired `workflow` namespace. Definition
diagnostics use the shared document-validation messages owned by `editorUi`. Open canvases,
palettes, inspectors, instance panels and report-derived field messages
update when `zh-CN/en-US` changes. Language changes do not rebuild authored document state,
clear drafts, submit forms, or reset history. Expression custom groups use stable keys independent
of their translated titles. Node type help is projected by `getFlowNodePresentation`; canonical
definitions, node/group/stage names, approval macro defaults, task-page schemas, transport enum
codes, IDs, user expressions, backend messages and log bodies retain their original values.
Layout diagnostics are presented from explicit `FLOW_LAYOUT_*` codes in the plugin; worker
results and the shared layout engine remain unchanged. Unknown diagnostic messages remain raw.

Workflow files use the shared Files panel for creation, opening, copying, moving, renaming and
deletion. The workflow plugin contributes the flow canvas, file context and inspector panels, and
instance workbench views. Open the instance list from the flow editor's `流程实例` button.
The instance view retains the definition's module in its tab parameters. Creation loads variables,
stages, work roles and organization roles from that module, independently of the active inspector.

The outline's search extension displays the current definition's node count as plain text, including disconnected
nodes. It updates as nodes are added or removed; groups, stages and edges do not contribute to it.
The definition outline searches node names with the same `SidebarSearch` as the component palette,
keeping the total count unchanged. The search stays fixed while only the node list scrolls. Clearing it restores
all nodes, and switching files clears the query.

Definition rules live only in `@shenbi/schema`'s `validation/workflow.ts`, called through
`validateDocument`. The host checks the current working content once and stores the report;
nodes, outline and property panels read that report, without running their own validators.
Required properties, group/approval/branch topology and unreachable nodes use the same structured
issues in the editor, MCP and portable checker. The problem list shows every reported issue.
Only the console aggregates file problems. Property panels show report messages below the
corresponding inputs; node, edge, group and workflow panels have no issue-summary block.
Deadline fields consume the same required-property report without local fallback checks. The
former approval threshold/participant/reminder-count validator and workspace-option reference
warning have been deleted; external references are not inferred to be invalid from an option list.
Errors and warnings are reminders and never block saving or publication. The renderer's
`revealDiagnostic` selects the addressed node/group/edge or workflow properties and focuses the
existing canvas; unsupported structural targets use the host JSON location. Reveal changes only
selection and viewport, not document content or undo history.

The instance list resolves initiator and organization codes against the existing directories.
Its workflow version column follows the business ID and displays `v{flowVersion}_{flowPublishTime}`.
The shell matches publication metadata by flow code and the instance's pinned version; missing
publication times display `-` and never use the latest version's publication date.
The instance configuration panel shows the same version format below its business ID. Its
publication time is read from the pinned published definition and retained on runtime refreshes.

Interactive-node page selectors use “不指定” for the existing unspecified option. The optional
read-only page uses the same label. Node page configuration is passed to the task list as parameters;
the task list decides which page to open and can use its category or its own logic when no page is
specified. These labels do not change task routing or the stored option value.

Business settings place approval first, then the operation selector, mode, optional view page and
parameters. A small switch beside the approval title enables or removes approval; removal deletes
only `approve`, and the approval mode selector has no selectable empty option. The operation title
has a scaffold icon with the tooltip “生成并绑定办理页（脚手架）”. The parameters title has add and
Advanced JSON icons with descriptive tooltips. These actions no longer occupy separate rows.
Parameter declarations come from the
selected pages' native `paramsSchema`, including descriptions, types, required flags and enums.
The declaration list and target-name suggestions show business parameters that need configuration;
automatically supplied native parameters receive one short hint instead of individual entries.
Existing configured rows remain intact, and `task` / `flow` sources still support mapping native
fields to other business parameter names. Declarations are suggestions, not save gates.
The panel preserves custom parameters, unfinished
rows, empty constants and unknown JSON fields when changing another field or switching pages.
Advanced JSON edits the same `optParam` object; invalid modal input stays available to correct
without changing the working flow or blocking its ordinary save.

Native task and node records expose `optParamsJson`, including configuration when no operation
is selected. The standard opener reads that object and passes available `nodeInstId`, `flowInstId`,
`flowOptId`, `userCode`, `grantor`, `taskId` and effective `mode`, protected from mapping overrides.
Constants retain their exact text or JSON value. Instance fields already on the row are reused;
only missing flow-source mappings require a flow-instance read. View mode prefers a valid view
page and otherwise uses the operation page. Unknown mapping sources are retained but not executed.
The application task list is free to choose another handling behavior.

Definition JSON download/import is available only in the console version panel. Runtime instance
JSON snapshots are downloaded from the instance page; they are separate from definition versions.

Single-file version restore/import uses the ordinary working document, dirty flag and undo/redo
history. Its download contains the flow definition; declared variables/stages/roles/organizes are
excluded. Import and restore ignore incoming context and retain the current flow/module context.
The user must maintain correct context for the flow to work. Native identity, module ownership,
source tracking and audit/publication metadata remain those of the current object. Saving stages
skips unchanged business fields instead of repeating module CRUD. Importing does not map external
references, and this feature has no execution-side acceptance claim.

`FlowDefinitionView({ document })` provides pure, read-only definition browsing using the
same `FlowCanvas`, node/edge/group renderers, stage lanes, saved layout and CSS as editing.
Selection and pan/zoom remain local to the view; it has no provider, history, context RPC,
save or execution integration. Legacy edge routing is derived locally for display only.
Changing snapshots disposes the previous view and its pending routing computation.

`@shenbi/editor-plugin-workflow/instance-view` exports `FlowInstanceView` and its
`FlowInstanceGraphResult` input type for application pages. The read-only view accepts an
already authorized `{ flow, flowInstId, nodeRecords, viewFlowInst, ... }` snapshot and reuses
`buildInstanceGraphView`, `InstanceCanvas`, the designer's node/edge renderers and the shared
`InstanceProgressContent`. It does not fetch data, publish to the inspector store, save, or
expose instance operations. Missing definitions remain empty; no flow is inferred from task rows.
Selecting a node shows the snapshot's existing progress records. Replacing the snapshot resets
local selection and viewport so records from another instance cannot remain visible.
Branch progress is derived only from saved node-instance `transPath` transitions. Each occurrence
shows the matched exit and next node, with execution time taken from the destination's creation time.
The previous instance supplies execution notes when its identity is available; branch progress
does not display a handler because branches run automatically.
These are read-only execution projections, not native branch task instances or node operation IDs;
aggregate edge state alone never creates a history record. Both initial loads and runtime refreshes
use the same projection and progress renderer.

The view supports `height`, `fitView`, `showMinimap`, `showLegend`, `emptyText`, `loading`,
`error`, `style` and `className`. Pan/zoom/fit controls use the same designer canvas; keyboard
shortcuts are restricted to the focused embedded canvas and do not reach workbench shortcuts.
The package sub-entry avoids importing the workflow plugin registration and host command layer.
Canvas, node and control colors are scoped to the page's Ant Design tokens, including dark mode,
so a differently themed IDE cannot change the business diagram's contrast. Caller `style`
overrides remain last. All instance canvases wait for graph data and visible dimensions before
fitting the complete graph (down to 1% zoom), and open with the hand tool selected. Runtime
refreshes preserve the user's pan, zoom, and selected tool. Progress headers remain fixed while
only the progress records scroll.

## Layout and persistence

Canvas edits submit nodes, edges and stages as one document update. Macro drops and edge insertion
retain their new edges even when stage layout changes; undo/redo and saving use the same snapshot.

Save requests flush the current definition; only the host's `onDidSave` receipt acknowledges the
saved baseline. The shared content comparison preserves newer edits when an earlier save finishes.
Stage synchronization uses the definition's own module; a late response cannot replace an edited
or externally replaced document. Context broadcasts apply only to the matching module. Replacing
the definition also clears any unfinished node-drag queue, so later canvas events cannot restore
the previous graph.
When saving finishes while the tab is inactive, remounting uses the host's confirmed saved state
as its baseline and preserves matching undo history instead of restoring a stale dirty flag.

- `flow-layout-worker.ts` runs layout/routing in a dedicated worker. The client terminates it on cancellation or timeout. Canvas application checks both a revision and the editable graph snapshot, so an inspector edit, undo, or document replacement wins over late results.
- Normal cards are 136×58; start, end and routing nodes are 32×32 circles. Shared geometry supplies size and perimeter anchors. Compact text sits beside vertical flows and below horizontal flows.
- Canonical `document.layout` and `edge.layout` are presentation metadata. Backend conversion stores them as root and per-transition `editorLayout`. Edge-owned ports are authoritative; hydration reconstructs handles from the current edge ID after publishing remaps IDs.
- Point arrays contain both endpoint anchors. Definition and instance views use the same persisted polyline and label point. Legacy files can derive display paths without entering history or becoming dirty.
- Both views round polyline bends with a shared 12px corner radius, reduced for short segments. Rounding changes only the rendered path; saved points, label positions and segment editing remain unchanged.
- Initial instance loading and runtime-only refresh preserve edge layout, waypoints, label positions and handles while overlaying execution state. Status highlighting must not replace the design-time route.
- Selected edge segments can be translated on an 8px grid. Pointer cancellation/Escape discard the preview; a completed gesture creates one history action. Port movement and node movement update anchors and reroute after a snapshot check. Layout preserves manual routes by default; recalculation requires its explicit checkbox. Manual port sides and offsets remain protected. Ordinary save never resets them.
- Definition editors fit the complete graph once when opened, after graph data and visible canvas dimensions are ready, including labels and outer return channels. Saved viewport metadata remains unchanged; subsequent edits and resizes preserve the user's pan and zoom.

## Protected layout and preview

- Node, group and stage `layout` metadata records `mode: auto | manual` and independent `fixed` pins. Backend codecs store each as `editorLayout`; missing legacy metadata means manual without rewriting files on open.
- Dragging, inserting or duplicating creates manual positions. Ordinary optimization preserves these positions and fixed regions. Explicit rearrangement can move manual positions inside its scope, but never fixed elements. Allowing automatic layout does not release pins; unfixing does not erase manual intent.
- The layout menu supports optimization, selection rearrangement, routing only, and explicit all-graph rearrangement. Groups and stages expand to their members for selection and protection. Gesture post-processing cannot silently move protected neighbours or resize fixed regions.
- Every result is an independent preview with original/candidate comparison, quality metrics and protection diagnostics. Applying creates one history operation and keeps the viewport. Cancelling, unchanged or blocked results do not change the document. Inspector edits, history changes, file changes and external document replacements invalidate stale previews. Direction changes use the same preview transaction; `document.layout.direction` is authoritative over legacy attrs.
- Workers receive the canonical document snapshot, and accepted layouts return that canonical document to history. Hydrated React Flow ports and display labels never become business fields. Save conversion receives the source document to retain unchanged elements exactly; deliberate port gestures persist through edge-owned layout metadata.

## Checks

```sh
pnpm --filter @shenbi/editor-plugin-workflow test
pnpm --filter @shenbi/editor-plugin-workflow type-check
```

Regression coverage includes shared-engine/backend round trips, transition ID remapping,
manual routing, cancellation, delayed workers, topology constraints and lane boundaries.

### Authored flow save projection

The shared schema projection derives only missing redundant identities: root name/flowName,
id/flowCode, current node kind/type/nodeType/routerType/optType/default label and missing node
name/code, transition renderer type, and an explicitly supplied layout direction. It never
generates layout provenance or business defaults. A conflicting supplied identity is rejected
with its JSON pointer before any draft write. Custom node labels use the current editorLabel presentation field; edge label is retained in
the native JSON. A field the current transport cannot preserve is retained in author intent
and rejected with its pointer before saving, rather than dropped to make readback match. Open attrs and declared groups/stages/roles/organizes/variables
remain in flowJsonDesc even when layout is absent. Null, blank, false and zero are supplied values.

Root name is the business name authority and a title edit updates name and attrs.flowName
together. The workspace filename/path is separate: ordinary save preserves it, and an explicit
file rename or Move preserves the flow's business title. A new file's explicit path determines
its filename; a saved file's path must identify its current native workspace object. Copying a
flow creates a new identity and retains its explicit business-title rekey contract.
The workspace file ID only keys editor state; reading, editing and saving a flow preserve the
authored root ID (native flowCode), even when the workspace entry has a different ID.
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
