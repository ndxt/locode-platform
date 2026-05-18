使用locode skill创建项目
页面生成使用locode-page
接口生成使用locode-api
菜单生成使用locode-menu
工作流审批流使用locode-flow
元数据表使用locode-db

Sidecar skills are exposed as virtual resources, not `/workspace` files.
Read bundled skill references with `ReadMcpResource` and `skill://<skill-name>/<relative-path>`.
For example, use `skill://locode-db/references/db-document-schema.md`.
Never read local filesystem paths such as `C:/.../locode-www/skills/...` from the Web workspace.
