# P1 文件逻辑视图技术验收

日期：2026-09-13；分支：feature/ontology。进度仅以 [研发计划第 4 节](../process/ontology-development-plan.md#milestone-progress) 为准。

## 自动化与构建

| 范围 | 结果 |
| --- | --- |
| ontology 插件 | 65 项通过：图形投影、规则/表单、布局、诊断评审及结构命令 |
| JsonDocumentEditor / 跨文件历史 | 6 项通过：同一宿主 TabManager、切换返回、关闭、远端替换 |
| Files / 宿主 Files | 47 + 11 项通过 |
| core History / renderer provider | 8 项通过 |
| OntologySourceScopeTest | 1 项通过：相同来源只查询一次、逐路径诊断保留、不同请求重新查权 |
| 类型、边界、构建 | ontology/editor-ui/preview/shell 类型检查和插件边界检查通过；shell Vite 生产构建通过，有现有混合导入和大包提示 |

## 真实 HTTP

运行 `node document/model-design/scripts/ontology-file-http-preflight.mjs`：六账号登录、身份和租户符合约定；UserD 可读开发工作区，A/B/U/M/O 被拒绝。模块草稿校验正常返回，现有 oilOutboundReview 修订 4 有 16 条来源绑定 error，未批准。

运行 `node document/model-design/scripts/ontology-p1-file-acceptance.mjs`，2026-09-13T03:44:49.486Z 启动的报告 `passed=true, cleanup=true`：

1. UserD 登录；无目录时通过 workspace 创建“P1 文件验收”目录。
2. 在目录中创建唯一临时分组，核对远端文档 ID、目录及文件类型。
3. 通过 workspace commit 保存，重读确认正文变化及模型修订递增。
4. 使用过期 revision 再保存被拒绝；UserU 保存被拒绝；拒绝操作未改变正文及修订。
5. 最后通过文档回收接口删除临时模型；保留验收目录 `ac37ffdbac6e4cdcb3ae9a4b7db514bb` 供复验。

临时文档 `84460b5c1bec48d1bf02653dea4d7a2a` 已回收。报告在 `locode-platform-core/target/ontology-p1-file-acceptance.json`；不记录密码和 token。失败重跑前检查报告 cleanup；若创建请求结果不确定，先按唯一分组查询，不能直接重复写入。

后台先安装 core，再打包 background-apis 并启动；已核对 jar 中 core 的 SHA256 与本地构建一致。来源查询复用只限单次校验，不缓存跨用户授权结论。该次校验返回成功不证明所有网络超时根因已经消除。

## 浏览器交互

使用标准 `ontology-typical.json`，临时组件页加载实际 ModelGraph、JsonDocumentEditor、宿主 hook 和 TabManager，复用宿主 CSS。验证：

- 修改对象名称，切换 A→B→A 后撤销恢复原名、重做恢复新名。
- 拖动对象连接点，填写 ID、名称及基数后新增关系边。
- Shift 多选保留两个对象；修复后的行为加入回归测试。
- 删除被引用对象被拒绝；确认新的 ID 后粘贴新增对象。
- 从订单切到权限图层保留订单，并显示其策略及受约束动作；其他对象被局部筛选排除。

临时验证页面已移除。此部分是浏览器组件验收；真实文件读写由上面的 HTTP 验证，不写成“真实登录整页业务流程已验收”。

## 后续业务验收待办

| 项目 | 阶段 / 通过标准 |
| --- | --- |
| 16 条来源绑定诊断 | P2 前置：核实并恢复模块表设计内对原两表和关系的引用，保留授权校验；不得删除来源来换取零诊断 |
| 实际业务模型评审 | P2/P3：来源修复后，在真实项目页面核对完整模型，暂存和显式确认；技术脚本不代替用户签认 |
| Agent 生成与再生成 | P2：真实 Agent 从当前需求/模型/平台能力生成四类工件，保留人工修改和生成证据 |
| 完整业务与收益比较 | P3：业务路径、权限、失败恢复、需求变更、有/无本体对照集中验收 |

已知交互边界：复杂规则、ID 改名通过 JSON 维护；删除保守搜索其他正文中的 ID，可能要求人工核对说明文字中的同名内容，不自动级联；个人布局仅保存对象位置，不跨机器共享；动作/权限语义图使用自动投影布局。保存、粘贴和布局操作均不等于业务确认或平台执行授权。
