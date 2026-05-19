# Locode Reference Index

Use this index to load only the reference files needed for the current task.

## Routing

- Read `core-spec.md` for output directories, file name prefixes, platform built-in boundaries, database, metadata, API, menu, ids, and file naming.
- Read `page-dsl.md` for pages, form/table binding, events, modal behavior, module references, reusable form/detail pages, page methods, and parameter passing.
- Read `examples.md` when generating new files or when unsure about exact XML shape.
- Read `checklist.md` before finalizing generated files or reviewing existing files.
- Read `validation-rules.md` when script execution is unavailable or when interpreting validator failures.

## Fast Path

- Full application generation: read `core-spec.md`, `page-dsl.md`, `examples.md`, then `checklist.md`.
- Page-only change: read `page-dsl.md`, then `examples.md` if a concrete pattern is needed.
- Review or repair task: first decide the execution mode. In Web/browser-only or virtual `/workspace` mode, read the relevant spec file plus `checklist.md` and `validation-rules.md`, then validate manually inline. In cwd/local mode with a real filesystem output root, use the bundled validator after the checklist.
- Validator-only requests: do not call Agent/subagent. In Web mode, perform manual validation inline; in cwd/local mode, run the bundled validator only if Node can read the real output root.

## Source of Truth

Prefer these reference files during Skill execution because they are split for faster loading and reliable generation. They define the current Locode output contract used by the bundled validator.
