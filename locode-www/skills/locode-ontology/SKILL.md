---
name: locode-ontology
description: Designs and reviews Locode business ontology models and consumes published object/action context when generating artifacts for an application that uses ontology.
---

# Locode Ontology

Use for business object modelling or artifact generation with an existing ontology. Ontology is optional: when the application has no ontology, or the user chooses to omit it, continue the ordinary API/DB/Page/Flow workflow. Do not create a model merely to satisfy this skill.

Design starts from requirements and domain knowledge. Model objects, actions, relationships,
states and permissions before generating tables, APIs, pages and flows. An action does not need
an existing implementation: omit `implementation` when pending. Never invent an API ID, hide
design actions in extension fields, or require runtime readiness for model confirmation or model
publication. Validate bindings when supplied. Model publication is not execution authorization.

## Discover before generating

1. Read current application/module context and existing artifacts. For design work, read the selected ontology document by its actual file ID and follow its requirement/source references; preserve its draft revision and review evidence. An unpublished model can guide design. For published definition discovery, use `ontology_scope` to obtain the storage `ontologyId`; never infer it from a table name or copy another application's identifier. In Preview the current route supplies the module when available; otherwise pass `moduleId` explicitly.
2. Inspect available tool schemas. Use `ontology_summary` with the business keyword, then `ontology_full` for a selected object and `ontology_neighborhood` only for needed relationships. Use `ontology_schema` when generating or validating definitions. Use the advertised parameter limits rather than a copied parameter table.
3. Keep the returned `ontologyId`, `version`, `sourceVersion`, and truncation indication with the generation evidence. Confirm that scope discovery and detailed context report the same version before generating. A truncated or denied response does not prove an object is absent. Refine the query; never bypass the filter through direct database reads.
4. Reuse the approved object identity, property meaning and action contract when proposing API/DB/Page/Flow changes. Definition discovery grants neither business data access nor action execution.
5. For draft review use `ontology_validate` and `ontology_drift` within the current application/module. Their diagnostics are draft evidence, not a published contract. Never mark inferred items verified solely to clear warnings.
6. When the user requests generation from a model, preserve that input throughout error recovery. If `modelBasis` review/hash/revisions or field mappings fail validation, reread the selected ontology file with `mcp__locode_file__read`, correct the evidence and retry. Do not remove `modelBasis` or `modelElementRef` to bypass the check, and do not substitute published scope discovery for reading the selected draft. Report missing or unapproved evidence as a blocker. Ordinary generation without a model remains available when the task does not require one.

## Write large models incrementally

When creating or updating an ontology document from a requirement document, do not emit the
whole model in one huge Write/Edit call. Write the document skeleton (objects with identifiers
and key fields) first, then add properties, actions, relations, and states through several
targeted edits. Keep each tool call payload small: streamed JSON arguments of many thousands of
characters are frequently corrupted before they reach the platform, and a corrupted call is
rejected without executing.

## Compare against the agreed scope

- For model-backed generation, read `references/context-generation.md` and persist the mapping
  from requirement/model elements to actual DB fields, page bindings, DDE API nodes and workflow
  transitions, together with validation and saved-content evidence. Reading the model alone is
  not proof that generation used it. Long tasks also follow the `locode` durable task workflow.
- Every required change needs a confirmed requirement/model rule, the affected artifact and property/node, and an observed mismatch. Separate verified gaps, checks still pending, and optional improvements.
- Check each artifact's purpose. A master-record query page need not show every detail property; inspect an existing detail/form artifact before claiming it is missing or proposing another one.
- A fixed business value does not by itself require a non-null database column. Compare the actual write contract and confirmed model constraints; do not silently strengthen required fields or other rules.
- Preserve existing IDs and unrelated manual layout/labels. A rule already implemented should be reused. If evidence is missing or access is denied, report it as unverified rather than absent.

## Read only what the task needs

- Model identity, sources and relationships: [references/objects-actions.md](references/objects-actions.md).
- Retrieval evidence and generation handoff: [references/context-generation.md](references/context-generation.md).
- Validation, confirmation and permissions: [references/validation-security.md](references/validation-security.md).

For local files, validate with
`node <skill-dir>/scripts/validate-ontology-json.mjs <file-or-directory> --schema <canonical-schema-file>`.
The script auto-detects the platform repository schema when run inside this repository. In a live
workspace, obtain the current schema with `ontology_schema` and save it only as a temporary validation
input, outside generated application artifacts.

In Web/virtual workspaces, read these references using their exact `skill://locode-ontology/references/...` URI through the resource reader. Do not run local commands in a virtual workspace.
