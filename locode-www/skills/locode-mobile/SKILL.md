---
name: locode-mobile
description: Creates, reviews, converts, and validates Locode mobile PageSchema JSON files for .mobile.json pages using Ant Design Mobile contracts, mobile-first layouts, mobile list/form/detail workflows, and PC page to mobile page component conversion.
---

# Locode Mobile

Generate `.mobile.json` / `docType: "mobile"` with `surface: "mobile"`. Share PageSchema,
ContextValueSchema and ActionChains with `locode-page`; use the components registered for mobile.
Preserve existing document ids and page metadata; allocate new ids using
`skill://locode/references/artifact-identity.md`.
Ordinary generation does not require ontology. Menu visibility is not API data permission.

Use this route when mobile output is explicitly requested or when editing an existing mobile
target. New pages without an explicit surface requirement default to PC through `locode-page`;
do not infer mobile scope from approval/personnel use cases, examples or an open mobile page.
Explicit mobile-only scope creates only the requested mobile pages. Explicit PC-and-mobile scope
uses independent document IDs, corresponding navigation and separate acceptance for each surface.
Preserve an existing target's surface on edits unless conversion is explicitly requested; this
rule does not convert existing mobile pages to PC. Use
`skill://locode/references/business-delivery-workflow.md` for source records and conflicting choices.

## Mobile contract guidance

Consult `references/mobile-page-schema.md`, `references/mobile-patterns.md` or
`references/runtime-rules.md` for missing contract details; current recipes/contracts need not be
read again solely because they are linked. Use the phone viewport preset (375px unless the
project specifies another), a single top header zone (`SafeArea(top)` + `NavBar` or `*-header` row)
with `{ "type": "navigate", "back": true }` so standalone H5 has title/back while `mobile-shell`
auto-strips the duplicate header and drives native title/back, one scrollable content area, and
`SafeArea(bottom)` at the bottom of every full-viewport shell (`100dvh`/`100vh`) or fixed bottom
action bar with comfortable bottom margin/padding above the system gesture bar. Do not substitute
desktop Table, Drawer, Typography, or desktop grid layouts.

Keep business `description`, requirement-backed `aliases`, and native `paramsSchema` fields.
When defining inputs, prefill, or converting a PC page, read `references/page-input.md`; preserve the
existing state owner and Form/event flow. Initialize once per opening, not on render/option refresh.

## Select only the relevant route

- List: `references/recipes/golden-list.md`, `references/list-rules.md`, then
  `references/recipes/mobile-list.md`, `references/recipes/mobile-search-filter.md`, and
  `references/recipes/mobile-infinite-scroll.md` for the requested record/search/paging behaviors.
- Form: `references/recipes/golden-form.md`, `references/form-rules.md`,
  `references/recipes/mobile-form.md` and `references/recipes/mobile-submit.md`.
- Detail: `references/recipes/golden-detail.md` and `references/recipes/mobile-detail.md`.
- CRUD navigation or mutations: also read `references/route-workflow.md` for real page/key mapping,
  mutation results, cached parent refresh and preservation of scroll/filter/paging state.
- Overlays: `references/overlay-rules.md` and the selected mobile component contract.
- PC conversion: `references/conversion/pc-to-mobile.md`; PC Modal/Drawer/Popconfirm/Popover or
  dropdown actions also require `references/conversion/pc-overlays-to-mobile.md`.
- Expressions/callbacks: `references/recipes/runtime-context.md`; typed params/state/methods:
  `skill://locode-page/references/recipes/context-schema.md`. Use `locode-flow` before non-trivial
  method/watcher/lifecycle/callback ActionChains.

Select components from `references/components/index.md`, then read only the selected contracts
and their linked usage rules. Read `references/recipes/index.md` for other recipes. Use local
`references/examples/index.md` and the selected example before opening official docs on demand.
Do not load every component or run maintenance generators as part of page generation.

## Delivery and validation

For unfamiliar saving/recovery use `skill://locode/references/live-mcp-progressive-workflow.md`.
Ordinary workspace saving does not require another validate/stage/commit chain; use diagnostics and
independent native readback when needed, and verify the mobile behavior required by the task.
`artifact_validate` accepts mobile contract audits; draft success is not publication or runtime proof.

Use `references/checklist.md` or `references/validation-rules.md` for unresolved checks. Web/IndexedDB/virtual
`/workspace`, or uncertain filesystem access: inspect available files manually, report every issue
and the checks still unverified; never run a local validator there. In real local cwd the available checker is
`node <locode-skill-dir>/scripts/validate-locode-json.mjs <output-root>` from the locode Skill. It uses
the shared mobile contract and reports all issues as reminders, without blocking saving or publication.
A zero exit means inspection completed, not that the report is empty.
