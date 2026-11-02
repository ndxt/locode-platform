# Locode validation rules

Use for validator diagnostics or checks without a local filesystem. Final integration review uses
`checklist.md`; domain schemas/checklists own their detailed rules instead of repeating them here.

## Execution and evidence

- Web/browser-only/IndexedDB and virtual `/workspace` paths are not real local files. Use available
  host validators and inspect current documents; never invoke a local script or another agent just
  to simulate a filesystem check. Report the actual checks, versions and findings.
- With real local files, run `node <locode-skill-dir>/scripts/validate-locode-json.mjs <output-root>`.
  It accepts one file or a directory and uses the same schema validateDocument rules as the editor
  and MCP for PC/mobile pages, APIs and standalone flows. All diagnostic results are reported.
  Exit 0 means inspection completed; include its issues rather than claiming no problems. Only
  IO/JSON/inspection failures produce a nonzero exit. Problems do not block saving or publication.
- This is the only definition-check CLI; domain Skills point here and do not maintain their own
  checks or compatibility entry points. DB/menu and ontology keep their actual domain tools.
- Checks read the current document, without closed-output-set assumptions, cross-file type inference,
  resource queries or SQL/script analysis. Runtime, visual and semantic review remain separate;
  do not invent a second checker or local target stubs to make the report empty.
- Metadata `query`/`update.config.tableId` must be read from the actual target DB context. The
  script explicitly leaves backend metadata identity/publication unverified. Matching an ER graph
  node ID does not establish either. See `artifact-identity.md` for all identity namespaces.

## Route a diagnostic to its owner

Read only the matching reference and actual affected contract. Fix the saved implementation,
then rerun the relevant check; do not weaken requirements or change unrelated content.

| Diagnostic                                                                                   | Authoritative review                                                                                  |
| -------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Page structure, contract required fields, visibility and local method/data-source references | `skill://locode-page/references/validation-rules.md` and the exact selected component/action contract |
| Gateway structure, contract required fields, ports and reachability                          | `skill://locode-api/references/validation-rules.md`                                                   |
| DB columns, keys, graph relations or draft/runtime source                                    | `skill://locode-db/references/validation-rules.md`                                                    |
| Page ActionChains, workflow topology, assignment, branches or instance IDs                   | `skill://locode-flow/references/validation-rules.md`                                                  |
| Menu structure, parent/child references and visible entry                                    | `skill://locode-menu/references/validation-rules.md`                                                  |
| Mobile page structure and interaction                                                        | `skill://locode-mobile/references/validation-rules.md`                                                |
| Ontology structure, source freshness, reviewed semantics and publication                     | `skill://locode-ontology/references/validation-security.md`                                           |

The selected plan retains unresolved semantic/runtime checks according to `cross-domain-acceptance.md`.
Do not report zero defects for pages, APIs or flows that were not observed.
