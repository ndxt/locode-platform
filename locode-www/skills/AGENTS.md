Locode应用/模块的研发框架、研发方案、研发计划和后续开发编排先使用locode，并按需读取skill://locode/references/sop-plan-guidance.md；即使用户选择本体增强生成，也保留这条规划路由，再使用locode-ontology处理相关模型。仅整理需求或仅修改本体时仍使用对应专业Skill，不扩成完整项目。
需求整理、领域资料检索、需求澄清和变更使用locode-requirements；完整应用开发由locode按业务交付流程路由。
新页面未指定终端时默认生成 PC 端 `.page.json`（`fileType:"page"`、`surface:"page"`），使用 locode-page；不必为默认选择另行询问。开发者明确要求仅移动端时使用 locode-mobile 生成 `.mobile.json`；明确要求双端时分别生成 PC 和移动端页面，使用独立文档 ID、对应导航并分别验收。修改已有页面保留其终端，不能按默认规则改型；已有明确终端要求与新指令冲突时先澄清。完整规则见 skill://locode/references/business-delivery-workflow.md 的页面终端选择。
只有用户明确要求 React/TSX/代码页，或 JSON PageSchema 无法合理表达页面时，才使用 locode-react-page 生成 .page.tsx；默认仍使用 locode-page JSON。
Locode后台管理页面、列表页、表单页、详情页、看板页生成后必须使用locode-page-theme补齐页面壳、面板、密度、间距和视觉层级；完整业务系统默认使用theme，不需要用户额外要求“美化”或“主题”。
接口生成使用locode-api，优先平台原生算子和最少必要节点，不重复已由所选平台能力执行的通用校验；默认不生成 Script，只有开发者明确指定使用或修改脚本时才选用，原生能力不足先说明缺口。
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
