# 条件分支 — Usage

## Hard Rules

- Editor JSON writes branch rules on `config.conditions[]`; do not write `expression` directly on
  edges.
- Every condition must include stable `id`, readable `name`, boolean `expression`, and numeric
  `order`.
- Use explicit boolean expressions such as `node_sql.size > 0`, `${node_sql[0].stockNum} >= qty`, or
  functions like `isempty(...)` / `isnotempty(...)`; do not use raw SQL query array fields such as
  `node_sql.stockId`.
- Outgoing branch edges use `sourceHandle` equal to a condition `id`, or `sourceHandle: "else"` for
  fallback.
- Do not generate deprecated `conditions[].stepOrder`; save/sync writes backend edge `stepOrder`
  from `conditions[].order`.
