# Artifact identity

Read when allocating or resolving cross-artifact references. Identity comes from the actual
target contract, never from the length of an example ID.

| Identity                                                          | Source and use                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ----------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Application / permission module                                   | applicationId and moduleId are at most 32 characters. Resolve an existing module from the current application's native module records. For a common/default API or ontology scope, use the single record with moduleType `C`; missing or multiple records block the binding. Preserve its actual moduleId, regardless of the new-application ID generation rule. Never derive it from an application ID, display name or folder, or create a replacement/alias.                                                                                                                                    |
| Page/API/flow document                                            | Use its authoritative backend ID (`pageId`, `optApiId` or `flowCode` as exposed by the host). Supplied API IDs are trimmed before the native 32-character capacity check; the native default allocator generates 22 characters, but existing valid short IDs remain valid. Preserve the document `id` and verified remote identity when editing; never truncate or replace one to evade a save error.                                                                                                                                                                                              |
| Ordinary document, including requirements/plan/DB design/ontology | Keep the normalized storage fileId (at most 32 characters after trimming) separately from body fields. The host uses its existing short-ID allocator for new artifacts; retain the actual returned ID. In external artifact tools pass the allocated fileId in the transport envelope. Embedded Write has no separate fileId argument: for a new schema without root id, let the host allocate, then resolve/read back the actual ID before references. Never add an unsupported root id to carry storage identity. A saved design does not establish a live table or published ontology identity. |
| File-tree node / local workspace path                             | Locate an artifact, then resolve its remote identity. Do not substitute a tree node's ID, a filename, or an option label for the referenced runtime artifact.                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| DB metadata table                                                 | Read the target DB context's `metadataTableId` with `classification: "metadata_backed"`; only that value belongs in metadata `query`/`update.config.tableId`.                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| DB draft / physical table / ER graph node                         | Keep `draftTableId`, physical identity and graph-local node ID separate. None establishes metadata readiness. Graph node IDs need only be non-empty and unique in that graph.                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Page, API or workflow graph element                               | Preserve local component/node/edge IDs. Apply its domain contract (for example Gateway node IDs are expression-safe dataset names). Do not allocate a backend document for each node.                                                                                                                                                                                                                                                                                                                                                                                                              |

For new scope whose transport accepts an explicit ID, allocate once with the active ID tool and
record the key-to-ID map before writes. For host-allocated ordinary documents, record the actual
first-save identity before dependent writes; do not allocate a second identity or replay creation.
Embedded Markdown Write/Edit queues automatic workspace synchronization. A new `.md` document
defaults to `docType:"requirement"` and uses the host's actual storage ID, even when its content is
a task plan. Embedded ShenBi creates new plans with `mcp__locode_plan_host__create_plan`
(`path`, `source`, `expectedAbsent:true`), or the IDE's plan entry. Retain the returned actual ID;
pending synchronization does not authorize another creation. Do not relabel existing requirements
to make them plans. External Markdown artifact creation explicitly supplies `docType:"plan"`.
Preserve the saved type and use
ordinary file search/read to resolve a selected plan's stable native identity, complete source and
baseline before an assigned edit. Read the complete backend source before claiming the update saved.
Before `Edit`, also use workspace `Read` for that exact path in the current run; backend
`file_read` does not establish the host's complete-file read guard.
The current `id_generate` requires a stable string `value`; `length` defaults to 22 and optional
`count` defaults to 1. The default 22-character allocation is a generation choice, not an input-length requirement. Supplied artifact IDs are trimmed once at input and checked against the 32-character capacity; use the returned canonical ID in subsequent references. The result contains
`id` (the first ID) and `ids` (the complete batch). Record seed, length, count and the resulting map:
single and batch generation use different seeds, so changing count does not preserve the first ID.
Allocate additional scope separately; never reconstruct saved IDs by growing an earlier batch.
Follow the active tool schema if the host exposes a different allocator. Declarative offline
random-ID tools allocate local IDs only; their output never proves that a backend resource exists.
Use the same IDs on retries, read uncertain saves first, and check duplicates within each identity
namespace. Never truncate a real ID, regenerate an existing target or use a display name as a key.

Ontology's semantic `ontologyId` is a stable slug, distinct from its storage fileId and element IDs.
The canonical ontology root has no `id`. Existing workspace edits preserve the file-node identity
even when a mistakenly added root `id` is removed. Use ontology_schema for body fields, and native
file/tree readback for storage identity; do not wrap the definition or invent extension bindings.

Static references must resolve to the intended artifact and its current version:

- `callGateway.gatewayFileId` / `downloadGateway.gatewayFileId` → API document.
- `Model.props.fileId` / `navigate.to.pageId` / `navigate.to.fileId` → page document.
- Live menu `pageCode` / offline menu `component` → visible page document.
- Workflow `commonly.properties.optCode` → handling page runtime ID; `NO` means no page operation.
- Metadata fields → actual `propertyName` and primary key; physical column names belong in
  metadata/SQL, and normalized display properties are read-only.

The local validators check supported identifier syntax, duplicate IDs and references among the
supplied files; they cannot validate backend metadata identity or publication. Include referenced
files in a local cross-file check, or resolve external dependencies through authoritative remote
reads and retain that evidence separately. An offline ER graph is not a substitute for those reads.
If metadata does not exist, keep API metadata binding blocked until authorized sync and readback,
or use an agreed SQL design. Do not mark a provisional offline binding runnable.
