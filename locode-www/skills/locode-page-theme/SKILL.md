---
name: locode-page-theme
description: Default visual quality gate for visible Locode backend/admin PageSchema JSON. Use after locode-page when generating or reviewing list pages, form pages, detail pages, dashboards, analysis pages, workbenches, empty states, latest activity, operation logs, update records, Timeline sections, table row operation columns, Modal footer form workflows, or any backend management page that needs Ant Design-style layout, spacing, density, and visual hierarchy.
---

# Locode Page Theme

Use this skill to make Locode PageSchema admin pages production-quality without changing their runtime behavior. Keep structure, state, methods, API wiring, nested modules, and validation with `locode-page`; use this skill for canonical admin page templates, visual composition, component choice, spacing, density, and style snippets. For visible backend/admin pages, this skill is used by default after `locode-page`, not only when the user asks for "theme" or "visual polish".

## Workflow

1. Use `locode-page` first to establish the PageSchema role, fields, data flow, and behavior.
2. Read `references/theme-principles.md` before changing page layout or style.
3. Read `references/scenarios/index.md`, then read only the scenario recipe matching the requested page.
4. For standard backend list/form/detail pages, prefer the `locode-page` template generator shape and use the scenario recipe to verify the generated shell, panels, density, and special component choices.
5. Read `references/component-style-map.md` before selecting visual components.
6. Apply style through existing component props and `props.style`; do not introduce global CSS, new components, or runtime conventions.
7. Before finalizing, verify that list pages have vertical canonical layout, full-width search/table panels, toolbar inside the table panel, rendered fixed-right row actions, activity/history/update sections use `Timeline` when appropriate, and Modal-embedded forms keep save/cancel actions in the parent Modal footer.
8. Return one complete PageSchema only when the user asks for a page file. Theme fragments are guidance, not standalone page documents.
9. Validate the final page with `locode-page`, because this skill does not replace PageSchema validation.

## Hard Rules

- Do not define page methods, watchers, lifecycle logic, data requests, nested page identifiers, or dialog open/close behavior in this skill.
- Do not invent components. Use only components listed in `locode-page/references/components/index.md`, then read the matching contract before generating final JSON.
- For standard backend list/form/detail pages, do not free-compose the main skeleton. Use the canonical template shape: page shell, panels, density, and special sections are rules, not optional polish.
- Do not wrap cards inside cards. Use adjacent cards for sections, repeated KPI blocks, dashboards, and genuinely framed panels.
- Use AntD Card `props.variant` (`"outlined"` or `"borderless"`) for Card panel style; do not generate deprecated `props.bordered`.
- Do not create marketing heroes, decorative gradient blobs, large illustration-led layouts, or one-hue decorative palettes for backend management pages.
- Keep operational pages dense and scannable: tables first for records, forms for input, descriptions for detail, cards/statistics/charts for summary and analysis.
- Backend list pages must fill the available page height by default. The root page shell owns height, the search area is fixed-height content, the table panel is a flex column that fills remaining height, and the Table body scrolls internally with `scroll.y`. The Table itself must set `style.height: "100%"` in addition to `flex`, because AntD Table wrappers otherwise keep natural row height.
- Use `Timeline` for latest activity, operation logs, update records, progress records, approval opinions, and other time-sequence data unless the user explicitly asks for a tabular log.
- If a table exposes row operations, the operation column must render compact row buttons inside `Table.props.columns[].render`, set `fixed: "right"`, and include a stable width.
- Visible list delete and batch delete actions should use `Popconfirm` around the trigger button. Theme may adjust placement and button density, but must not turn visible delete actions into direct method calls without confirmation.
- Do not move, invent, or rewrite behavior ActionChains as component props. Theme edits may preserve or add `events`, but callback ActionChains must never be written as `props.onXxx` or `props.rowSelection.onChange`; nested callbacks use dotted event keys such as `events["rowSelection.onChange"]`.
- For forms embedded in a parent `Modal` through `Model`, the parent Modal footer owns save/cancel by default; do not add visible save/cancel buttons inside the child form unless requested.
- Prefer stable dimensions and responsive grids over viewport-scaled font sizes. Letter spacing stays `0`.
- Keep inline style values simple JSON primitives. Avoid function-valued style or component props unless the component contract explicitly supports them.

## Reference Index

- `references/theme-principles.md`: base layout rhythm, visual hierarchy, spacing, color, typography, and admin page constraints.
- `references/component-style-map.md`: local component-to-visual-role map for layout, tables, forms, details, dashboards, and feedback states.
- `references/scenarios/index.md`: scenario selector.
- `references/scenarios/list-page.md`: search, toolbar, batch hint, table shell, and operation-column visual rules.
- `references/scenarios/form-page.md`: basic, grouped, and complex form layout rules.
- `references/scenarios/detail-page.md`: summary header, grouped detail, operations, timeline, and detail table layout.
- `references/scenarios/dashboard-page.md`: KPI row, charts, ranking, and detail table dashboard structure.
- `references/scenarios/analysis-dashboard.md`: filter, metric, chart matrix, and data-detail analysis structure.
- `references/scenarios/workbench.md`: homepage workbench modules, shortcuts, to-do, focus, and activity layout.
- `references/scenarios/empty-exception-state.md`: empty, no-data, partial-error, and exception visual states.
