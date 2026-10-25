---
name: locode-ontology
description: Design or review Locode ontology models and use selected drafts or published object/action context for model-based artifact generation.
---

# Locode Ontology

Use for optional structured requirements analysis, requirements/implementation tracking or generation from an existing ontology. Ontology remains optional when the task does not require it. Model objects, actions, relationships, states and permissions from requirements; implementations may be pending. An absent implementation association is valid requirements design and produces no implementation-association warning. `ONT-IMPL-407` means **实现关联待核实 / Implementation association needs verification**, not that the action is unimplemented. Never invent API bindings, hide actions in extension fields, or require implemented actions for model review/publication. Publication is not execution authorization. Missing business keys, incomplete implementation and normal lifecycle terminal states/cycles do not block model publication; use the shared document report and preserve pending provenance rather than fabricating completeness.

For an application/module development framework, roadmap or plan (研发框架、研发方案、研发计划),
load `locode` and `skill://locode/references/sop-plan-guidance.md` first. Choosing ontology to improve
later generation is a planning decision, not a request to publish a model or to skip SOP tailoring.
Keep the selected model in that plan. A task limited to a model's design/edit/review stays here.

## Select the evidence path

- **Design or edit a draft:** read the selected document by its actual storage fileId, source requirements and revision; retrieve `ontology_schema` when the current canonical contract is missing or unclear. In embedded ShenBi, use the current workspace baseline and suitable Write/Edit on that same path; automatic workspace synchronization saves the document, and `mcp__locode_file__read` verifies its native body/identity. Follow `references/objects-actions.md`. The artifact batch tools do not accept ontology; repeated candidates/drift/validate calls and reviewed generators do not edit it. `ontology_schema` reads the structural contract; it does not validate the saved draft. Before live diagnostics, discover the exact `mcp__locode_ontology__validate` and `mcp__locode_ontology__drift` names with `ToolSearch` if absent from the current tool definitions, then use the actual application/module identity. Follow the save → native readback → current shared report → repair/report loop in `references/validation-security.md`; saving alone never completes validation. An unpublished draft can guide design; its diagnostics are not a published contract.
- **Discover published context:** obtain ontologyId from `ontology_scope` in the current application/module (explicit moduleId if the route lacks it). Use `ontology_summary` for a business keyword, then selected `ontology_full` and only needed `ontology_neighborhood`. Read `references/context-generation.md` for pagination, version consistency and handoff. Tool schemas define parameter limits; do not load all models by default.
- **Generate or compare artifacts from a model:** read `references/context-generation.md`, keeping actual input revision/hash or published version, requirement source, element ID and target field/node mapping. Use the selected draft's required review/hash/revisions for supported reviewed-draft routes; publication is required only for published-context discovery or an operation whose real contract requires it. Reading the model alone does not prove adoption. Use the consuming API/DB/Page/Flow Skill for its schema and save workflow.
- **Use reviewed draft generators:** read `references/reviewed-generation.md` for the supported lifecycle/approval/query tools and their explicit limits. Generated drafts are neither saved artifacts nor execution receipts.
- **Confirm or publish:** read `references/validation-security.md`. With the ontology file active, open the IDE bottom panel using **切换控制台** / **Toggle Console** or `Ctrl+J` outside an input, then select **校验与发布** / **Validation and publication**. This Model Review panel owns technical check → current design approval → native publication; it is not in the canvas More actions menu. Neither Browser nor stdio exposes a native ontology publish tool. Never pass an ontology document as `api` or `flow` to artifact publication. An unavailable publication route stays awaiting developer publication/blocked, not completed. Structural validity, semantic checks, source freshness, bindings, approval and publication evidence remain separate.

## Preserve scope and evidence

Keep observed ontologyId, version, sourceVersion and truncation flags. Verify discovery/detail versions agree. A truncated, empty or denied response is not proof of absence; refine authorized queries without bypassing visibility through DB or other tools. Definition access does not grant instance-data access or business action execution.

When the user chose a model, preserve that input through recovery. If modelBasis review/hash/revisions or modelElementRef fails validation, reread the selected draft with `mcp__locode_file__read` and correct its evidence. Never remove bindings to bypass validation or substitute published discovery for the selected draft. Missing/unapproved evidence blocks dependent changes; retain independent work and report unverified items honestly.

For large designs incremental skeleton/property/action/relation steps can help; choose useful batches within actual transport limits rather than a fixed write sequence. Preserve existing IDs and unrelated manual edits. Multi-stage delivery also follows `skill://locode/references/durable-task-workflow.md`.

## Validation environment

In local mode run `node <skill-dir>/scripts/validate-ontology-json.mjs <file-or-directory>`; its standalone runtime bundles the same TypeScript document validator and canonical Schema used by the IDE and ShenBi. In Web/virtual workspaces use `ontology_validate` for document checks against the existing workspace and `ontology_drift` only when external association facts need checking. Workspace file lists and cached bodies are reused; a missing or unreadable entry is unverified, not proof of deletion. Read the selected reference using its full `skill://locode-ontology/` URI through the resource reader. Report document validity, association verification, native saved identity and business acceptance separately.
