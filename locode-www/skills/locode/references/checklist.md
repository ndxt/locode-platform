# Locode integration checklist

Use before finalizing a business set. Apply domain checks only to the changed artifacts; do not
load every Skill. Single-artifact work uses its own checklist and the relevant references below.

- When a plan is part of the assignment, it describes the agreed work, completion conditions,
  dependencies, unresolved decisions and next work. Numbering is optional. Reconcile coverage and actual targets
  using `cross-domain-acceptance.md`; neither successful tools nor checked todos prove completion.
- Completed artifacts have actual current-version backend readback. When progress updating was
  assigned, verify that ordinary document save separately; no update is required after every batch.
  Generated/local, draft, metadata/published and runtime evidence are
  separate. Unsupported or unobserved checks remain explicit.
- Artifacts belong to their business capability folders. Plans use the developer's chosen folder;
  default CRUD does not create approval, batch operations or built-in user/org/role capabilities.
- Stored custom data has the required DB design/metadata. Metadata API nodes use actual
  `metadataTableId`, never ER graph/draft/physical table IDs. Reconcile all runtime references using
  `artifact-identity.md`, including real primary keys, `propertyName` and read-only display fields.
- The requested vertical behavior has its needed APIs and pages; reused implementations count
  only after inspection. A list page need not display every detail property. Approval dependencies
  are checked only when requested, including handling page, assignment and state writeback.
- Live visible entries use ModuleInfo `pageCode`; offline menus use one application-level menu
  document unless the user specified otherwise. Link visible list/todo/dashboard pages, not modal
  forms or workflow definitions. Use already granted scope authorization without asking again.
- Page/API method, request location and result shape match: GET/DELETE use `params`, supported
  POST/PUT bodies use `data`; detail results are not forced into list envelopes. Confirm the
  actual contract rather than inferring payload shape from an operation's name.

## Domain review routes

Read only the matching resources; current component/node contracts remain the source of truth.

| Changed artifact                       | Checklist / specialized acceptance                                                                                                    |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| DB metadata or structure               | `skill://locode-db/references/checklist.md`                                                                                           |
| Gateway API                            | `skill://locode-api/references/checklist.md`; runtime checks use `skill://locode-api/references/semantic-acceptance.md`                 |
| PageSchema                             | `skill://locode-page/references/checklist.md`; visible admin pages also use `locode-page-theme`                                       |
| Mobile page                            | `skill://locode-mobile/references/checklist.md`                                                                                       |
| Explicit React/TSX page                | `skill://locode-react-page/references/live-workflow.md`                                                                               |
| Page ActionChain / workflow / instance | The matching section of `skill://locode-flow/references/checklist.md`                                                                 |
| Menu                                   | `skill://locode-menu/references/checklist.md`                                                                                         |
| Ontology-derived work                  | `skill://locode-ontology/references/context-generation.md`; shared mapping and semantic layers remain in `cross-domain-acceptance.md` |

Use `validation-rules.md` for validator diagnostics/limits, not as another copy of the domain
checklists. Report only checks actually run against current results; retain any remaining scope.
