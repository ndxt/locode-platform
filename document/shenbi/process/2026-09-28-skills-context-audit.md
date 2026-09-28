# ShenBi Skills 上下文体积与按需加载盘点

日期：2026-09-28。盘点基线：`48b245c8c`。范围：当前工作区的 `locode-www/skills`、Skill 分发代码、Claude/Pi 加载路径与文档治理入口。

本次盘点只读取源码并在内存中统计文件，没有读取业务 Trace 详情或凭据，没有联网、修改 Skill、启动服务或执行业务验证。本文记录的是当前磁盘状态，不证明历史样本运行时加载了相同版本。

## 结论与实施状态

当前已有按需加载：常驻系统提示列出 Skill 名称和简短描述，调用 Skill 后才把正文加入消息历史，详细 references 单独读取。不能把整个技能包的磁盘大小视为每轮模型输入。

优先改进入口正文过大、总入口与专用技能重复职责、同一正文重复注入，以及压缩后需要哪些规则的准确恢复。保留现有技能和工具能力，以同范围、同验收标准比较效果。

第一批运行时去重已实现并通过本地回归，覆盖Max的inline Skill和预加载；Pi与MCP直接资源读取尚未覆盖。固定测试通过实际ModelAdapter请求确认重复正文不增长，但尚未测量真实业务模型usage、缓存或任务效果，不把局部回归写成总体token收益。实施记录见[基线与首批切片](2026-09-28-agent-baseline-and-context-slice.md)。后续内容重构应在这次内容基线之上单独比较。

## 测量口径与数据

主表使用官方 `packages/locode-skills/src/manifest.mjs` 的文件纳入规则和 LF 归一化。入口正文删除 YAML frontmatter，再执行 `.trim()`，与 `createLoadedSkillFromMarkdown` 的正文处理口径相近；不包含其可能追加的基础目录说明和参数替换变化。

- 字节：UTF-8 字节数。
- 字符：Unicode code point 数，不是 JavaScript UTF-16 code unit 数。
- 未使用 tokenizer，表中不是 token 数，也不是费用。
- 发布集合包含按需读取的 references、脚本和其他资源，不代表全部加载。

| Skill | 入口正文 UTF-8 字节 | 正文字符 | 发布文件数 |
| --- | ---: | ---: | ---: |
| locode | 13,341 | 13,319 | 22 |
| locode-api | 22,883 | 22,843 | 153 |
| locode-db | 9,834 | 9,824 | 10 |
| locode-flow | 10,716 | 10,708 | 51 |
| locode-menu | 6,911 | 6,887 | 9 |
| locode-mobile | 15,702 | 15,702 | 218 |
| locode-ontology | 5,720 | 5,720 | 5 |
| locode-page | 15,752 | 15,716 | 146 |
| locode-page-theme | 5,738 | 5,738 | 12 |
| locode-react-page | 11,030 | 11,004 | 2 |
| **合计** | **117,627** | **117,461** | **628** |

实际注册 **10 个 Skill**。发布集合合计 **1,910,266 字节**。作为辅助口径，原始 checkout 的 skills 子树共 631 个文件、1,947,716 字节；原始十个入口含 frontmatter 共 121,146 字节。两种口径的差异来自维护文件排除、行尾归一化和正文裁剪，不能混用。

典型入口组合的主表字节之和：

- `locode + locode-api`：36,224 字节。
- `locode + locode-page + locode-flow + locode-page-theme`：45,547 字节。

以上只是选择这些入口时的正文总量，不含后续 references，也不证明每个相关任务实际加载了全部组合。

### 可复现方法

在仓库根目录以 PowerShell 执行以下只读命令。它调用现有清单代码在内存中构造 bundle，不写构建产物。

```powershell
@'
(async () => {
  const m = await import('./locode-www/packages/locode-skills/src/manifest.mjs');
  const bundle = m.createSkillsBundle(m.resolveCanonicalSkillsRoot());
  const rows = [...bundle.filesBySkill].map(([name, files]) => {
    const entry = files.find(file => file.relativePath === 'SKILL.md');
    const body = entry.content.toString('utf8')
      .replace(/^---\n[\s\S]*?\n---\n/, '').trim();
    return {
      name,
      entryBodyBytes: Buffer.byteLength(body),
      entryBodyCodepoints: Array.from(body).length,
      bundleFiles: files.length,
      bundleBytes: files.reduce((sum, file) => sum + file.content.length, 0),
    };
  });
  console.log(JSON.stringify(rows, null, 2));
})();
'@ | node
```

辅助查重在本次盘点中按原始文件 SHA-256 分组；章节体积先统一 LF，再按二级标题切分后计算 UTF-8 字节。重跑时应保留源码版本或文件摘要，避免把不同版本的结果直接相减。

## 实际加载与注入链

1. **唯一内容真源及分发。** `locode-www/skills` 是维护源；`packages/locode-skills/src/manifest.mjs` 注册十个技能，负责文件选择、LF 归一化与摘要。`src/index.mjs` 在源码模式读 canonical 目录，发布模式读 dist。构建镜像、用户安装副本不应成为第二维护源。
2. **初始发现。** `vendor/claude-lib/packages/core/src/vendor/claude-code-core/systemPrompt.ts` 的 `buildSkillListing` 只列名称及描述，description 最多 250 个 JavaScript 字符，技能列表预算为 8,000 个 JavaScript 字符。这不是 8,000 token 预算。
3. **显式调用。** `vendor/claude-lib/packages/core/src/tools/skill/createSkillTool.ts` 在 Skill 调用成功后，建立包含完整 `skill.content` 的消息并加入后续上下文。盘点时的实现每次调用都会追加正文。
4. **正文处理。** `core/src/skills/skillMarkdown.ts` 删除 frontmatter、trim 正文，替换参数，并可能添加基础目录说明。实际注入量因此与本文正文表略有不同。
5. **预加载。** `core/src/vendor/claude-code-core/QueryEngine.ts` 对单次 send 中 `preloadSkills` 名称用 Set 去重，`applyPreloadedSkill` 仍追加正文。单次列表去重不等于跨轮次、跨压缩的正文去重。
6. **Pi。** `locode-www/packages/agent-pi/src/runtime.ts` 的 `applyLoadedSkill` 也追加 Skill 正文并应用工具、模型等上下文设置，应与 Claude 路径保持相同语义。
7. **就绪门禁。** `vendor/claude-lib/packages/locode-bridge/src/runtimeHost.ts` 的 `createLocodeSessionSkillReadiness` 按 session 记录成功加载的技能名称，服务于写门禁。它不证明正文在压缩后的模型可见上下文中，也不是重复注入防护。
8. **引用资料。** Web sidecar 经 `apps/web-api/src/webSkillRegistry.ts` 暴露 `skill://` 入口、目录索引和 references；读取指定 URI 才返回正文。外部 MCP 经 `locode-mcp/src/skillAssets.ts` 提供 `locode://skills/` 及后备读取；原生客户端通过安装目录读取同源包。

浏览器的 Skill manifest 插件只注入清单，不把全部技能正文放入清单。正文一旦加入历史，会在未被压缩或裁剪时参与后续请求；缓存命中不等于上下文消失，其费用影响应以模型实际 usage 与缓存字段单独衡量。

## 具体冗余与职责拆分

| 位置 | 本次观察 | 建议归属 |
| --- | --- | --- |
| `skills/locode/SKILL.md` 的 Hard Constraints | 3,876 字节，包含 Picker、批量选择、主键、路由、隐藏字段默认值、events 等页面细节；专用 page 技能再次展开 | 总入口保留跨对象身份、范围、依赖、持久化与路由；组件行为归 page 技能 |
| `skills/locode-api/SKILL.md` | Batch audit 3,443 字节，Swagger 1,740 字节，Hard Rules 9,530 字节；简单查询也会载入多种无关场景 | 将批量审计、Swagger、复杂表达式、下载等转为有明确触发条件的 references |
| `skills/locode-page/SKILL.md` | 批量审计 1,748 字节，Hard Rules 7,633 字节；上传、日历、子表、系统 Picker、下载混在入口 | 入口保留必要约束及按字段/组件/任务路由；详细规则归对应 recipe |
| `skills/locode-flow/SKILL.md` | 同入口覆盖页面 ActionChain、workflow 定义、实例诊断 | 保留技能名，入口分三条路径；普通页面 query 不读取全部实例操作规则 |
| `skills/locode-react-page/SKILL.md` | Output Contract 4,728 字节；该技能目前仅入口与展示元数据两个文件 | 将完整示例和宿主接口细节拆为 references，保留输出格式与触发边界 |
| page/API/DB/Flow 的 Optional ontology context | 四份相同附录，各 549 字节 | 缩为模型场景触发说明与精确 URI；模型语义、版本及权限边界归 ontology |
| 多个入口的环境与 ID 说明 | 虚拟 workspace 禁跑本地 validator、ID 生成、回读规则反复长篇出现 | 共同流程收敛；各域保留关键短句及真正不同的身份规则 |

表中章节字节按 LF 归一化并包含标题计算，用于定位重构优先级，不应与已 trim 的入口正文数直接当作独立可删除量。

发现三组原始字节完全相同的示例：

| 总入口示例 | 页面技能示例 | 单份字节 |
| --- | --- | ---: |
| `locode/references/examples/detail-drawer.json` | `locode-page/references/examples/detail.json` | 1,635 |
| `locode/references/examples/form-page.json` | `locode-page/references/examples/form.json` | 3,656 |
| `locode/references/examples/list-page.json` | `locode-page/references/examples/list.json` | 6,624 |

一套副本共 11,915 字节，可以统一维护源并保留旧 URI 兼容。但这些示例本来按需读取，**删除磁盘副本不等于节省模型输入 token**；只有实际避免读取或重复注入才形成输入收益。

盘点时，治理文档 `document/shenbi/Description/agent-skill-mcp-documentation-governance.md` 仍写 11 个技能并列出已删除的 `locode-application-map`，而 manifest 与包 README 为 10 个；本轮已修正该清单。该文档同时将旧 vendor Skill 镜像和旧 reference generator 列为待治理项，仍需核对使用方后处理，不能直接当作当前加载源删除。

## 重构兼容边界

- 第一批保留十个技能名、对外 URI、工具名与原生客户端安装方式；不要通过更名或删除造成旧计划、已安装客户端引用失效。
- 保留唯一 canonical 真源。生成型 reference 修改上游契约或生成器，不手工维护第二份生成结果。
- 包读取器约束路径必须位于所选 Skill 内。共享工作流可保留在 `locode/references`，通过明确跨 Skill URI 路由；不能假定 `../` 路径可越过 MCP 的范围检查，也不能新增未纳入 manifest 的公共目录后假定会被分发。
- Skill 入口可以缩短，但真实身份、虚拟环境、草稿不等于发布、版本回读、模型依据、权限边界仍需清楚可见。DB 的 metadataTableId 与文档 ID 等域特例不能错误合并。
- 小改仍支持直接编辑；无模型任务不应新增模型审核前置条件；没有明确委派需求的普通工作不强制子代理。
- 内容去重必须考虑当前可见上下文，而不是 session 曾经读取过。建议识别 `name + digest/version + args`，处理压缩、版本变化、显式重读与子代理隔离。
- `context: fork` Skill 不能因为同名已加载而跳过执行；去重不能漏应用 allowedTools、model、effort 等上下文语义。
- 本轮应保留规则，再通过路由和工具契约减少冗余；不通过删掉困难验收或放宽业务约束获得更快的表面结果。

## 短期实施与验收

### 切片一：运行时重复注入

Max的inline Skill与preload已实现。新增13项测试覆盖当前正文、旧身份记录、不同参数/版本/来源、A→B→A、fork、contextPatch、同组/跨轮调用与确实发生的压缩；实际ModelAdapter请求中相同正文保持一份。Pi尚未接入该可选合同，维持原有加载行为；MCP直接资源读取另行处理。共享合同仍需在这些入口分别落地和验收，不能声称所有引擎已完成。测试未调用真实LLM，不报告总体token节省比例。

### 切片二：三个高频入口整理

2026-09-28实施状态：已完成locode/api/page首批入口与条件引用整理。三入口正文51,976→28,128字节；保守计入选定必要参考后的固定场景缩减8.67%–35.61%，不是token。现有628个打包路径全部保留。验收、复现清单和未解决合同漂移见[本批交付记录](2026-09-28-skills-entry-refactor.md)。以下原实施目标继续用于其余入口和后续前向评测。

先处理 `locode`、`locode-api`、`locode-page`。把共通协调规则放总入口，组件/节点细节回各域，将批量审计、Swagger、复杂控件等转为条件读取。第一批保持现有功能和引用兼容，再扩到 mobile、flow、react-page。

使用小页面修改、单查询 API、主从 CRUD、审批流程、DB 结构设计、有模型生成、无模型生成、压缩恢复这些任务检查路由：需要的规则能读到，不相关的大分支不被强制加载。要求“短入口 + 实际所需引用”的总注入量下降，不能只把入口变小而让所有任务立即读完整新文档。

### 切片三：可比较的上下文观测

`core/src/runtime/contextMeasurement.ts` 已复用 `adapters/contextProjection.ts` 的出站投影，把system、tool schema、普通消息、tool result、reasoning与image分桶，并标记本地或adapter估计来源。应扩展该机制的资源来源归因，而非另建不一致的总量计数。现有分桶没有单独识别Skill入口与reference；adapter总量按比例分摊也不是各类别实际token账单。

区分 system、Skill 入口、reference、工具 schema、工具结果与历史正文，记录注入字节/字符、资源 digest、重复注入次数、压缩后的恢复情况。真实模型 usage、缓存 usage 与估算值分别保存，缺失字段留空并说明，不用字符数除常数冒充实测 token 或账单。

同任务范围、相同模型及验收标准下，比较首轮通过率、返工次数、真实模型 input/output usage、每个有效验收成果的成本和人工干预。工具成功、结构校验、后台保存回读、语义/运行验收继续分层，不因精简 Skill 合并为一个完成标志。

### 质量门

- 入口路由、内部链接及精确 URI 可达，必要旧 URI 兼容。
- bundle 清单和摘要确定性不变；保持打包与源目录纳入规则一致。
- 继续运行现有 `pnpm skills:check`、`node skills/locode/scripts/validate-skill-content.mjs skills`、`pnpm --filter @locode2/skills test`；涉及契约或生成型参考时运行 `pnpm skills:check-contracts`。
- 文档迁移的测试应验证规则仍可经路由读取，避免仅强求旧字符串继续存在于原 SKILL.md；同时不能把必要规则从测试范围中移除。
- 页面组件/事件、API 节点/端口、字段映射、权限、持久化及运行验收口径不减。新发现的契约错误按其所属代码/工具层修复，不用不断扩写入口替代实现修复。

## 主要依据

- `locode-www/packages/locode-skills/src/manifest.mjs`：技能注册、文件纳入、LF 归一化与摘要。
- `locode-www/packages/locode-skills/src/index.mjs`、`README.md`：canonical 源、分发与读取边界。
- `locode-www/vendor/claude-lib/packages/core/src/skills/skillMarkdown.ts`：正文解析与参数替换。
- `locode-www/vendor/claude-lib/packages/core/src/tools/skill/createSkillTool.ts`：显式加载后的消息注入。
- `locode-www/vendor/claude-lib/packages/core/src/vendor/claude-code-core/systemPrompt.ts`：技能发现列表预算。
- `locode-www/vendor/claude-lib/packages/core/src/vendor/claude-code-core/QueryEngine.ts`：send 预加载与正文注入。
- `locode-www/packages/agent-pi/src/runtime.ts`：Pi 加载与上下文设置。
- `locode-www/vendor/claude-lib/packages/locode-bridge/src/runtimeHost.ts`：按 session 记录 Skill 就绪。
- `locode-www/vendor/claude-lib/apps/web-api/src/webSkillRegistry.ts`：虚拟资源索引与按 URI 读取。
- `locode-www/vendor/claude-lib/packages/locode-mcp/src/skillAssets.ts`：MCP 技能资源读取。
- `locode-www/skills/AGENTS.md`、各 `SKILL.md` 及 `document/shenbi/Description/agent-skill-mcp-documentation-governance.md`：技能路由和治理约定。
