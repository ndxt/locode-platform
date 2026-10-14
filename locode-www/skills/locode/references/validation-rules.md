# Locode validation rules

Use for validator diagnostics or checks without a local filesystem. Final integration review uses
`checklist.md`; domain schemas/checklists own their detailed rules instead of repeating them here.

## Execution and evidence

- Web/browser-only/IndexedDB and virtual `/workspace` paths are not real local files. Use available
  host validators and inspect current documents; never invoke a local script or another agent just
  to simulate a filesystem check. Report the actual checks, versions and findings.
- With real local files, run `node <locode-skill-dir>/scripts/validate-locode-json.mjs <output-root>`.
  Report script success only after a successful exit. The aggregate checker expects a closed
  business output set with page files; standalone domain work uses that domain's validator.
- The aggregate checker covers common JSON structure, document/graph ID uniqueness, page/API/flow
  references and selected page layout/action mistakes. It is not the complete schema or runtime
  engine. Passing it does not establish business completeness, visual quality, SQL correctness,
  authorization, backend persistence or publication.
- Its static page/API references must resolve within the supplied files. For an external target,
  obtain the authoritative file/readback or record that remote verification separately; do not
  rewrite the real ID or fabricate a local stub to make a closed-set check pass.
- Metadata `query`/`update.config.tableId` must be read from the actual target DB context. The
  script explicitly leaves backend metadata identity/publication unverified. Matching an ER graph
  node ID does not establish either. See `artifact-identity.md` for all identity namespaces.

## Route a diagnostic to its owner

Read only the matching reference and actual affected contract. Fix the saved implementation,
then rerun the relevant check; do not weaken requirements or change unrelated content.

| Diagnostic                                                                                 | Authoritative review                                                                                  |
| ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| Page fields, body, methods, dialogs, bindings, Form collection, layout or deprecated props | `skill://locode-page/references/validation-rules.md` and the exact selected component/action contract |
| Gateway nodes/ports/expressions, request/result fields, metadata or SQL binding            | `skill://locode-api/references/validation-rules.md`                                                   |
| DB columns, keys, graph relations or draft/runtime source                                  | `skill://locode-db/references/validation-rules.md`                                                    |
| Page ActionChains, workflow topology, assignment, branches or instance IDs                 | `skill://locode-flow/references/validation-rules.md`                                                  |
| Menu structure, parent/child references and visible entry                                  | `skill://locode-menu/references/validation-rules.md`                                                  |
| Mobile page structure and interaction                                                      | `skill://locode-mobile/references/validation-rules.md`                                                |
| Ontology structure, source freshness, reviewed semantics and publication                   | `skill://locode-ontology/references/validation-security.md`                                           |

The selected plan retains unresolved semantic/runtime checks according to `cross-domain-acceptance.md`.
Do not report zero defects for pages, APIs or flows that were not observed.
