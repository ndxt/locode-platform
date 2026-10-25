---
name: locode-page-theme
description: Visual guidance for Locode backend/admin PageSchema JSON. Use after locode-page when generating or reviewing list pages, form pages, detail pages, dashboards, analysis pages, workbenches, empty states, latest activity, operation logs, update records, Timeline sections, table row operation columns, Modal footer form workflows, or any backend management page that needs Ant Design-style layout, spacing, density, and visual hierarchy.
---

# Locode Page Theme

Use for requested visual work or when page layout guidance is useful. It is not a mandatory
second Skill pass for every visible page or behavior edit. Use existing props and `props.style`
for layout, density and hierarchy; preserve state, methods, data requests, validation, module ids
and dialog behavior. Do not introduce global CSS, components or runtime conventions. Use the
contracted `Container.props.variant: "query"` for query condition layouts; its shared defaults
belong to the runtime and must not be copied into each page's styles.

## Progressive workflow

1. Establish the page role and behavior with `locode-page`.
2. Read `references/theme-principles.md`, `references/scenarios/index.md`, and only the matching
   scenario when needed. The standard shell/panels are useful defaults, not a fixed layout for every page.
3. Read `references/component-style-map.md` for component selection, then the selected contract
   from `skill://locode-page/references/components/index.md` and its linked usage rules.
4. Apply the scenario's visual checks. Return a complete PageSchema only when a page file is
   requested; style fragments are not standalone documents. Validate the final page with `locode-page`.

## Preserve behavior

- Keep ActionChains in `events`; nested callbacks use dotted event keys such as
  `events["rowSelection.onChange"]`, never callback chains in props.
- Preserve visible delete/batch-delete confirmation (`Popconfirm`). Do not replace it with a direct
  delete method call while restyling.
- In parent Modal/Model forms, save/cancel belongs to the parent footer by default; do not add
  duplicate child buttons. Preserve dialog opening/submission actions and the `locode-page`
  explicit-dismissal default: `mask: { "closable": false }`, `keyboard: false`, `closable: true`.
  Keep an explicitly requested dismissal exception; do not enable outside-click closing for style.
- Use existing, contracted components. Card uses `variant: "outlined" | "borderless"`;
  style values are simple JSON primitives unless the contract explicitly supports otherwise.
- Visual inspection and schema validation are separate evidence. Do not report rendered behavior
  or responsive states as verified without observing them.

List height/scroll/row-actions live in `references/scenarios/list-page.md`; form shells in
`references/scenarios/form-page.md`; detail/activity in `references/scenarios/detail-page.md`.
Other scenario paths are listed in the scenario index; load them only when selected.
