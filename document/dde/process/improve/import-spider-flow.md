# 借鉴 spider-flow 改进 locode DDE 逻辑引擎 —— 架构分析与组件丰富方案

> 背景：`/Users/codefan/projects/openSource/spider-flow` 是一个开源的可视化网络爬虫项目，其「流程定义 + 执行方式」与本项目 `locode-platform-core` / `locode-platform-adaptor` 中的 DDE 业务逻辑处理引擎（`net.locode.platform.dde`）高度相似。本文档分析两者架构，提炼 spider-flow 的优点，并给出在 DDE 中吸收这些优点、丰富引擎组件（使其能覆盖爬虫功能）的落地方案。

---

## 一、核心结论

**这两个引擎本质上是"同源"的图编排引擎** —— 都是用「节点 + 边」组成的 DAG 来编排业务/抓取流程，都按一个 type 字符串注册执行器，都用表达式驱动分支与参数。区别在于：

- **locode DDE 在企业级特性上远比 spider-flow 成熟**（事务、断点调试、调用日志、缓存、定时任务、i18n、模块化调用、90+ 业务节点）；
- **spider-flow 在「爬虫 / IO 并发」和「可视化元数据自描述」两点上做得更好**。

因此，**让 DDE 覆盖爬虫功能完全可行 —— 无需重写引擎，只需补两类东西：**

1. 几个爬虫专用组件（HTML 解析提取、抓取增强 HTTP、URL 去重、正则提取）；
2. 把 `cycle` 循环节点改造为支持并发迭代（吸收 spider-flow 的并发模型）。

---

## 二、两个引擎的架构详解

### 2.1 spider-flow 架构

模块划分：`spider-flow-api`（接口与模型）/ `spider-flow-core`（核心实现）/ `spider-flow-web`（Web 界面）。

**① 流程图模型（DAG / XML）**
- `org.spiderflow.model.SpiderNode`：节点，含 `jsonProperty`（属性 Map）、`nextNodes`/`prevNodes`（边）、`condition`（流转条件）、`exception`（异常流转）、`transmitVariable`（变量传递）、`counter`（执行计数，供 Join 使用）。
- 流程以 XML 序列化，运行时 `SpiderFlowUtils.loadXMLFromString` 加载为节点图。

**② 执行调度（`org.spiderflow.core.Spider`）**
- 从 root 节点遍历 DAG，按节点的 `shape` 属性找到对应 `ShapeExecutor`；
- 用 `Future` 队列异步执行，节点完成后执行 `nextNodes`；
- 内置：条件分支（`executeCondition`）、异常流转、死循环检测（`ATOMIC_DEAD_CYCLE`）。

**③ 两种核心扩展点**
- `ShapeExecutor`（节点级）：`supportShape()` + `execute(node, context, variables)`，对应流程图中的"形状/节点"；
- `FunctionExecutor`（函数级）：`getFunctionPrefix()`，在表达式里调用，如 `${json.parse(...)}`、`${extract.xpath(...)}`；
- `FunctionExtension`（对象方法扩展）：给已有对象类型挂方法，如 `resp.xpath()`；
- `Grammerable`（语法提示）：向可视化编辑器暴露可用函数/变量，用于自动补全。

**④ 表达式引擎（自研）**
- `ExpressionEngine` 接口，`${...}` 模板语法；自研 Tokenizer / Parser / AST / Interpreter；
- 支持变量插值、函数调用、对象方法扩展。

**⑤ 数据提取（`ExtractUtils`）**
- jsoup（CSS 选择器）、Xsoup（XPath）、fastjson JSONPath、正则表达式 —— 四种提取方式统一封装。

**⑥ 并发与控制**
- 父子线程池（`SpiderFlowThreadPoolExecutor` + `SubThreadPoolExecutor`）；
- 4 种提交策略（`linked` / `child` / `parent` / `random`）；
- `ForkJoinExecutor` 节点汇合并行分支；
- 内置循环（`loopCount`）、重试（`retryCount`/`retryInterval`）、限速（`sleep`）、布隆去重（`BloomFilter`）、Cookie 管理、代理。

**⑦ 可视化友好**
- `Shape`（节点形状元数据：name/label/image/desc）、`Grammer`（语法提示）、`@Comment`/`@Example` 注解（函数自描述）。

### 2.2 locode DDE 架构

核心包：`net.locode.platform.dde.engine`（引擎）、`net.locode.platform.dde.model`（模型，位于 `locode-platform-adaptor`）、`net.locode.platform.dde.engine.bizopt`（操作节点，按 file/logic/system/workflow/data 五大类分包）。

**① 流程图模型（DAG / JSON）**
- `net.locode.platform.dde.model.OptNode`：节点（id / type / name / exceptionAsError / logLevel / callParams / indegree）；
- `net.locode.platform.dde.model.LinkEdge`：边（sourceNodeId / targetNodeId / expression / stepOrder / edgeType，`edgeType="P"` 表示参数依赖边，用于入度计算）；
- 流程以 JSON 存储：`{nodes:[], edges:[]}`，`DataOptStep.mapData` 解析。

**② 执行调度（`BizOptFlowImpl`）**
- `runModule` 循环 `runStep`，基于栈的拓扑遍历（`DataOptStep`）；
- `DataOptStep` 已支持拓扑排序：多依赖节点用 `indegree` + `preparingNode` 计数，所有入边完成后才入栈执行 —— 但**执行本身是单线程同步的**；
- 控制节点：`start` / `cycle`（`range`/`forEach`/`traverseTree`，有 break/continue） / `branch`（分支，支持 else） / `callModule`（模块调用） / `results`（返回）；
- 业务节点：90+ `BizOperation`，按 type 注册。

**③ 企业级特性（DDE 远比 spider-flow 成熟的部分）**
- 事务管理（`AbstractSourceConnectThreadHolder.commitAndRelease` / `rollbackAndRelease`）；
- 断点调试（`RUN_TYPE_DEBUG` + `breakStepNo` / `debugId`）；
- 调用日志（`CallApiLog` / `CallApiLogDetail`，按 logLevel 分级）；
- Redis 结果缓存（`RunOptApiImpl.callOptApi` 的 buffer 机制）；
- 定时任务（`TASK_TYPE_TIMER` + Cron 表达式，`callApiFromAgent`）；
- 国际化（`MessageSource` + locale）；
- 模块化调用（`callModule` 调用子 API，参数作用域隔离）。

**④ 数据模型（`BizModel`）**
- `bizData`：节点数据集（按 nodeId 存的 Map）；
- `stackData`：栈数据（请求参数 / headers / cookies / session / body）；
- `optResult`：运行结果。

**⑤ 表达式（`VariableFormula` + `BizModelJSONTransform`）**
- `com.centit.support.compiler.VariableFormula`（Centit 自研）；
- `OptNodeParamUtil` 统一取参（自动计算表达式）；行级计算用 `DataRowVariableTranslate`。

**⑥ 新增组件规范（重要 —— 后续扩展必须遵循）**
1. 实现 `@FunctionalInterface interface BizOperation`，单方法 `runOpt(BizModel, OptNode, DataOptContext) -> ResponseData`；
2. 标注 `@Service("xxxOperation")`；
3. 用 `OptNodeParamUtil.getXxxParam(node, varTrans, "paramName", default)` 取参（自动算表达式）；
4. 用 `bizModel.putDataSet(node.getId(), data)` 存结果；
5. 返回 `BizOptUtil.createResponseSuccessData(count)` 或错误响应；
6. 在对应的 `A*OperationRegister` 的 `@PostConstruct registerOperation()` 中注册 type（如 `ADataOperationRegister`）；
7. 参数结构以 JavaDoc 注释形式写在类头（`type: xxx` + 每个字段的说明）。

---

## 三、架构对比总表

| 维度 | locode DDE | spider-flow |
|------|-----------|-------------|
| 流程存储 | JSON（`nodes`+`edges`，`DataOptStep`） | XML（`SpiderFlowUtils.loadXMLFromString`） |
| 执行模型 | **同步**，基于栈的拓扑遍历（`indegree`+`preparingNode`） | **异步**，Future 队列 + 父子线程池 |
| 执行器接口 | `BizOperation.runOpt(bizModel,node,ctx)` | `ShapeExecutor.execute(node,ctx,vars)` |
| 注册方式 | `A*OperationRegister.@PostConstruct` → `bizOptFlow.registerOperation(type,opt)` | Spring 扫描 `@Component`，按 `supportShape()` 注册 |
| 控制节点 | start / cycle(range/forEach/traverseTree, 有 break/continue) / branch / callModule / results | start / loop / forkJoin / output / process |
| 业务节点数 | **90+**（file/logic/system/workflow/data 五大类） | ~12 shape + 一批函数 |
| **节点级并发** | ❌ 无（拓扑"顺序"执行） | ✅ 父子线程池 + 4 种提交策略 + ForkJoin 汇合 |
| 企业级特性 | 事务 / 断点调试 / 调用日志 / Redis 缓存 / 定时任务 / i18n / 模块化调用 | 较弱（仅死循环检测、通知） |
| 表达式 | `VariableFormula`（Centit 自研）+ 行级 `DataRowVariableTranslate` | 自研模板引擎 + `FunctionExecutor` 函数库 |
| 数据提取 | 偏 JSON / SQL / ES | jsoup(CSS) + Xsoup(XPath) + JSONPath + 正则 |
| 可视化元数据 | 节点配置写在 JavaDoc 注释里，前端硬编码 | `Shape` + `Grammerable` + `@Comment/@Example`，编辑器可自动补全 |

---

## 四、spider-flow 值得吸收的优点

### 优点 1 —— 节点级并发执行模型（最有价值）

`Spider.executeRoot` 为每个流程建子线程池，节点配 `threadCount`，循环次数自动展开成并发任务（`executeNode` 里的 `tasks` 列表），用 `ForkJoinExecutor` 汇合并行分支。

DDE 的 `DataOptStep` 虽然做了拓扑排序，但 `runStep` 是**单线程同步**的，无法并行抓取。这是爬虫 / 批量 HTTP 调用场景的核心能力缺口。

**吸收建议**：DDE 给 `cycle` 节点增加并发迭代能力，或新增「并行网关」控制节点；引入一个有界线程池，但要保留 DDE 已有的事务 / 日志 / 断点特性。

### 优点 2 —— 面向可视化编辑器的元数据自描述

spider-flow 用 `@Comment`/`@Example` 注解 + `Grammerable.grammers()` 把函数和参数暴露给前端，编辑器据此渲染配置面板和表达式补全。

DDE 节点的参数说明全压在（如 `HttpServiceOperation` 的）大段 JavaDoc 里，前端编辑器得逐个硬编码 —— 这是 preview 编辑器集成时的痛点。

**吸收建议**：DDE 增加节点参数 schema 描述（输入参数 schema、输出 schema），用注解或 JSON Schema 统一描述，前端编辑器据此动态渲染配置面板。

### 优点 3 —— 函数式扩展 + 数据提取工具集

`FunctionExecutor`（按前缀注册，如 `json.parse`）+ `FunctionExtension`（给对象挂方法，如 `resp.xpath()`）+ `ExtractUtils`（CSS / XPath / JSONPath / 正则统一封装）。这套设计让"从一段 HTML 抽字段"在表达式里一行就能写完。

**吸收建议**：DDE 丰富提取类函数与提取类组件（CSS / XPath / 正则提取）。

---

## 五、DDE 覆盖爬虫功能 —— 组件差距清单

爬虫 = **HTTP 抓取 → 数据提取 → 翻页循环 → 去重 → 存储**。逐项对照：

| 爬虫能力 | DDE 现状 | 缺口 |
|---------|---------|------|
| HTTP 抓取 | ✅ `HttpServiceOperation`（偏 API 调用） | ❌ 缺重试 / 限速 / 代理 / 跳过 TLS / 自动 Cookie / 返回原始 HTML |
| HTML 解析提取 | ❌ 几乎没有 | ❌ **最关键**：缺 CSS 选择器 / XPath / HTML→结构化 |
| JSONPath 提取 | 🟡 部分（fastjson） | 🟡 可补一个专门操作 |
| 正则提取 | ❌ | ❌ 缺 `RegexpExtractOperation` |
| 翻页循环 | ✅ `cycle(range/forEach)` 可复用 | 🟡 需补 URL 模板拼接函数 |
| URL 去重 | ❌ | ❌ 缺布隆过滤器组件（spider-flow 的 `BloomFilter` 思路） |
| 并发抓取 | ❌ | ❌ cycle 不支持并发迭代 |
| 数据存储 | ✅ `query`/`update`/`sqlWrite`/`esWrite`/`redisWrite`/`excel` | ✅ 已完备 |
| 文件落地 | ✅ `SaveFileOperation` 等 | ✅ 已完备 |

---

## 六、新增组件详细设计（路线 A）

> 设计目标：完全遵循 DDE 现有 `BizOperation` 规范（`OptNodeParamUtil` 取参、`BizOptUtil` 返回、`callParams` 注释规范），不改引擎核心，低风险可独立上线。

### 6.1 组件一：`CrawlerRequestOperation`（type: `crawlerHttp`）

**定位**：在现有 `HttpServiceOperation` 之上，补齐爬虫场景的抓取增强能力。可直接复用 `HttpExecutor` / `HttpExecutorContext`。

**新增 callParams**（在 `HttpServiceOperation` 已有参数基础上）：

| 参数 | 类型 | 默认 | 说明 |
|------|------|------|------|
| retryCount | int | 0 | 失败重试次数（spider-flow `retryCount`） |
| retryInterval | int(ms) | 0 | 重试间隔 |
| sleep | 表达式 | 无 | 请求间限速睡眠时间（ms，可表达式）（spider-flow `sleep`） |
| proxy | 表达式 | 无 | 代理 `host:port`（spider-flow `proxy`） |
| skipTls | boolean | false | 是否跳过 TLS 证书校验 |
| cookieAutoSet | boolean | true | 是否自动管理 Cookie（上下文级） |
| returnRaw | boolean | false | 是否返回原始响应体（HTML/文本，不做 JSON 解包） |

**返回**：`returnRaw=true` 时把原始字符串存入 `bizModel` 数据集；否则复用现有 JSON 解包逻辑。

**参考实现**：`spider-flow RequestExecutor.execute`（重试 / 限速 / 代理 / 布隆去重 / Cookie）。

### 6.2 组件二：`HtmlParseOperation`（type: `htmlParse`） —— 最关键

**定位**：引入 jsoup + xsoup，按一组「字段 → 选择器(XPath/CSS)」规则，从 HTML 文本抽出结构化数据集。直接复刻 spider-flow `ExtractUtils` 的能力。**这是让 DDE 真正具备"解析网页抽字段"能力的核心组件，建议优先实现。**

**callParams 结构**：

```json
{
  "type": "htmlParse",
  "callParams": {
    "source": { "__type__": "variable", "value": "crawlerNode.html" },
    "itemSelector": "div.result-list > div.item",
    "extractType": "css",
    "fields": {
      "__type__": "list-as-map",
      "value": [
        { "key": "title",    "selector": "h3 a",         "attr": "",     "type": "text" },
        { "key": "link",     "selector": "h3 a",         "attr": "href", "type": "attr" },
        { "key": "summary",  "selector": ".summary",     "attr": "",     "type": "html" },
        { "key": "publishDate", "selector": ".date",     "attr": "",     "type": "text" }
      ]
    },
    "nextPageSelector": "a.next",
    "nextPageAttr": "href"
  }
}
```

**字段说明**：
- `source`：HTML 文本来源（通常是上游 `crawlerHttp` 节点的输出）；
- `itemSelector`：列表项选择器，匹配出 N 个 item，每个 item 抽一条记录；
- `extractType`：`css` 或 `xpath`，决定 `selector` 用哪种语法；
- `fields`：字段抽取规则表，`type` 支持 `text`/`html`/`outerHtml`/`attr`（对应 `ExtractUtils` 的 `getTextBySelector`/`getHTMLBySelector`/`getOuterHTMLBySelector`/`getAttrBySelector`）；
- `nextPageSelector` + `nextPageAttr`：可选，抽出"下一页"URL，配合 `cycle` 实现翻页。

**返回**：`List<Map>` 结构化数据集存入 `bizModel`（节点 id），`ResponseData` success count = 记录数。

**依赖**：`org.jsoup:jsoup`、`us.codecraft:xsoup`（与 spider-flow 一致）。

### 6.3 组件三：`UrlDedupOperation`（type: `urlDedup`）

**定位**：URL / 内容去重，Guava `BloomFilter`，可持久化到工作目录。参考 `RequestExecutor.createBloomFilter` / `afterEnd`。

**callParams 结构**：

```json
{
  "type": "urlDedup",
  "callParams": {
    "data": { "__type__": "variable", "value": "listNode" },
    "urlField": "link",
    "capacity": 5000000,
    "errorRate": 0.00001,
    "persistKey": "crawl-demo-001"
  }
}
```

**行为**：对数据集中每条记录的 `urlField` 做布隆判定，已存在的过滤掉，返回去重后的子集；首次创建按 `capacity`/`errorRate` 建过滤器，`persistKey` 相同的流程复用同一过滤器并持久化。

**依赖**：`com.google.guava:guava`（`BloomFilter`）。

### 6.4 组件四：`RegexpExtractOperation`（type: `regexExtract`）

**定位**：正则分组提取，复刻 `ExtractUtils.getMatchers`。

**callParams 结构**：

```json
{
  "type": "regexExtract",
  "callParams": {
    "source": { "__type__": "variable", "value": "htmlNode.raw" },
    "pattern": "id=(\\d+)&name=([\\w\\u4e00-\\u9fa5]+)",
    "groups": [1, 2],
    "fieldNames": ["userId", "userName"],
    "firstOnly": false
  }
}
```

**行为**：`firstOnly=true` 只取首个匹配（单条 Map），否则取全部匹配（List<Map>，按 `fieldNames` 命名分组）。

### 6.5 注册

在 `engine/bizopt/data/ADataOperationRegister` 的 `@PostConstruct registerOperation()` 中追加：

```java
bizOptFlow.registerOperation("crawlerHttp", crawlerRequestOperation);
bizOptFlow.registerOperation("htmlParse", htmlParseOperation);
bizOptFlow.registerOperation("urlDedup", urlDedupOperation);
bizOptFlow.registerOperation("regexExtract", regexpExtractOperation);
```

### 6.6 组合示例：列表 + 详情二级爬取流程

仅用现有 + 新增组件即可拼出完整爬虫（无需改引擎）：

```
start
  └─ crawlerHttp(列表页) ──► htmlParse(列表项) ──► urlDedup(过滤已抓)
        └─ cycle(forEach: 每条详情链接)
              └─ crawlerHttp(详情页) ──► htmlParse(详情字段)
                    └─ sqlWrite(入库)
```

---

## 七、落地路线

### 路线 A（低风险、高性价比，先做）—— 只加组件，不动引擎核心

1. `CrawlerRequestOperation`（type: `crawlerHttp`）
2. `HtmlParseOperation`（type: `htmlParse`）—— **最关键，优先**
3. `UrlDedupOperation`（type: `urlDedup`）
4. `RegexpExtractOperation`（type: `regexExtract`）

配合现有 `cycle` + URL 模板表达式，翻页爬取、列表+详情的二级爬取都能拼出来。

### 路线 B（中长期增强，吸收优点 1/2）—— 引擎层

1. `cycle` 节点增加 `concurrent` 属性 + 有界线程池，让循环体并发执行（吸收 spider-flow 并发模型，但保留 DDE 事务/日志/断点特性）；
2. 新增「并行网关」控制节点（类似 `ForkJoinExecutor`）；
3. 节点参数 schema 化：用注解或 JSON Schema 描述每个 Operation 的入参/出参，前端编辑器动态渲染（吸收优点 2）。

---

## 八、下一步计划

1. **先做 `HtmlParseOperation`**：爬虫最核心、最能直接见效，不改引擎、风险最低。
2. 再依次实现 `CrawlerRequestOperation`、`UrlDedupOperation`、`RegexpExtractOperation`。
3. 每个组件实现后补单元测试 + 本文档「组合示例」的端到端流程验证。
4. 路线 B 作为中长期增强，视实际抓取性能需求推进。

---

## 附录：关键类索引

### spider-flow
| 角色 | 类 |
|------|----|
| 核心调度 | `org.spiderflow.core.Spider` |
| 节点模型 | `org.spiderflow.model.SpiderNode` |
| 节点执行接口 | `org.spiderflow.executor.ShapeExecutor` |
| 函数执行接口 | `org.spiderflow.executor.FunctionExecutor` |
| 对象方法扩展 | `org.spiderflow.executor.FunctionExtension` |
| 语法提示 | `org.spiderflow.Grammerable` / `org.spiderflow.model.Grammer` |
| 上下文 | `org.spiderflow.context.SpiderContext` |
| 表达式引擎 | `org.spiderflow.ExpressionEngine` / `DefaultExpressionEngine` |
| 数据提取 | `org.spiderflow.core.utils.ExtractUtils` |
| HTTP 请求节点 | `org.spiderflow.core.executor.shape.RequestExecutor` |
| 并行汇合 | `org.spiderflow.core.executor.shape.ForkJoinExecutor` |
| 循环 | `org.spiderflow.core.executor.shape.LoopExecutor` |

### locode DDE
| 角色 | 类 | 模块 |
|------|----|------|
| 流程执行引擎 | `net.locode.platform.dde.engine.impl.BizOptFlowImpl` | core |
| API 执行入口 | `net.locode.platform.dde.engine.impl.RunOptApiImpl` | core |
| 执行器接口 | `net.locode.platform.dde.engine.BizOperation` | adaptor |
| 节点模型 | `net.locode.platform.dde.model.OptNode` | adaptor |
| 边模型 | `net.locode.platform.dde.model.LinkEdge` | adaptor |
| 拓扑步骤 | `net.locode.platform.dde.model.DataOptStep` | adaptor |
| 业务数据模型 | `net.locode.platform.dde.model.BizModel` | adaptor |
| 上下文 | `net.locode.platform.dde.model.DataOptContext` | adaptor |
| 取参工具 | `net.locode.platform.dde.utils.OptNodeParamUtil` | core |
| 表达式桥接 | `net.locode.platform.dde.utils.BizModelJSONTransform` | core |
| 常量 | `net.locode.platform.dde.utils.ConstantValue` | adaptor |
| HTTP 操作（可复用） | `net.locode.platform.dde.engine.bizopt.data.HttpServiceOperation` | core |
| 组件注册（追加处） | `net.locode.platform.dde.engine.bizopt.data.ADataOperationRegister` | core |
