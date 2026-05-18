使用locode skill创建项目
页面生成使用locode-page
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
