# Locode Reference Index

Use this index to load only the reference files needed for the current task.

## Routing

- Read `core-spec.md` for database, metadata, API, menu, ids, directories, and file naming.
- Read `page-dsl.md` for pages, form/table binding, events, modal behavior, module references, page methods, and parameter passing.
- Read `examples.md` when generating new files or when unsure about exact XML shape.
- Read `checklist.md` before finalizing generated files or reviewing existing files.
- Read `validation-rules.md` when script execution is unavailable or when interpreting validator failures.

## Fast Path

- Full application generation: read `core-spec.md`, `page-dsl.md`, `examples.md`, then `checklist.md`.
- Page-only change: read `page-dsl.md`, then `examples.md` if a concrete pattern is needed.
- Review or repair task: read the relevant spec file plus `checklist.md`, then use the bundled skill validator when Node execution is available.

## Source of Truth

The detailed rules are derived from `prompts/lowcode.md`. Prefer these reference files during Skill execution because they are split for faster loading and more reliable generation.
