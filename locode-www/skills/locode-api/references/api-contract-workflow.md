# API contract and description enrichment

Use for concrete API metadata enrichment, inference or review. Use the shared
[canonical metadata](api-contract-metadata.md) for missing field-location/formal-draft details.
For a requested batch also read [batch-contract-audit.md](batch-contract-audit.md).

1. Reuse known application/target identity; use `context_get` or file_search only for missing facts.
   The compact index is not permission evidence; target tools enforce actual access.
2. Call `api_read_contract_context`. Compare current `canonicalMetadata` with `requestSchema`,
   `responseSchema`, `nodeSchemas`, `schemaSources`, `unresolvedNodes`, and `warnings`.
   Inferred schemas are candidates, not saved or verified contracts.
   For a chat parameter card, inspect `agentForm`. It checks the canonical draft inputs.
   When `supported` is false, report the field `path` and `reason` and use a business page.
3. Resolve real database metadata for query/update node `tableId` values. Public fields use
   `propertyName`, documented types, descriptions and confirmed constraints. An object schema with
   empty `properties` is not a completed metadata-backed contract; resolve missing evidence or
   retain an explicit unresolved item. Scripts, dynamic SQL and remote calls may remain uncertain.
4. Reconcile candidates with actual request reads, validation, consumer payloads and HTTP output.
   Check the active end-node output mode and platform wrapping as defined in the canonical metadata
   reference; an inferred business-result schema alone does not describe the complete HTTP response.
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
     Native fake output adds no code/data wrapper: include one only when the actual HTTP response
     uses it. `API_EXAMPLE_SCHEMA` diagnoses a literal example mismatch; transformed examples or
     unresolved schemas require native observation, and local checks do not prove format/business rules.
   - Saving requires at least one reviewed field; it does not auto-adopt inferred schemas.
     The tool merges into the current backend draft through the editor's versioned workspace commit,
     preserving the existing node, graph, permissions and unrelated fields. It creates
     no Swagger/OpenAPI snapshot. For graph changes use the normal artifact workflow with canonical
     metadata included; do not replay both save paths for the same edit.
6. Require the native workspace receipt and independent draft readback before recording a verified save.
   An explicit rejected 403 is a permission failure, not unknown persistence; do not guess extra fields
   such as `x-agent` into reviewedMetadata. If the operation remains unknown, read the target draft
   and use `artifact_commit` with the reported original stageId to read its native operation receipt;
   do not create another metadata save or re-create the API. Confirmed writes are never repeated.
   Compare submitted canonical fields and unresolved items, then update progress if that was assigned.
7. Follow the canonical metadata's formal/draft and authorization boundaries. Do not publish,
   change formal metadata or execute business writes just to infer documentation.
