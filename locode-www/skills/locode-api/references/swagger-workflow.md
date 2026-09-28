# Swagger workflow

Read only when generating, refreshing, or checking Swagger documentation. For a business-contract
audit across existing APIs, use [batch-contract-audit.md](batch-contract-audit.md) as well.
Read [api-gateway-schema.md](api-gateway-schema.md) for the separate runtime discovery contract.

When generating or refreshing Swagger for an existing Gateway API:

1. Call `context_get` first to confirm the current application and permissions.
2. Call `swagger_read_api_context` for the target API before saving anything.
3. Review `requestSchema`, `responseSchema`, `nodeSchemas`, `schemaSources`, `unresolvedNodes`, and
   `warnings`. For `query` and `update` nodes, the context must include database metadata resolved
   from the node `tableId`; public fields use metadata `propertyName`, type, description, primary
   key, and required status.
4. Treat a metadata-backed request or response with `properties: {}` as incomplete. Do not call it
   generated merely because the outer schema has `type: "object"`; fix metadata resolution or
   retain a clear warning explaining why fields cannot be inferred.
5. Confirm list responses use `objList` and `pageDesc.pageNo/pageSize/totalRows`, detail responses
   use one metadata object, SQL results preserve parsed aliases, and file endpoints use a binary
   response schema.
6. Call `swagger_save_api_document` only after reviewing the inferred context. The
   tool writes only `OptApiDraft.extProps.swagger`, preserves `extProps.params` and all custom
   fields, and must never write `extProps.openapi`.
   This does not populate the MCP contract. Reconcile `extProps.params`, `requestBody`, `responses`
   and evidence-based `x-agent.execution.effect` separately in the API document; preserve custom
   fields. Swagger success alone does not prove business-assistant readiness.
7. Do not execute save, delete, approval, stock, or other side-effectful APIs to guess response
   fields. Unsupported scripts, dynamic SQL, and remote calls remain explicit warnings.
