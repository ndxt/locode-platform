# Artifact identity

Read when allocating or resolving cross-artifact references. Identity comes from the actual
target contract, never from the length of an example ID.

| Identity | Source and use |
| --- | --- |
| Page/API/flow document | Use its authoritative backend ID (`pageCode`, `optId` or `flowCode` as exposed by the host). Preserve the document `id` and the verified remote identity when editing. |
| Ordinary document, including requirements/plan/DB design/ontology | Use the workspace's UUID32 document allocation contract. Preserve existing IDs. A saved design document does not establish a live table or published ontology identity. |
| File-tree node / local workspace path | Locate an artifact, then resolve its remote identity. Do not substitute a tree node's ID, a filename, or an option label for the referenced runtime artifact. |
| DB metadata table | Read the target DB context's `metadataTableId` with `classification: "metadata_backed"`; only that value belongs in metadata `query`/`update.config.tableId`. |
| DB draft / physical table / ER graph node | Keep `draftTableId`, physical identity and graph-local node ID separate. None establishes metadata readiness. Graph node IDs need only be non-empty and unique in that graph. |
| Page, API or workflow graph element | Preserve local component/node/edge IDs. Apply its domain contract (for example Gateway node IDs are expression-safe dataset names). Do not allocate a backend document for each node. |

For new scope, allocate once with the active ID tool and record the key-to-ID map before writes.
The current `id_generate` requires a stable string `value`; `length` defaults to 22 and optional
`count` defaults to 1. Request `length: 32` for ordinary document storage. The result contains
`id` (the first ID) and `ids` (the complete batch). Record seed, length, count and the resulting map:
single and batch generation use different seeds, so changing count does not preserve the first ID.
Allocate additional scope separately; never reconstruct saved IDs by growing an earlier batch.
Follow the active tool schema if the host exposes a different allocator. Declarative offline
random-ID tools allocate local IDs only; their output never proves that a backend resource exists.
Use the same IDs on retries, read uncertain saves first, and check duplicates within each identity
namespace. Never truncate a real ID, regenerate an existing target or use a display name as a key.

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
