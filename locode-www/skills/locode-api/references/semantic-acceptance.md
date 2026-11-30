# API semantic acceptance

Use for runtime acceptance of the requested action. Compare its inputs/outputs, validation,
authorization and persisted effects with canonical `extProps.params/requestBody/responses`,
`optDesc`, `fakeData`, metadata identities and actual SQL/script conditions. API names or HTTP
methods alone do not establish effect, permission or response shape.

Use authorized direct API probes or manual verification against the selected version. Preserve
explicitly agreed checks; unavailable evidence remains unverified. Cover the required successful
case and meaningful invalid-input/forbidden-state or access cases where in scope. Assert actual
HTTP/business results, response paths and persisted
values; do not fabricate a success envelope. For transactions verify data after failure rather
than treating an error response as rollback evidence. Retain returned cleanup IDs even when a
successful write fails a later acceptance assertion; read uncertain outcomes before retrying.

Check that the current published metadata generates the expected dynamic `/dde/meta/{id}`
description when documentation acceptance is required. Draft readback is not published Swagger
verification, and no separate static Swagger copy should be saved.

For a Gateway attachment, read `structuredContent.result.file` (stdio) or `ToolResult.data.file`
(embedded runtime). Text `content` contains metadata and a base64 location, not the complete file.
Decode `file.base64` once and compare its raw byte length and SHA-256 with `byteLength` and `sha256`;
then inspect the requested file format and business content. A safe `fileName` (or `download.bin`
when unavailable) is metadata, not an authorized local output path. File delivery alone does not
prove that the workbook rows or other business output are correct.

The delivery bound is 1 MiB = 1048576 raw bytes, before base64 expansion.
`GATEWAY_RESPONSE_TOO_LARGE` returns no partial file. Execution may already have completed; do
not replay the API to retrieve missing bytes after a size limit, cancellation or uncertain result.
Preserve HTTP/business diagnostics, including JSON error envelopes mislabeled as attachments.
