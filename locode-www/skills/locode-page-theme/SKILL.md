---
name: locode-page-theme
description: Guides visual layout, spacing, density, and Ant Design-style admin page composition for Locode PageSchema JSON. Use when improving list pages, form pages, detail pages, dashboards, analysis pages, workbenches, empty states, or other backend management pages after locode-page has established the page structure and behavior.
---

# Locode Page Theme

Use this skill to make Locode PageSchema admin pages more polished without changing their runtime behavior. Keep structure, state, methods, API wiring, nested modules, and validation with `locode-page`; use this skill only for visual composition, component choice, spacing, density, and style snippets.

## Workflow

1. Use `locode-page` first to establish the PageSchema role, fields, data flow, and behavior.
2. Read `references/theme-principles.md` before changing page layout or style.
3. Read `references/scenarios/index.md`, then read only the scenario recipe matching the requested page.
4. Read `references/component-style-map.md` before selecting visual components.
5. Apply style through existing component props and `props.style`; do not introduce global CSS, new components, or runtime conventions.
6. Return one complete PageSchema only when the user asks for a page file. Theme fragments are guidance, not standalone page documents.
7. Validate the final page with `locode-page`, because this skill does not replace PageSchema validation.

## Hard Rules

- Do not define page methods, watchers, lifecycle logic, data requests, nested page identifiers, or dialog open/close behavior in this skill.
- Do not invent components. Use only components listed in `locode-page/references/components/index.md`, then read the matching contract before generating final JSON.
- Do not wrap cards inside cards. Use adjacent cards for sections, repeated KPI blocks, dashboards, and genuinely framed panels.
- Do not create marketing heroes, decorative gradient blobs, large illustration-led layouts, or one-hue decorative palettes for backend management pages.
- Keep operational pages dense and scannable: tables first for records, forms for input, descriptions for detail, cards/statistics/charts for summary and analysis.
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
