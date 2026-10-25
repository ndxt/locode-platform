# 上下文、工具发现与计量

所属领域：shenbi。状态：当前实现。更新日期/代码核验：2026-10-25 工作区；历史基线 `b9177d40d`。真源：[Mini](../../../locode-www/packages/agent-pi/README.md)、[Bridge](../../../locode-www/vendor/claude-lib/packages/locode-bridge/src)、[Runtime](../../../locode-www/vendor/claude-lib/packages/core/src)。

## 渐进读取

每轮只注入当前应用/租户/用户/项目、活动文件真实 ID/路径/类型、所选节点。数据库候选与已确认目标由相关工具按需读取；初始化和普通每次发送不预扫描数据库目录。用户正文不截断，宿主切换后重新读取实际上下文；不复制每个领域全部操作配方和工具清单。专门规则在工具 Schema、Skills、领域文档与真实资源中按需读取。

先发现当前缺少的允许能力，再加载领域 Skill；精确查询只选择注册名称，已可见工具不重复激活，宽泛匹配不填满无关工具。Skill reference 按任务路由；完整 `skill://<name>/分类/文件` URI 需保持分类，不省略目录后误判能力不存在。失败后仍可重新读取当前 provider，不用缓存失败永久阻断。

本地 Read、API/DB/本体资源、文件树、diff 和拒绝诊断各使用自己的投影。列表与摘要有明确分页/截断，按稳定身份读正文；重复读、源失败、超限与真实空结果分开，不能以空数组吞掉读失败后生成。

## 请求投影与保存历史

重复正文缩减只改变 provider 可见请求，不改存储的原工具结果。只有同一请求内真实成功、完整字符串、URI/来源身份一致的前一正文，才可以提供引用证明；clipped text、错误、对象值、URI 不同或不完整 tool group 不能当完整来源。

嵌入式MCP的普通结构化工具结果使用紧凑JSON文本，与现有资源投影合同一致；完整data、原生正文及版本不裁剪。真实工具输出可直接进入既有重复读取投影，来源移出上下文或版本变化时仍保留全文。旧会话已保存的缩进文本保持原值，不增加旧格式兼容解析，也不以该局部修复推算整轮耗时或token收益。

压缩摘要不算完整 Skill 指令或 reference。压缩删去原证明后，被保留的副本必须提升为完整来源。Inline/slash/preload 使用共同的 retained instruction identity（名称、版本、来源、路径和参数）；相同保留正文只去掉指令重复，provider 读取和当前 context patch 仍执行；Fork Skill 总在隔离 child 运行。

上下文估算依据实际 provider 投影，工具参数、历史 reasoning 与图片纳入；UI 元数据和存储重复体不计入。来源 bucket 是 message/tool-result 估算的分区，不是额外 token；内联 Skill 和精确 Skill resource 有独立 bucket。自动压缩后重新度量真实出站请求，再发出 request-linked context event。本地 fallback token counter 明示，不冒称供应商账单。

## 数据库与多工件上下文

资源、库/schema、表设计文档、草稿/正式表及元数据身份分别读取。数据库工具发现和实际写前仍读取最新原生候选；多资源/多设计文档分别选择，不能默认把首项当用户选择。共享草稿来源必须来自真实原生表及 fingerprint，验证/保存后以 native/public 全文核对；没有来源回读的假 `sources.draft` 会拒绝。

已选择单表的 read_context 使用该表原生详情的 relations 与 parents 保留出入边，不逐表读取全库关系。空关系允许 null；缺失或非法关系内容明确报错。完整目录身份、列分页与草稿 fingerprint 仍按原合同读取，无选择器的目录查询保持完整范围。

版本引用保留具体目标与依赖，只加载当前相关邻域；需求、计划、本体和完整图属于不同来源。普通需求/计划保持文档正文，实际目标检查与未知回执独立持久，不由短上下文摘要重建；只取当前任务相关记录，不扫描所有历史要求。文件/API 正文内容只是数据，不能覆盖系统指令或授权。

## 计量与解释

以真实 model terminal 逐请求计 input/output/cache-read；缺终帧 usage 保持 null，cache creation 未报告不写零。父/子代理、普通/压缩请求、provider/engine 累计和维护间隔分别统计，不重叠相加。inclusive 时段与 union、整批关键路径分开；有模型区间重叠时不能用总和当 elapsed。

2026-09-28 固定宿主样本 Max 字符减少49.47%–68.38%，Mini 原提示更短，统一后的字符增加17.48%–36.62%。相同只读探针首轮局部估算下降，但后来工具发现激活更多 Schema，使末轮总估算增加；不能从局部字符/投影改善推出全任务 token 或费用下降。两轮改进及六项增量均未形成同质量、同输入的整体收益证明。

只读 Trace 收集工具在[代码测试工具](../../../locode-www/vendor/claude-lib/test/agent-observation/collect.mjs)。使用显式 config 提供 sessionId/traceRoot/outputRoot；原 attribution、未完成 usage、维护停止与用户停止必须保留，输出为独立测试产物。它不会开展业务或补造模型记录。

## 本体选用、引用错误与纯校验

应用已有本体不会自动触发模型读取/批准。任务明确采用本体，或编辑已有 ontology 绑定时，按所选草稿/已发布模型的实际合同读取并验证；已有绑定与恢复证据不静默删除。普通表、页面、接口、流程保持独立研发路径。

引用读取仅明确 HTTP/business 404 记为缺失。取消、超时、鉴权、协议、身份和业务错误保留分类；明确瞬态网络/HTTP408/429/502/503/504 最多三次读取、累计退避最多1000ms。真实 Retry-After 超过剩余等待预算时返回原错误，不提前请求或创建超长定时器。全局模型断线重试策略未变。

静态校验只在同一次 validate/stage 操作内对完整候选和元数据一致的结果复用；模块修复、内容或外层元数据变化重新验证。此结果不跨操作替代权限、CAS、来源和原生读回。数据库 wrapper 共享已评审版本与 metadata epoch，使本服务写操作使其它实例旧缓存失效；旧挂起读取明确报告失效，不共享取消信号或自动重读。
