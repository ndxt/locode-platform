# 本体维护、绑定与生成

所属领域：ontology。状态：当前实现与契约。更新日期：2026-10-28。

代码真源：[存储与权限](../../../locode-platform-core/src/main/java/net/locode/platform/ontology/)、[ontology插件](../../../locode-www/packages/editor-plugins/ontology/)、[共享正文与工件核对](../../../locode-www/packages/schema/contracts/ontology/)、[Schema](../../../locode-www/packages/schema/contracts/ontology/ontology-schema-v1.json)。

## 编辑、来源与候选

workspace保存ontology/ontoCandidate。逻辑图、属性/JSON、诊断与历史共享正文，分组组织业务语义，独立候选采用ontoCandidate而非另一分组。图与ER保持一致操作；模型动作不要求先实现API，普通无模型开发与局部修改保留。属性栏的实现追踪与复杂属性支持局部 JSON 编辑、应用/取消和原生文件保存；应用只修改选定属性且可撤销，无效局部输入不写正文，未知关联字段保持原值。

正向从需求建立对象/属性/关系/动作/策略/生命周期/投影，未确认事实inferred。反向从授权表设计/物理元数据形成候选，保留sourceId与版本/hash，确认后再生成。外部关联由用户或 Agent 主动核对，未知或不可见不当作已删除，不自动改写语义或删除关联。

## Agent消费与扩展

Agent 的当前草稿生成上下文以真实应用/模块开发权限读取，不要求评审、完整 ontologyId/scope 或业务引用就绪。顶层 native scope、draftRevisions/contentHash 保护输入身份与一致性；sourceDocuments 保留各分组完整 JSON，definition 仅为合并辅助视图。已发布 summary/full/neighborhood 继续提供有传输上限的需求发现，不按正文角色、敏感或推断标记过滤。工件 writer 独立执行其真实格式、权限和并发保护。

impact后端已实现双向依赖但尚无用户/Agent入口，编辑器Agent按需调用为下一步；独立研究者须显式pilot并证明收益才考虑。Schema/前端类型/校验器/MCP/locode-ontology skill同步修改。独立运行时暂缓，不恢复旧M5框架。

## 表达式边界

模型中的表达式是设计声明，target/actor/params/context 是描述变量域。普通本体检查不执行表达式，也不使用 SQL/脚本关键字黑名单模拟运行时安全；既有表达式字段内的凭据字面量仍可产生辅助诊断；不得由本体正文代替真实秘密和资源访问边界。真实求值复用平台受限合同及权限，不由模型声明授权。旧对象查询、Action preview/execute、FunctionRegistry 求值属于暂缓方向。既有 DDE 求值语法见 [expressions](../../dde/Description/expressions.md)。

## 统一检查的维护入口

Schema、分组先检后合并、引用、语义、凭据字面量和诊断归属统一维护在 `@shenbi/schema/ontology`。编辑器、Browser/Node ShenBi 和 Skill CLI 调用同一 TypeScript 引擎；不再保留 Java 正文校验、后台校验/漂移端点或离线手写 Schema walker。可选技术属性由 `x-diagnostic-*` 注解决定非阻断诊断，未知实现原样保留。`dde-api` 可带 `nodeId`，节点核对不套整个 API 入参。

正文检查以当前文件工作内容覆盖同模块其他 VFS 保存正文，报告状态、指纹、版本与文件徽标由现有会话控制器管理。清单、正文缓存、懒加载、读取去重、按 contentRevision 失效和订阅均复用 workspace，不新建本体缓存/轮询，也不在编辑时再请求 snapshot/revisions。独立“核对工件关联”才读取相关 API、流程或需求文档，结果说明是当前保存设计事实还是尚待核实的正式版本/运行事实。

原生模块归属由现有 `WorkspaceSyncManagerImpl` 清单投影为 `remoteModuleId`，经文件存储、IndexedDB 与插件清单传递给 `model-sources.ts`；正文无 scope 的合法分组也能按原生模块读取。元数据升级标记为 3，仅在远端本体清单确有模块信息时完成升级；缺字段或曾误标完成的缓存通过原 bootstrap/pull 的 snapshot 路径补齐，不增加缓存或定时请求。连续通知以待处理标记合并，当前清单读取或检查结束后再读取一次本地索引，避免漏掉来源变更；缓存水合不冒充正文编辑。

后端保留原生存储身份、应用/模块/用户权限、generation 和完整修订 CAS。正文 scope 不授权或补造原生归属。主动评审 stage/approve 继续保护内容 hash 与回执，但不是保存、生成输入或发布的前置；保存保留辅助评审、历史、空值及未知字段。依赖索引只标记 declared，不解释为授权或已验证实现。

修改规则时同步检查正式评审/发布、来源漂移、Agent/MCP、canonical locode-ontology Skill、双语资源与定向测试。删除规则同时删除其专属测试和提示，不添加旧响应/旧码映射器。当前合同见 [诊断](diagnostics.md)，检查不写入用户模型。
