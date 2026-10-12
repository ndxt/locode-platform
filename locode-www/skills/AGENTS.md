使用locode skill创建项目
需求整理、领域资料检索、需求澄清和变更使用locode-requirements；完整应用开发由locode按业务交付流程路由。
页面生成使用locode-page
只有用户明确要求 React/TSX/代码页，或 JSON PageSchema 无法合理表达页面时，才使用 locode-react-page 生成 .page.tsx；默认仍使用 locode-page JSON。
Locode后台管理页面、列表页、表单页、详情页、看板页生成后必须使用locode-page-theme补齐页面壳、面板、密度、间距和视觉层级；完整业务系统默认使用theme，不需要用户额外要求“美化”或“主题”。
接口生成使用locode-api
菜单生成使用locode-menu
工作流审批流使用locode-flow
元数据表使用locode-db

Sidecar skills are exposed as virtual resources, not `/workspace` files.
Before reading bundled references, call `Skill <skill-name>` or read `skill://_catalog.md`.
Then use the exact `skill://` URI listed by the skill reference index or `ListMcpResources`.
Do not guess schema/reference names such as `api-document-schema.md` or `menu-schema.md`.
Read bundled skill references with `ReadMcpResource` and `skill://<skill-name>/<relative-path>`.
For example, use `skill://locode-db/references/db-document-schema.md`.
The default Web instructions are available as `skill://_instructions/AGENTS.md`; do not read `skill://<skill-name>/references/AGENTS.md`.
Never read local filesystem paths such as `C:/.../locode-www/skills/...` from the Web workspace.
