# DB-VERIFY-4：数据库原生身份解析与现场反例

## 现场发现

DB-VERIFY-3 后端按仓库流程重建并在 18:28:34（Asia/Shanghai）启动；前端登录、Agent 代理和新验证端点确认可用。18:31—18:32 在独立 Max/GLM-5.3 会话执行只读联调，未续跑原业务、执行 SQL 或修改任何表。

稳定案例 `DB-VERIFY-LIVE-001`：资源 `TestOnt01:H2`，元数据/草稿 ID `O0zeZz8BS32YaNwmy5Lomw`，逻辑表名 `product`。草稿及元数据工具成功，物理层同参数两次失败；后台异常是 `Native table identity was not found`。模型把持续错误归为数据源/JDBC 问题，但这不是已证实的根因。目标 ID 实际来自 read_context，模型末尾称来自 list_resources 也不准确。

Trace：`trace_36e55968-30fe-4b2f-adef-ae0e95b4c42e`；会话 `session_489767d2-efb0-4a6c-b525-a6ee8b168426`。去敏证据与计量见 [attempt-1.evidence.json](agent-evaluation/database-verification-001/attempt-1.evidence.json)。六个 model.turn.completed 的 input=18,479、output=2,441、cache_read=36,608，cache_creation 未提供；分别保留，不合成账单。7 次工具中 5 成功、2 失败；首次资源发现返回全量上下文，末轮本地估算 22,039 tokens，其中工具结果 13,612，属于后续缩减目标，不是 token 改善证据。

## 修复

隔离 H2 回归证明旧验证器遗漏 JDBC 的非引号标识符大小写规则，导致小写逻辑名无法定位大写原生表。新实现读取驱动 storesUpperCaseIdentifiers / storesLowerCaseIdentifiers，仅按声明的规则解析；保留 requestedTableName、实际 tableName、规则及解析方式。非引号大小写规则、精确引号名与 schema/catalog 身份不混淆。精确名和折叠名同时存在时拒绝猜测；模式字符仍转义并精确过滤，跨 schema 同名仍拒绝歧义。

MCP 同时核对请求名、驱动规则和返回的原生名，将真实物理身份纳入快照及版本指纹。无规则、错表或随意忽略大小写均不能通过；不回退到普通反向工程接口。工具说明补齐物理主键、索引、双向外键的完整验收清单。

## 验证与边界

- 修前新增 H2 上下大小写场景 2 项失败，MCP 2 项失败；修后后端相关 15/15、MCP 352 通过/1 既有跳过。
- vendor check、browser check、845/845 根测试和全工作区构建通过。
- 测试返工：测试 schema 使用 H2 保留字 SECOND，改为 OTHER_SCHEMA；最初定向命令写错两个测试类名，发现实际执行仅 8 项后纠正并确认 15 项完整执行。未把这些测试执行问题算作 Agent 故障。
- 本批不证明跨层结构一致或业务完成。clientBuildId 是旧 Vite 启动时标记，不能当作全部热更新模块的当前版本。

## 修后现场复测

提交 `a1c44ee4e` 已推送；按仓库流程重新安装 core、打包后端、冻结安装前端依赖后，后端在 18:45:56.069（Asia/Shanghai）就绪。18:46:48—18:47:16 对同一资源和 metadataTableId 单次 physical 回读成功，没有 DDL、同步或业务写入。Trace `trace_4c890525-672b-405e-b494-6dcd094044dd`，见 [attempt-2.evidence.json](agent-evaluation/database-verification-001/attempt-2.evidence.json)。

模型报告实际表为 PUBLIC.PRODUCT、请求名 product、规则 upper、解析方式 unquoted-case-fold，10 列、1 条主键、1 条索引、双向外键各 0 条。工具成功由当前 UI/Trace 确认；上述完整字段值来自模型摘要，工具卡片原始结果被截断，尚未作为独立原始语义审计。隔离反例、已加载修复和同目标成功共同支持大小写根因，置信度高。

3 个完成模型轮 input=30,618、output=771、cache_read=20,800，cache_creation 未提供。历史上下文不同且目的为修复复测，不能与首轮据此计算 token 节省。

后续：跨层字段/表行为差异、完整需求分母和版本证据继续按主计划推进；只读结果不具备运行验收含义。
