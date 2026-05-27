# Scenario Index

Read only the scenario recipe that matches the page being generated or improved.

- `list-page.md`: record management, query tables, batch operation pages, member management.
- `form-page.md`: create/edit pages, settings, grouped forms, long forms.
- `detail-page.md`: object detail, approval detail, audit detail, read-only summaries with operations.
- `dashboard-page.md`: KPI overview, operational dashboard, monitor screen inside an admin app.
- `analysis-dashboard.md`: data analysis pages with filters, metrics, chart matrix, and detail table.
- `workbench.md`: application home page, role homepage, personal workspace.
- `empty-exception-state.md`: no data, no permission, load failure, partial failure, and first-use empty states.

Default selection:

- CRUD record management: read `list-page.md`, then optionally `empty-exception-state.md`.
- Add/edit module: read `form-page.md`.
- View module: read `detail-page.md`.
- Data page with charts: read `dashboard-page.md` or `analysis-dashboard.md`, not both unless the user asks for both overview and analysis.
- Home page: read `workbench.md`.
