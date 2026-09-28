# API contract and description enrichment

Use this for existing API metadata enrichment, complex schema inference, or consistency checks.
Ordinary API creation/editing already maintains
canonical fields in [api-gateway-schema.md](api-gateway-schema.md); do not add a separate Swagger
snapshot. For an existing batch also read [batch-contract-audit.md](batch-contract-audit.md).

Field locations: in a Gateway document use `extProps.params`, `extProps.requestBody`,
`extProps.responses`, `meta.optDesc`, `meta.fakeData`. Backend API records keep optDesc/fakeData
at their root; the metadata tool accepts those names in reviewedMetadata and maps them itself.
Never place optDesc/fakeData inside extProps. For a conceptual explanation without a target,
read this reference only; the following steps apply to concrete API review or changes.

1. Call `context_get` to confirm application identity; resolve the API's stable ID with file_search.
   The compact index is not permission evidence; target tools enforce actual access.
2. Call `api_read_contract_context`. Compare current `canonicalMetadata` with `requestSchema`,
   `responseSchema`, `nodeSchemas`, `schemaSources`, `unresolvedNodes`, and `warnings`.
   Inferred schemas are candidates, not saved or verified contracts.
3. Resolve real database metadata for query/update node `tableId` values. Public fields use
   `propertyName`, documented types, descriptions and confirmed constraints. An object schema with
   empty `properties` is not a completed metadata-backed contract; resolve missing evidence or
   retain an explicit unresolved item. Scripts, dynamic SQL and remote calls may remain uncertain.
4. Reconcile candidates with actual request reads, validation, consumer payloads and end-node output.
   Query/path/cookie/header descriptors go in `params`; JSON body properties go in `requestBody.schema`.
   Authentication headers remain platform-owned, not business input fields.
   Preserve real pagination (`objList`, `pageDesc`), detail shapes, SQL aliases and binary returns.
   Do not infer requiredness, enums, read-only effects or business constraints from names/examples.
5. For metadata-only changes, call `api_save_contract_metadata` with `fileId` and explicit
   `reviewedMetadata`. It accepts selected `params`, `requestBody`, `responses`, `optDesc`, `fakeData`:
   - Omitted fields retain their current values; supplied arrays/objects replace that entire field.
     Include all intended descriptors in a supplied array, not only the changed element.
   - `params: []`, `responses: []`, `requestBody: null`, or empty `optDesc` / `fakeData` strings
     explicitly clear that field. Follow the advertised schema for descriptor shapes.
   - `optDesc` describes actual purpose and limitations. `fakeData` is text; JSON examples must be
     JSON text matching the confirmed response. Examples do not establish response semantics.
   - Saving requires at least one reviewed field; it does not auto-adopt inferred schemas.
   The tool merges into the current backend draft and preserves graph, permissions and unrelated fields. It creates
   no Swagger/OpenAPI snapshot. For graph changes use the normal artifact workflow with canonical
   metadata included; do not replay both save paths for the same edit.
6. Require independent draft readback before recording the change as saved and verified. If save
   or readback is uncertain, read the target draft before retrying; do not re-create the API.
   Compare submitted canonical fields and unresolved items, then update the task plan.
7. Draft verification is not publication or business acceptance. `/dde/meta/{optApiId}` renders
   an `ApiDocView` from the formal API; MCP descriptions derive from the same formal metadata.
   Formal does not prove publication: the document endpoint reads OptApiInfo without a publishTime
   filter. Read-only document inspection does not require publishing first. Draft edits alone do
   not update that formal view. Authorized publication follows its own lifecycle; the formal
   PUT /dde/meta/{id} metadata endpoint updates both formal and draft metadata, so do not use it
   as a shortcut for draft-only edits. Do not execute side-effectful APIs to guess schemas.
