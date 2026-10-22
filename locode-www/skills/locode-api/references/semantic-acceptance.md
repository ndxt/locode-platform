# API semantic acceptance

Use for runtime acceptance of the requested action. Compare its inputs/outputs, validation,
authorization and persisted effects with canonical `extProps.params/requestBody/responses`,
`optDesc`, `fakeData`, metadata identities and actual SQL/script conditions. API names or HTTP
methods alone do not establish effect, permission or response shape.

Use authorized direct API probes or manual verification against the selected version; saved
Test Center cases are optional. Use `api-test-workflow.md` when the developer requests saved-case
work, not as a prerequisite for development or acceptance. Preserve explicitly agreed or
registered checks; unavailable evidence remains unverified. Cover the required successful case
and meaningful invalid-input/forbidden-state or access cases where in scope. Assert actual
HTTP/business results, response paths and persisted
values; do not fabricate a success envelope. For transactions verify data after failure rather
than treating an error response as rollback evidence. Retain returned cleanup IDs even when a
successful write fails a later acceptance assertion; read uncertain outcomes before retrying.

Check that the current published metadata generates the expected dynamic `/dde/meta/{id}`
description when documentation acceptance is required. Draft readback is not published Swagger
verification, and no separate static Swagger copy should be saved.
