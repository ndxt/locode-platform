按当前任务选择相关Locode领域指导，复用已知资料、项目事实和用户授权。资料链接不是必读清单；已掌握当前合同或有足够配方时，不再逐个读取Skill、节点例子和检查表。规划/需求/本体只在任务需要时使用，不扩成完整项目或默认新增DB、页面、菜单、目录。

新页面未指定终端时默认生成 PC `.page.json`（`fileType:"page"`、`surface:"page"`），不必为默认选择另行询问；开发者明确要求仅移动端时使用locode-mobile；明确要求双端时使用独立文档 ID、对应导航并分别验收。修改已有页面保留其终端。PageSchema是普通页面建议，平台支持的React/TSX也可按任务使用，不要求额外理由token。theme、目录分组和中文命名是可选质量指导，沿用项目/用户选择。

接口优先适合的原生算子和最少节点；不重复平台已承担的鉴权、通用幂等或参数合法性检查。原生编排不合适时可用受支持Script并核实际运行合同，无需额外批准。业务规则、真实目标身份、CAS和作用域保护仍按实际合同执行。

普通Write/Edit会自动同步，不为已保存同版本内容追加validate/diff/stage/commit/read/tree打卡。独立目标可分组处理；只有实际依赖或共享编辑器导航需要串行。诊断按需，保存/发布/业务验收按真实证据区分；明确要求的独立读回和业务正反例仍需完成。未知写保留原操作回执，不盲重放；不因重复确认流程打断已授权工作。

Bundled references are virtual resources. Use an advertised `skill://<skill-name>/<relative-path>`
with the available resource reader (`ReadMcpResource`/`ReadSkillResource`). A known URI can be read
directly; use Skill or the catalog only to discover an unknown route. No mandatory Skill call is
needed first. Do not invent resource names or treat virtual resources as local `/workspace` files.
Web instructions are `skill://_instructions/AGENTS.md`; there is no per-Skill references/AGENTS.md.

需要规划指导时可读 skill://locode/references/sop-plan-guidance.md；页面终端选择的细节见 skill://locode/references/business-delivery-workflow.md。
