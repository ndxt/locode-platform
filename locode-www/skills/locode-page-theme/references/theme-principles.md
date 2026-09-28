# Theme Principles

Use these rules after `locode-page` has already fixed the PageSchema shape and behavior.

## Sources

- Ant Design Layout: https://ant.design/docs/spec/layout/
- Ant Design List Page: https://ant.design/docs/spec/research-list/
- Ant Design Form Page: https://ant.design/docs/spec/research-form/
- Ant Design Detail Page: https://ant.design/docs/spec/detail-page/
- Ant Design Visualization Page: https://ant.design/docs/spec/visualization-page/
- Ant Design Workbench: https://ant.design/docs/spec/research-workbench/

## Layout Rhythm

- Use an 8px rhythm: `8` for tight inner gaps, `12` for compact form/table groups, `16` for normal section gaps, `24` for page padding or dashboard gaps.
- Use `Row`/`Col` when the layout needs a 24-column grid. Prefer `span: 6` for four KPI cards, `span: 8` for three columns, `span: 12` for two columns, and `span: 24` for full-width blocks.
- Use `Flex` or `Space` for toolbars and action groups. Use `Container` for vertical page shells.
- Set root page surfaces to a quiet neutral background such as `#f5f7fa`; keep content panels white.
- Keep long pages scannable by stacking from summary to filters to primary content to secondary details.

## Visual Hierarchy

- Backend pages should feel quiet, utilitarian, and work-focused.
- Put the most important summary, task, or table above the fold.
- Use title sizes sparingly: section titles around `16`, compact panel titles around `14`, body text around `14`, secondary text around `12`.
- Use semantic accents for status only: success `#52c41a`, warning `#faad14`, error `#ff4d4f`, processing `#1677ff`, neutral text `#5f6b7a`.
- Avoid oversized hero text, decorative illustrations, ornamental gradients, bokeh, and one-note color themes.

## Cards And Panels

- Use cards for independent topics: KPI blocks, dashboard panels, grouped form sections, detail groups, and repeated list cards.
- Do not nest cards. If a card needs internal separation, use `Divider`, `Row`, `Col`, or typography instead.
- Keep card radius at `6` or `8` and use subtle borders or shadow. Avoid thick borders and heavy shadows.
- Prefer adjacent cards with consistent spacing over many differently shaped panels.

## Density

- List and management pages prioritize scan speed. Keep search forms compact, tables dense, and row actions predictable.
- Use `size: "small"` on `Card` and `Table` when the page has many fields or rows.
- Use `gap: 12` or `gap: 16` for most admin pages; reserve `24` for dashboards or page-level separation.
- Keep buttons in a stable order: primary create/save action first, then secondary actions, then destructive actions with danger styling.

## Responsiveness

- Use grid spans that degrade cleanly: four KPIs can become two columns, and chart panels can become full width on narrow screens.
- Give chart or table panels stable minimum heights so loading, empty, and populated states do not shift the page.
- Avoid viewport-based font sizes. Use fixed font sizes and responsive containers.
- Keep letter spacing at `0`.
