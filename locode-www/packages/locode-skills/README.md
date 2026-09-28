# @locode2/skills

Locode 的 10 个官方 Agent Skills，支持 Codex、OpenCode 和 Claude Code。

安装并校验 2.0.1：

```powershell
npx --yes @locode2/skills@2.0.1 install --client codex
npx --yes @locode2/skills@2.0.1 doctor --client codex
```

Codex 和 OpenCode 使用 `~/.agents/skills`，Claude Code 使用 `~/.claude/skills`。安装器按实际目标目录、技能名称及当前摘要记录所有权，只更新未被修改的受管副本。其他目录的重复副本、未知或用户修改过的目录会报告冲突，不再自动迁移；缺少 SKILL.md 的同名目录也受保护。`serve` 不会自动修改本地文件。

`@locode2/mcp` 使用同一份包提供 MCP resources 和 `skill_read` 后备能力。

2.0.1 与 `@locode2/mcp@2.0.1` 配套，补充草稿提交失败的恢复规则：结果未确认时保留原
Stage、操作 ID 和冻结请求精确重试；确认版本过期后才读取、比较并重新暂存。历史模块修复
仅限已确认属于当前应用的停用内部模块，保留工件 ID；新建流程仍须指定业务模块。
冲突恢复保留本地和远端内容，并在完成后重新读取权威草稿、检查工作区 revision。

本次 npm 发布不会部署后端或浏览器编辑器。配套的后端回执、历史模块修复及编辑器恢复界面
尚未随本次包发布上线，需要另行部署并验收。

2.0.0 移除 `locode-application-map`（应用地图功能已从平台删除），技能集合从 11 个
缩减为 10 个；生成工作流直接依据 modules/pages 需求上下文。Workspace 原子草稿提交
语义保持不变：Page、Mobile、React Page、API、Flow 的 `artifact_commit` 只保存草稿
与目录节点，不自动发布运行版本。API 草稿测试显式使用 `gateway_run mode: "draft"`；
继续包含数据字典、元数据字段行为、只读 `*Desc` 响应和四类系统 Picker 的跨
DB/API/Page 路由。
详见 `RELEASE_NOTES.md`。

从 `@locode2/mcp@1.4.0` 起，外部 stdio Agent 在显式配置
`LOCODE_MCP_LOCAL_ARTIFACT_ROOT` 后，可先把完整 Locode 文件写到该项目根目录内，再用单个
`localFiles: [{ path }]` 依次调用 Validate、Diff 和 Stage。该模式用于避免大 PageSchema
重复进入工具参数；不得与 `artifacts` 同时使用，也不得指向用户主目录或系统临时目录。

## 开发与打包

仓库根目录的 `skills/` 是唯一内容真源；不要在本包内维护 Skill 镜像或清单。
`pnpm build` 读取该目录并仅生成被 Git 忽略的 `dist/skills/**`、
`dist/skills-manifest.json` 和运行时代码。文件选择、LF 归一化、固定字节序排序和
SHA-256 摘要共用同一实现，因此构建不会改写受版本控制的文件。

`pnpm skills:check` 是只读校验，可在提交或发布前验证全部已注册 Skill、摘要确定性以及旧生成
目录已移除。Node 源码模式下 `loadManifest()` 直接从根 `skills/` 在内存中生成清单；
发布包运行时读取 `dist/skills-manifest.json`。`loadManifest`、`listSkills`、
`resolveBundledSkillsRoot`、CLI 和 `./manifest` export 使用同一内容源与当前摘要算法。

浏览器构建应注册 `locodeSkillsManifestPlugin()`（从 `@locode2/skills/vite-plugin` 导入）；
插件只向 `virtual:locode-skills-manifest` 注入清单 JSON，并监听 canonical Skill 源文件，
不会把完整 Skill 内容打入浏览器产物。

## 生成契约参考的维护

在 `locode-www` 运行 `pnpm skills:check-contracts`。检查器在临时目录按当前 schema
重新生成 Page、Gateway、Action 与 Mobile 参考，逐文件比较内容和路径，结束后清理临时目录。
检查不写回工作区；字段、默认值、事件或路径变化不能再靠“数量相同”通过。

需要更新参考时，在仓库内运行对应 Skill 的 `scripts/generate-*-refs.mjs`。
生成器支持 `--output-dir <directory>` 以便先审阅；这些维护脚本需要本仓库的 schema 和依赖。
不要手工编辑 `references/components` 或 `references/nodes`。用法规则放到
`references/usage/<同分类>/<同文件名>.md`，生成器会提供精确 `skill://` 链接，只有选用
该契约时才读取。新增规则后也要运行生成器，包测试会核对规则与契约的双向可达性。

Mobile 组件生成器维护本地示例索引链接；网络示例采集器只更新示例资料，不再改写生成的
组件契约。新增/删除示例后重新生成组件参考，无需为日常内容检查访问网络。

## Live MCP 逐文件工作流

canonical `locode` Skill 默认按业务实体渐进交付：先预分配当前确认范围内的稳定 ID，独立
创建并提交实体目录，再按 API、表单/详情页、列表页、菜单入口的依赖顺序逐个处理。每个
artifact 都使用单文件 `validate -> diff -> stage -> commit`，成功后才进入下一个依赖项。
每次提交后还会核对 `completed`、当前 `fileId`、`published: false` 和 `revision`，再通过文件树与
`file_read` 回读权威内容；目录提交同样要等待 revision 并在文件树中确认节点。

用户对当前创建范围的明确授权可作为 standing authorization，不需要在每个新文件前重复
询问；该授权只覆盖当前范围的新建与支持的 artifact 草稿提交，不自动覆盖 DB 发布等未纳入
范围的高风险写。删除、覆盖已有目标或扩展范围仍需单独确认。失败只阻断其依赖分支，已
成功内容保留。显式请求批量或迁移时，现有 MCP 批量数组协议仍兼容，不会被逐文件默认
策略移除。

## 身份与离线校验边界

跨域身份规则集中在 `locode/references/artifact-identity.md`。文档 ID 保留实际后台身份；
ER 图节点、DB 草稿与物理表 ID 不能代替 `metadataTableId`。离线校验保留重复 ID、结构和
可解析的跨文件引用检查，不再强制 12/8 位 ID，也不把图节点匹配当成后台元数据验收。
运行绑定和发布状态须独立读取后台；脚本通过仅表示已执行的本地检查通过。

跨域验收使用 `locode/references/cross-domain-acceptance.md`，在现有计划中关联需求来源、
版本、成果字段/节点与证据。有本体时增加所选模型的真实版本和元素 ID；没有本体时仍可
执行。总清单按需指向 DB/API/Page/Flow 运行配方和本体验收规则，不向每次交接注入全部
领域资料。该说明不代替运行时验证；未观测的行为保持未验证。
