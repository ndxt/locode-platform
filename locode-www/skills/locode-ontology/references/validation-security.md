# Validation and acceptance

Structural schema validity, semantic references, source freshness, implementation contracts, publish eligibility and business approval are separate checks. Use backend `ontology_validate` and `ontology_drift` for live diagnostics. A tool returning successfully does not mean diagnostics are empty or publication is allowed.

Local repository verification currently uses `document/platform/scripts/Run-OntologyTests.ps1` (see the platform test environment document). Stage5 fixture regression verifies validators and persistence; it is not a CLI for arbitrary ontology documents. Arbitrary-file offline validation and machine-readable schema delivery remain separate development items; do not represent a syntax-only JSON parse as full validation.

Publication requires current draft revisions, authorized review and any current warning confirmation receipt. Do not reuse stale receipts after source/draft changes, invent reviewer identities, or bulk-change inferred to verified. Automated isolated fixtures may simulate review only in their test data.

Context filtering excludes inaccessible objects, sensitive hidden properties and unconfirmed definitions. Reading a definition grants no permission to read object instances, execute commands, change policy or publish. Do not recover hidden fields from other tools. Report stable diagnostic codes and paths, without tokens, connection credentials or Java stack traces.

Acceptance evidence must distinguish local contract tests, real HTTP/MCP consumption, and a business execution loop. Stage5 database tests use simulated workflow events; a complete approval loop requires actual login, request creation, workflow start, assignment, approval, terminal state and record verification. Preserve postponed items as pending.
