# 文档目录结构与维护规则

更新日期：2026-10-14。状态：本轮已按本结构完成整理，作为后续维护规则。

本设计依据 [文档清理规则](../../clean-doc.md) 和 [总体架构](architecture.md)，按平台能力领域组织文档。目标是让开发者和 Codex 从统一入口找到当前实现、有效契约、代码位置和遗留工作，减少历轮计划、报告和重复说明对检索的干扰。本轮结果和验证范围见 [testing](testing.md)。

## 1. 文档与代码的边界

`document/` 保存平台说明、开发知识、用户指南和必要的阅读材料。生产运行、服务启动、产品构建、契约校验和自动化测试所需的机器资产，归对应代码模块维护。应用数据库中的页面、API、流程和文件正文是业务数据，不属于本次仓库文档迁移。

| 内容 | 归属 | 文档中的表达方式 |
| --- | --- | --- |
| Java 运行 Schema、运行配置、模板 | 所属模块 `src/main/resources/` | 说明语义并链接唯一代码资源 |
| 后台专用运行资源 | `locode-background-apis/src/main/resources/` | 不在 `docs/`、`scripts/` 或 `document/` 留运行副本 |
| 前端契约、算子描述、构建清单、随包分发的 Skills | 对应前端 package、`locode-www/skills/` 等现有代码目录 | 说明职责和使用方法，不复制完整真源 |
| 测试夹具、黄金样本、测试输入 PDF | 所属模块 `src/test/resources/`、package 测试目录或明确的共享测试目录 | 链接夹具与复验入口 |
| 初始化 SQL、部署迁移 SQL、可执行运维脚本 | 所属代码模块的资源或脚本目录 | 保留使用前提、执行顺序、影响、恢复说明 |
| 测试输出、截图全集、逐次网络回执、临时 ZIP | 测试产物目录；需长期复验的最小集合归测试或评测代码 | 正式文档只保留结论、范围及必要证据链接 |
| 说明中的短 JSON/SQL 示例 | Markdown 代码块或模块 `examples/` | 仅供阅读；成为自动化输入时迁入代码目录 |
| 发布记录和部署说明 | `operations/Description/` | 合并必要制品、验收范围和恢复信息，不保留逐次操作流水 |

产品代码、打包配置和测试不得反向读取仓库 `document/`。文档检查、文档网站内容处理和开发者主动检索属于文档工具行为；它们不构成产品运行资产。通用文件读取能力接受用户材料，也不等于服务固定依赖仓库文档。

迁移采用单一真源：移动资产、更新全部当前调用方，再删除旧位置，不建立兼容路径、软链接、备用读取分支或重复资源。类路径等现行对外契约可以保持，源文件的历史位置不必保持。

## 2. 一级目录

按总体架构的领域边界组织，前后端实现同一领域的文档放在一起。跨包编辑器机制归 `frontend`，页面、Gateway、工作流、ER 等领域机制分别归其领域，不再全部放在“前端”或“AI”目录中。

```text
document/
├── README.md                 # 总检索入口、模块地图、任务阅读路径
├── clean-doc.md              # 本轮清理规则
├── platform/                 # 总体架构与跨领域规则
├── system/                   # 认证、租户、用户、机构与系统角色
├── application/              # 应用、业务模块、workspace、版本与发布
├── resource/                 # 数据服务、ER、元数据、字典与资源事务
├── page/                     # 页面设计、Schema、动作与运行引擎
├── dde/                      # Gateway、DDE、数据范围、JobRun与治理底座
├── workflow/                 # 工作流定义、审批、实例与业务接入
├── ontology/                 # 业务本体、绑定、生成与漂移检测
├── frontend/                 # 编辑器宿主、插件协议、预览与跨包交互
├── shenbi/                   # 开发助手、Agent Runtime、上下文与任务编排
├── mcp/                      # 外部开发MCP、传输、工具与连接契约
├── business-assistant/       # 应用内业务助手、AgentBubble与办理交互
├── im/                       # 共享消息、会话、通知与IM接口
├── sop/                      # 开发过程建议与SOP候选设计
├── operations/               # 环境、构建、部署、监控与故障恢复
├── guides/                   # 按任务阅读的使用和研发指南
└── product/                  # 产品介绍、宣传稿与展示材料
```

一级领域由原15个调整为17个。新增领域用于补齐架构边界；清理效果按过时文件、重复内容和检索成本衡量，不以一级目录越少越好为目标。不新增没有独立事实或读者的空模块。

| 目标目录 | 纳入内容和主要实现位置 | 边界 |
| --- | --- | --- |
| `platform` | 总体架构、跨工件依赖、通用权限分层、工程规范、共同生命周期 | 只汇总并链接领域规则，不维护第二份领域合同 |
| `system` | `system`、认证过滤链、租户/机构/用户/角色；基础数据迁移能力说明 | 资源授权的实施细节归 resource/DDE；特定租户数据处置不当作平台当前事实 |
| `application` | `application`、workspace、ModuleInfo、项目研发管理、版本/导出/导入/恢复/发布 | workspace 管对象身份和目录；业务模块管权限与业务关联；不把文件目录重新解释成模块 |
| `resource` | `resource`、数据服务、TableStruct、MetaTable/Column/Relation、字典、规则、资源事务 | ER 插件也在此说明；物理库隔离与逻辑租户隔离分别描述 |
| `page` | 后端 page、前端 schema/engine、page-canvas/react-page/mobile、ActionChain | 宿主插件装配归 frontend；独立工作流引擎归 workflow |
| `dde` | Gateway 插件、DDE 图和算子、API 元数据、数据范围、JobRun、集成治理工具 | `/dde/meta/mcp-tools` 是 DDE 元数据发现；外部 stdio 传输归 mcp；不宣称内置完整数据中台业务产品 |
| `workflow` | workflow 服务与插件、审批宏、PageBinding、待办投影和实例操作 | DDE 调流程的入口链接此处，不复制流程运行语义 |
| `ontology` | ontology 后端、插件、绑定、生成、校验、诊断与收益验证 | 现有能力与暂缓的独立运行时分开 |
| `frontend` | apps 宿主、editor-core/ui/plugin-api、VFS 客户端、预览、跨包 UI/i18n/性能 | 不复制 package README；不保留已退役 Vue/admin/独立 IM 宿主的目标设计 |
| `shenbi` | 浏览器开发 Runtime、开发任务编排、上下文投影、Skills 路由、委派与评测 | 数据库、API、页面、流程格式归各领域；技能正文链接代码真源 |
| `mcp` | `locode-mcp` CLI、stdio、开发工具协议、连接配置、stage/commit 回执 | 与浏览器 Runtime 分开；不新增外部业务助手 MCP 产品范围 |
| `business-assistant` | applications AgentBubble、Node web-api 编排、Java 鉴权与业务执行 | 应用内问答、页面导航、查询、补参、办理、统计与会话；与开发助手验收分母分开 |
| `im` | 当前 `packages/im`、editor IM 插件、后端 IM 与会话数据 | 旧 `apps/im`/5180 不恢复；业务助手从旧 im 文档中拆出 |
| `sop` | 过程元模型、试点、实践与 Skills 协作方案 | 明确尚未实施/待试点；不将建议视作已完成能力 |
| `operations` | 主 API、Node Agent API、定时任务代理、前端与基础设施的运行维护 | 通用环境和部署真源在此；应用版本业务语义归 application |
| `guides` | 开发者/使用者按任务的操作指南 | 解释怎么做并链接当前领域规范，不维护独立算子/字段全集 |
| `product` | 平台介绍、宣传 Markdown/PPT | 展示材料不作为研发合同或当前能力证明 |

跨领域专题的正文所有者在处置表中固定，其他领域只解释其适用关系并链接：

| 交叉专题 | 正文所有者 | 其它领域维护的内容 |
| --- | --- | --- |
| workspace身份、目录与持久化 | application | frontend维护VFS客户端、缓存与宿主同步机制 |
| 页面/API/流程/表的设计发布语义 | 各工件领域 | application维护归档/恢复集成；platform汇总共同边界 |
| 工具请求、stage/commit与操作回执 | mcp | shenbi维护编排、选择、上下文与恢复策略；浏览器实现链接共用工具合同 |
| 认证主体与租户/应用角色 | system | resource/DDE维护资源授权、数据范围与表达式DSL的领域合同 |
| 业务助手编排与页面办理 | business-assistant | IM维护消息会话；page/DDE/workflow维护被调用的执行语义 |

## 3. 本轮旧目录归属记录

| 当前位置 | 调整方式 |
| --- | --- |
| `frontpage/` | 改为 `frontend/`；页面领域材料拆到 `page/`，手机 Agent 残存能力按当前实现归 shenbi/frontend |
| `metadata/` | 改为 `resource/`，补齐数据服务、ER、字典、规则和资源事务范围 |
| `model-design/` | 改为 `ontology/`，以实现与检索词命名 |
| `delopAndVersion/` | 并入 `application/` 的版本与发布专题；机器 Schema/夹具/校验脚本移代码 |
| `migration/` | 领域说明并入 `system/`；被测试读取的 Gateway/页面工件移代码测试或交付源码位置；阅读示例按需保留 |
| `im/` 的业务助手内容 | 拆入 `business-assistant/`；IM 仅维护仍有效的消息与会话能力 |
| `shenbi/Description` 的领域语法和模板 | 说明归 dde/resource/page/workflow；机器输入归对应代码位置 |
| `dde/BestPractice/` | 阅读说明统一为 `dde/examples/`；自动执行的 flow/SQL/fixture 移测试代码，不复制模板 |
| `workflow/Description/最佳实践/` | 阅读说明为 `workflow/examples/`；被测试加载的工件移测试代码 |
| `platform/process` 的 workspace、版本、项目管理 | 事实归 application，通用规范留 platform，运行维护归 operations |
| `platform/Description/测试环境信息.md` | 通用说明归 operations；脚本不得再从 Markdown 抽取运行或验收配置 |
| `platform/sql/` | 数据库变更说明可保留 Markdown 索引；可执行 SQL/Python 迁往代码目录，不留双份 |
| `help-doc/` | 改为 `guides/`，修正旧页面缺章和过时算子描述 |
| `propaganda/` | 改为 `product/`，整理当前介绍和有保留价值的展示材料 |
| `locode-background-apis/docs/` | 认证说明并 system；云端发布记录提炼到 operations；合并后删除原纯文档文件 |
| `locode-background-apis/scripts/README.md` | 操作说明与 `DOCKER_PUSH.md` 去重后并 operations；有效启动/部署脚本和测试仍是代码 |

## 4. 模块内部统一结构

```text
<module>/
├── README.md                 # 模块定位、阅读次序、代码入口、相关领域
├── Description/
│   ├── architecture.md       # 当前实现、分层、组件和执行链路
│   ├── contracts.md          # 数据格式、API、身份、状态、错误与版本契约
│   ├── development.md        # 扩展点、修改步骤、主要代码与协作约束
│   ├── testing.md            # 验证方法、有效用例、复验条件和范围
│   ├── operations.md         # 本领域操作、发布/恢复流程；通用部署链接operations
│   └── <topic>.md            # 有独立阅读价值的专题，按需设置
├── backlog.md                # 唯一遗留工作文件；无遗留则不创建
├── examples/                 # 供阅读的少量用例，不作代码依赖
└── assets/                   # 说明所需图片等，不作运行或测试输入
```

保留 `Description/` 的现有大小写，同类内容在各模块使用相同文件名。`README.md` 承担简短概览，不另建重复的 `overview.md`。基础文件按实际内容创建，不铺空模板。指南和产品材料采用读者合适的章节组织，无须强行套满技术模块文件。

专题使用英文 kebab-case 文件名，例如 `data-scope.md`、`artifact-lifecycle.md`、`business-integration.md`、`evaluation.md`。日期、实施阶段和版本写正文；稳定文件名不继续采用“阶段1”“第二版”“v1”命名。真实版本合同中的 `v2` 字段、代码 Schema 文件名不因文档命名规则改动。

同类内容先合并，主题独立且明显过长时再拆专题。建议基础说明约 150–300 行，超过约 500 行时检查是否混入过程流水或多个阅读任务；这只是拆分提示，不是删减必要合同的字数限制。正式说明路径通常不超过 `模块/Description/专题.md`。

清理完成时，所有现存 `process/` 文件完成提炼、转为遗留工作、迁入代码或删除，空目录一并移除。不新增 `archive/`、`history/` 等承接全部旧过程的副本。今后新任务可以临时建立 `process/<feature>/`，结束时执行相同收编规则；所有未完成事项仍统一登记在模块 `backlog.md`。

## 5. 每份正式说明的最小内容

文档开头明确所属领域、适用范围、状态、更新时间、最后代码核验的提交或日期、代码/资源真源。核验日期应对应实际核验，不能仅随改标题更新。

```markdown
# 模块或专题的明确名称

所属领域：dde。范围：已发布API的请求与返回元数据。
状态：当前契约；未实施部分另列“候选设计”。
更新日期：YYYY-MM-DD。代码核验：提交或日期。
代码真源：相对链接。相关说明：相对链接。

## 职责与适用范围
## 当前行为与实现
## 契约与限制
## 修改与验证入口
```

按需要调整正文，不要求每份文档机械重复全部标题。关键原则是区分当前实现、当前合同、候选设计、验收结论和历史背景。一个行为规则只维护一处正文，其他模块写适用关系和链接。

架构用于领域分类，不承担所有主题的最新完成状态。事实核定依次检查当前代码/代码资源、明确现行契约及唯一状态账本、对应范围的验证证据。发生冲突时定位差异；不能只因文档日期更晚或出现“已完成”就判定代码已实施或全范围已验收。

## 6. 遗留工作的统一格式

每模块只用一个 `backlog.md`。模块 README 链接它，platform 仅提供总入口，不再建立第二套任务状态表。历史计划中的未勾选项先核对当前实现；已经实现、被取代、不再适用或明确不采纳的项目不转成开放任务。

| 字段 | 要求 |
| --- | --- |
| ID 与标题 | 模块内稳定 ID，同一工作合并，不沿用多份报告重复计数 |
| 类型与状态 | 待交付、待验收、等待外部条件、暂缓研究；注明范围调整/明确不采纳 |
| 目标与当前事实 | 需要实现什么，目前已有何种实现/证据 |
| 未完成原因 | 具体技术缺口、环境条件、范围决定或尚未实施原因 |
| 前置条件与重开条件 | 条件改变后如何继续；条件型覆盖限制不自动变成本轮 blocker |
| 下一步与代码入口 | 能够恢复工作的首个动作及实际源码/测试位置 |
| 验收标准 | 明确对象、场景、分母、环境和判定，不只写“测试通过” |
| 来源与恢复信息 | Git 提交/原路径、必要操作或工件身份、未知回执及禁止重放条件 |

“当前必要范围完成”“严格全场景通过”“示例业务交付完成”分别表达。公司、本机、历史样例和新批次不能互相关闭分母。`npm` 未发布、部署待核验和代码测试通过也必须分开。

## 7. 面向阅读与 Codex 的检索入口

`document/README.md` 是总入口，包含领域目录、任务到文档的映射、关键代码入口与当前遗留工作的入口。模块 README 给出建议阅读顺序，`platform/Description/architecture.md` 解释模块之间的协作并链接各模块说明。三者只承担不同层次的导航，不复制三份合同。

| 任务或检索词 | 首读领域 | 按需继续 |
| --- | --- | --- |
| 登录、验证码、PAT、Session、租户/机构/角色 | system | platform权限分层、resource授权、dde数据范围 |
| 应用、业务模块、workspace、文档身份、Git、版本、导入恢复 | application | system权限、各工件领域、operations发布 |
| 数据服务、ER、TableStruct、元数据、DDL、字典、资源事务 | resource | dde数据访问、application资源绑定 |
| 页面、PageSchema、ActionChain、移动页、React页、预览 | page | frontend宿主、dde接口、workflow业务绑定 |
| Gateway、OptFlow、算子、extProps、SQL、JobRun、数据治理 | dde | resource事务、workflow、mcp工具发现 |
| 审批、流程定义/实例、待办、超时、业务流水 | workflow | page办理、dde算子、business-assistant待办 |
| 本体、ontology、对象/动作、绑定/漂移 | ontology | resource/page/dde/workflow、shenbi生成 |
| 编辑器、PluginContext、VFS客户端、插件装配、i18n、内存 | frontend | 各插件对应的领域说明 |
| ShenBi、开发Agent、Skills、上下文、委派、恢复、评测 | shenbi | mcp、四类工件领域、application计划 |
| Codex外部接入、stdio、locode-mcp、stage/commit、回执 | mcp | shenbi开发流程、system权限、各工件合同 |
| AgentBubble、应用问答、导航、补参、办理、统计 | business-assistant | page/dde/workflow、im会话 |
| 服务启停、构建、代理、环境、部署、监控 | operations | system认证、dde任务代理、各模块testing |

Codex 默认按“总入口 → 相关模块 README → 对应契约/开发说明 → 源码和测试 → 必要 backlog”渐进阅读，不默认扫描全部历史报告。根 `AGENTS.md` 在执行清理时可加简短入口指引；代码目录 README、AGENTS、CLAUDE、MEMORY 和 Skills 仍保留各自职责，不迁入文档中心或复制全文。

Markdown 使用仓库相对链接，源码和资产链接指向真实代码位置。一级目录改名时，同批更新代码注释、README、AGENTS、Skills 引用、Maven 资源、脚本字符串和测试路径。外部已安装 Skills 通过其正规发布流程更新，不能把本机安装副本当作第二个文档真源。

## 8. 长期维护规则

1. 新功能先判断所属领域；同主题已有文件时更新正文，避免另建带日期的总结。
2. 过程结束时把当前机制并入 Description，把真实未完成事项并入唯一 backlog，移走机器资产后删除过程文件。
3. 修改代码契约时同步所属领域说明、必要指南及检索链接；不全量复制 package README 或生成 Schema。
4. 更新验收结论时保留具体范围与限制。历史失败可以由后续修复解释，但不能改写原失败结果。
5. 说明中使用配置获取方式和参数名称；本机凭据、临时 PID、私有机器路径和大量现场对象清单不进入长期公共检索材料。
6. 必要恢复状态和不可重放操作信息仍须保存到对应 backlog 或受控测试/评测材料，不能仅为减文件数量删除。
7. 本轮结束后把清理结果并入本目录设计，删除执行计划等过程文件；同批移除或替换本文件和根 README 对已删除计划的链接，再完成最终链接验收。持续事项归所属模块 backlog。

## 本轮整理结果

2026-10-14按计划完成；整理基线为先行提交b9177d40d（含两篇新增规划文档，归档Schema已移出）。

| 指标 | 整理前 | 整理后 |
| --- | ---: | ---: |
| 文件 | 2150 | 174 |
| Markdown | 689 | 166 |
| 工作区文档大小 | 449.41 MiB | 约2.08 MiB |

机器资产209项迁入或归并代码，阅读材料按用途保留；资产归位与真正删除分开计，不把搬迁当作内容消除。全部process已清空，临时计划和处置表删除，规则/结果留本文件，持续事项留各领域backlog。历史材料可由Git b9177d40d原路径恢复，Git历史体积不随工作区减量同比下降。

本轮检查与未覆盖范围见 [testing](testing.md)。后续开发沿根README→模块→当前合同/源码→唯一backlog渐进检索，不恢复过程文档副本。
