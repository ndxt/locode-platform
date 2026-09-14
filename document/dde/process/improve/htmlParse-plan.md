# htmlParse 组件研发计划

> 本计划为 [`import-spider-flow.md`](./import-spider-flow.md) 路线 A 的第一步落地：改进 HTTP 组件 + 重构响应数据类 + 新增 htmlParse 组件。
> **状态：待确认。确认后按"实施步骤"顺序执行。**

---

## 0. 目标与范围

三件事，依次完成：

| # | 任务 | 模块 |
|---|------|------|
| 准备 1 | `HttpServiceOperation` 参数 `autoUnpack`+`returnAsFile` → 枚举 `respondType`（json/string/innerJson/file） | 后端 core |
| 准备 2 | `HttpReceiveJSON` 重构为 `HttpRespondData`（新增 string 能力，并优化设计） | 后端 core |
| 主体 | 新增 `HtmlParseOperation`（type: `htmlParse`，中文名「html文件解析」） | 后端 core + 前端 schema |

---

## 1. 现状关键事实（已核实）

- **`HttpReceiveJSON` 影响面**：仅 3 个文件引用 —— `HttpReceiveJSON.java`(自身)、`HttpServiceOperation.java`(7处)、`BizOptFlowImpl.java`(2处，import + 第263行 `HttpReceiveJSON.valueOf(returnData)`)。重构可控。
- **依赖**：项目 pom 无 `jsoup` / `xsoup`，需新增。spider-flow 使用 jsoup `1.11.3` + xsoup `0.3.1`。
- **`BizOptUtil`**：`createResponseSuccessData(int success)`、`createResponseData(int success,int error,int code,String msg)`、`createLogDetail(...)`。
- **取参**：`OptNodeParamUtil` 提供 `getStringParam/getIntParam/getBooleanParam/getMapParam/getArrayParam/getFileParam/getParam`，自动处理 `__type__`（template/variable/variable-template/json-string/list-as-map/fileId/filePath）。
- **前端 contract**：新节点需在 `contracts/gateway/nodes/index.ts` **4 处**登记（import / export / `gatewayNodeContracts[]` 数组 / `gatewayFocusedProps` map）。`filter.ts` 的 `objectListProp` 是「字段规则表」的现成模板。`props.ts` 提供 `enumProp/enumOption/variableProp/fileProp/objectListProp/textProp`。
- **category**：数据处理类统一用 `gateway-data-proc`（filter/append/map 等 22 个节点均在此类）。

---

## 2. 准备 1：HttpServiceOperation 改用 respondType 枚举

### 2.1 respondType 语义映射

| respondType | 原 returnAsFile | 原 autoUnpack | 响应处理方式 | 对应 HttpRespondData 工厂 |
|-------------|-----------------|---------------|--------------|---------------------------|
| `json` | false | false | 解析为 JSON 对象/数组，**不**做 `{code,message,data}` 解包 | `dataOfJson(str)` |
| `string` | false | false | **保留响应原始字符串**（HTML/纯文本，供 htmlParse 解析） | `stringOf(str)` ← 新增 |
| `innerJson` | false | true | 解析为 JSON 并自动解包 `{code,message,data}` 取 data | `valueOfJson(str)` |
| `file` | true | — | 保持现有逻辑：下载为 `FileDataSet` | （不走 HttpRespondData） |

> `string` 是本次唯一新增语义，正是爬虫链路中 htmlParse 的上游数据来源。

### 2.2 改动点（`HttpServiceOperation.java`）

1. **删除**第 214-215 行的 `autoUnpack`、`returnAsFile` 两个布尔取参；
2. **新增** `String respondType = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "respondType", "json");`（默认 json，向后兼容）；
3. **重构** `stringToReceiveJson(String jsonStr, boolean unpacked)` → 改名为 `stringToRespondData(String jsonStr, String respondType)`，按 respondType 分支调用 `HttpRespondData` 的对应工厂；
4. **替换**所有 `HttpReceiveJSON receiveJson` → `HttpRespondData respond`，类型/方法名随之更新；
5. **get 分支的 returnAsFile 判断**（第 297 行）改为 `if("file".equals(respondType))`；
6. **返回逻辑**（第 315-332 行）：`dataSet = respond.getData()`；成功返回依据 `respondType` 是否为 `innerJson` 决定是否带 code/message（保持原 autoUnpack 语义）；
7. **更新 `runOpt` 的 JavaDoc 注释**：把 `autoUnpack`/`returnAsFile` 说明替换为 `respondType` 枚举说明。

### 2.3 runOpt 注释（新）

```java
/**
 * type: http —— HTTP(S) 服务调用
 * httpServiceId : HTTP(S) 服务资源ID（必填）
 * method       : get | post | put | delete，默认 post
 * url          : 相对于服务 baseUrl 的路径
 * timeOut      : 超时（毫秒）
 * respondType  : 响应处理方式 json | string | innerJson | file，默认 json
 *                json     —— 解析为 JSON 对象/数组，不做 {code,message,data} 解包
 *                string   —— 保留响应原始字符串（HTML/纯文本），可用于 htmlParse 解析
 *                innerJson —— 解析为 JSON 并自动解包 {code,message,data}（Locode 平台标准结构）
 *                file     —— 将响应作为文件（FileDataSet）返回
 * inheritParameter / parameters / inheritHeader / headers / inheritCookie / cookies
 * bodyType     : multipart | file | json | form | soap（仅 post/put）
 * fileFieldName / file / body  ……（同现状）
 */
```

---

## 3. 准备 2：HttpReceiveJSON → HttpRespondData 重构

### 3.1 现状合理性评估

`HttpReceiveJSON` 现有问题：
1. **命名误导**：类名 `ReceiveJSON`，但实际承载的不一定是 JSON（重构后还要承载 string），应改为 `HttpRespondData`；
2. **`valueOf` 的自动解包判断耦合在工厂方法里**：`isResponseData` 由"是否同时含 code/message 且无其他字段"推断，逻辑隐蔽，难以复用；
3. **缺少 string 原文承载能力**（本次需补）；
4. 字段 `resObj`/`resJSONObject` 双存，`getData()` 分支较多，可简化。

### 3.2 HttpRespondData 设计

> 文件：`locode-platform-core/src/main/java/net/locode/platform/framework/common/HttpRespondData.java`（由 HttpReceiveJSON.java 重命名而来）。
> 设计原则：保留对外行为兼容（方法签名不变），仅新增 string 能力 + 语义更清晰；`resObj` 统一承载 `JSONObject | JSONArray | String`。

**核心字段**
```java
public class HttpRespondData implements ToResponseData {
    /** 响应体原始对象：JSONObject / JSONArray / String */
    private Object resObj;
    /** 是否为框架标准响应 {code,message,data}（仅 innerJson 场景为 true） */
    @Getter private boolean isResponseData;
    /** 当 isResponseData 时，标准化的 code/message/data 容器 */
    private JSONObject resJSONObject;
}
```

**静态工厂（保留 + 新增）**
| 工厂 | 用途 | 对应 respondType |
|------|------|------------------|
| `dataOf(Object)` | 原始数据，不解析（保留） | — |
| `valueOf(Object)` | 自动判断是否标准响应并解包（保留） | innerJson |
| `dataOfJson(String)` | 字符串解析为 JSON，不判断解包（保留） | json |
| `valueOfJson(String)` | 字符串解析为 JSON 并自动解包（保留） | innerJson |
| **`stringOf(String)`** ← 新增 | 直接承载原始字符串，isResponseData=false | **string** |
| **`stringOfJson(String)`** ← 新增 | stringOf 的空串保护版 | **string** |

**getData()**：`isResponseData` 取 `resJSONObject[data]`，否则直接返回 `resObj`（对 String 类型即返回原文）。

> 兼容策略：保留所有现有公开方法签名（getCode/getMessage/getData/getDataAs*/toResponseData/getJSONObject…），仅内部实现收敛；外部调用点只改类名与工厂选择，不改调用形态。

### 3.3 调用点更新（共 3 文件）

| 文件 | 改动 |
|------|------|
| `HttpReceiveJSON.java` | 重命名为 `HttpRespondData.java`，按 3.2 实现 |
| `HttpServiceOperation.java` | import + `receiveJson`→`respond` + 工厂按 respondType 选择（见 §2.2） |
| `BizOptFlowImpl.java` | import 改名；第263行 `HttpReceiveJSON.valueOf(returnData)` → `HttpRespondData.valueOf(returnData)` |

---

## 4. 主体：新增 HtmlParseOperation

### 4.1 组件定位

- **位置**：`locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/logic/HtmlParseOperation.java`
- **type**：`htmlParse`，中文名「**html文件解析**」
- **注册**：`ALogicOperationRegister.registerOperation()` 追加 `bizOptFlow.registerOperation("htmlParse", new HtmlParseOperation());`
- **能力**：引入 jsoup(CSS) + xsoup(XPath)，按「字段 → 选择器」规则从 HTML 抽取结构化数据集。复刻 spider-flow `ExtractUtils`。

### 4.2 callParams 设计（最终版）

```json
{
  "type": "htmlParse",
  "callParams": {
    "htmlType": "string",
    "htmlString": { "__type__": "variable", "value": "httpNode" },
    "itemSelector": "div.result-list > div.item",
    "extractType": "css",
    "fields": {
      "__type__": "list-as-map",
      "value": [
        { "key": "title",       "selector": "h3 a",   "type": "text" },
        { "key": "link",        "selector": "h3 a",   "type": "attr", "attr": "href" },
        { "key": "summary",     "selector": ".desc",  "type": "html" },
        { "key": "publishDate", "selector": ".date",  "type": "text" }
      ]
    },
    "nextPageSelector": "a.next",
    "nextPageAttr": "href"
  }
}
```

**字段说明**

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `htmlType` | enum `string`\|`file` | 是 | HTML 来源类型 |
| `htmlString` | variable | htmlType=string 时必填 | HTML 文本数据集（通常是上游 http 节点 respondType=string 的输出） |
| `htmlFile` | file | htmlType=file 时必填 | HTML 文件 |
| `itemSelector` | string | 否 | 列表项选择器；匹配 N 个 item，每个抽一条记录；留空则对整篇文档抽一条 |
| `extractType` | enum `css`\|`xpath` | 否（默认 css） | 选择器语法 |
| `fields` | list-as-map | 是 | 字段抽取规则表，每条含 `key`/`selector`/`type`/`attr` |
| `fields[].type` | enum `text`\|`html`\|`outerHtml`\|`attr` | 否（默认 text） | text=纯文本;html=内部HTML;outerHtml=含标签;attr=取属性(配合`attr`) |
| `nextPageSelector` | string | 否 | 「下一页」元素选择器 |
| `nextPageAttr` | string | 否（默认 href） | 下一页链接取的属性 |

### 4.3 实现要点（伪代码骨架）

```java
public class HtmlParseOperation implements BizOperation {
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode node, DataOptContext ctx) throws Exception {
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);

        // 1. 取 HTML 文本
        String htmlType = OptNodeParamUtil.getStringParam(node, varTrans, "htmlType", "string");
        String html;
        if ("file".equals(htmlType)) {
            FileDataSet fs = OptNodeParamUtil.getFileParam(node, varTrans, fileManager,
                ctx.getOptApiInfo().getApplicationId(), "htmlFile");
            html = FileIOOpt.readInputStream(fs.getFileInputStream(), StandardCharsets.UTF_8);
        } else {
            html = StringBaseOpt.castObjectToString(OptNodeParamUtil.getParam(node, varTrans, "htmlString"));
        }
        if (StringUtils.isBlank(html)) {
            return BizOptUtil.createResponseData(0, 1, ObjectException.DATA_NOT_FOUND_EXCEPTION, "HTML 内容为空");
        }

        // 2. jsoup 解析
        Document doc = Jsoup.parse(html);
        String extractType = OptNodeParamUtil.getStringParam(node, varTrans, "extractType", "css");

        // 3. 定位列表项（无 itemSelector 则整篇为单项）
        List<Element> items = new ArrayList<>();
        String itemSelector = OptNodeParamUtil.getStringParam(node, varTrans, "itemSelector", "");
        if (StringUtils.isNotBlank(itemSelector)) {
            items = "xpath".equals(extractType)
                ? Xsoup.compile(itemSelector).evaluate(doc).getElements()
                : doc.select(itemSelector);
        } else {
            items.add(doc);
        }

        // 4. 字段抽取规则
        List<JSONObject> fieldRules = OptNodeParamUtil.getArrayParam(node, varTrans, "fields")
            .toJavaList(JSONObject.class);

        // 5. 逐项抽取
        List<Map<String, Object>> result = new ArrayList<>();
        for (Element item : items) {
            Map<String, Object> row = new HashMap<>();
            for (JSONObject f : fieldRules) {
                row.put(f.getString("key"), extractField(item, f, extractType));
            }
            result.add(row);
        }

        // 6. 下一页 URL（可选）
        String nextPageSel = OptNodeParamUtil.getStringParam(node, varTrans, "nextPageSelector", "");
        if (StringUtils.isNotBlank(nextPageSel)) {
            Element np = doc.selectFirst(nextPageSel);
            if (np != null) {
                String nextPageAttr = OptNodeParamUtil.getStringParam(node, varTrans, "nextPageAttr", "href");
                String nextUrl = np.attr(nextPageAttr);
                // 存入约定 key，供后续 cycle 节点判断翻页（见 §7 待确认）
                bizModel.putDataSet(node.getId() + "__nextPage", nextUrl);
            }
        }

        // 7. 输出
        bizModel.putDataSet(node.getId(), result);
        return BizOptUtil.createResponseSuccessData(result.size());
    }

    /** 单字段抽取：text/html/outerHtml/attr × css/xpath */
    private String extractField(Element ctx, JSONObject f, String extractType) { ... }
}
```

> 抽取规则对应 spider-flow `ExtractUtils`：text→`text()`、html→`html()`、outerHtml→`outerHtml()`、attr→`attr(name)`；xpath 走 `Xsoup.select(element, xpath).get()`。

### 4.4 前端 schema（新增 2 文件 + index.ts 登记）

**① `contracts/gateway/nodes/html-parse.ts`**（仿 filter.ts）

```typescript
import {COMPONENT_CONTRACT_V1_VERSION, type ContractProps} from '../../../types/contract';
import type {GatewayNodeContract} from '../shared';
import {
  enumOption, enumProp, fileProp, objectListProp, propEntry, textProp, variableProp,
} from '../props';

export const htmlParseProps: ContractProps = [
  propEntry('htmlType', enumProp('HTML来源类型:string(字符串)|file(文件)', [
    enumOption('string', '字符串'), enumOption('file', '文件'),
  ], { default: 'string', setter: 'enum' })),
  propEntry('htmlString', { ...variableProp('HTML字符串数据集(通常为http节点respondType=string的输出)'),
    dependsOn: { field: 'htmlType', op: 'eq', values: ['string'] }, required: true }),
  propEntry('htmlFile', fileProp('HTML文件', {
    dependsOn: { field: 'htmlType', op: 'eq', values: ['file'] }, resetOnHidden: 'default' })),
  propEntry('itemSelector', textProp('列表项选择器,匹配多个item每个抽一条;留空则整篇抽一条')),
  propEntry('extractType', enumProp('选择器语法:css|xpath,默认css', [
    enumOption('css', 'CSS'), enumOption('xpath', 'XPath'),
  ], { default: 'css', setter: 'enum' })),
  propEntry('fields', objectListProp('字段抽取规则列表', [
    { key: 'key', label: '字段名', prop: textProp('输出字段名', { default: '' }) },
    { key: 'selector', label: '选择器', prop: textProp('CSS或XPath选择器', { default: '' }) },
    { key: 'type', label: '取值方式', prop: enumProp('text|html|outerHtml|attr', [
        enumOption('text', 'text'), enumOption('html', 'html'),
        enumOption('outerHtml', 'outerHtml'), enumOption('attr', 'attr'),
      ], { default: 'text', setter: 'enum' }) },
    { key: 'attr', label: '属性名', prop: textProp('type=attr时取的属性名,如href/src', { default: '' }) },
  ], { key: '', selector: '', type: 'text', attr: '' })),
  propEntry('nextPageSelector', textProp('下一页元素选择器(可选),配合cycle实现翻页', { default: '' })),
  propEntry('nextPageAttr', textProp('下一页链接属性名,默认href', { default: 'href' })),
];

export const htmlParseContract: GatewayNodeContract = {
  componentType: 'Gateway.HtmlParse',
  nodeType: 'htmlParse',
  displayNameKey: 'html文件解析',
  category: 'gateway-data-proc',
  icon: 'Code',          // 或 FileSearch，待前端确认图标库
  color: '#22c55e',
  description: '按CSS/XPath选择器从HTML文本中抽取结构化数据',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: htmlParseProps,
  ports: {
    inputs: [{ id: 'html', label: 'HTML', dataType: 'string' }],
    outputs: [{ id: 'rows', label: '数据列表', dataType: 'array' }],
  },
};
```

**② `contracts/gateway/fixtures/nodeCallParams/htmlParse.json`**

```json
{
  "htmlParse": "html文件解析：按CSS或XPath选择器，从HTML字符串/文件中抽取结构化数据列表",
  "callParams": {
    "htmlType": "string|file,HTML来源类型,默认string",
    "htmlString": { "__type__": "variable", "value": "数据集名(通常是http节点respondType=string的输出)" },
    "htmlFile": { "__type__": "fileId", "value": "文件ID" },
    "itemSelector": "列表项选择器,匹配多个item每个抽一条记录;留空则整篇文档抽一条",
    "extractType": "css|xpath,选择器语法,默认css",
    "fields": {
      "__type__": "list-as-map",
      "value": [
        { "key": "输出字段名", "selector": "CSS或XPath选择器", "type": "text|html|outerHtml|attr", "attr": "type=attr时的属性名,如href" }
      ]
    },
    "nextPageSelector": "可选,下一页元素选择器,配合cycle实现翻页",
    "nextPageAttr": "可选,下一页链接属性名,默认href"
  }
}
```

**③ `index.ts` 登记**（4 处）：import、export、`gatewayNodeContracts[]`、`gatewayFocusedProps['Gateway.HtmlParse']`。

### 4.5 同时更新 http 的前端 schema（配合准备 1）

- `nodes/http.ts`：删除 `returnAsFile`、`autoUnpack` 两个 `booleanProp`，新增 `respondType` 的 `enumProp`（json/string/innerJson/file，默认 json）。
- `fixtures/nodeCallParams/http.json`：同步把 `autoUnpack`/`returnAsFile` 描述替换为 `respondType`。

---

## 5. 依赖新增

`locode-platform-core/pom.xml` 的 `<dependencies>` 中追加（建议用较新稳定版，优于 spider-flow 的老版本）：

```xml
<!-- HTML 解析：jsoup(CSS选择器) + xsoup(XPath) -->
<dependency>
    <groupId>org.jsoup</groupId>
    <artifactId>jsoup</artifactId>
    <version>1.17.2</version>   <!-- spider-flow 用 1.11.3；建议升级至 1.17.2 -->
</dependency>
<dependency>
    <groupId>us.codecraft</groupId>
    <artifactId>xsoup</artifactId>
    <version>0.3.2</version>    <!-- spider-flow 用 0.3.1 -->
</dependency>
```

> 版本可二选一：① 与 spider-flow 完全一致（1.11.3 / 0.3.1，零风险）；② 升级到 1.17.2 / 0.3.2（推荐，jsoup 老版有已知 CVE）。计划默认采用 ②，实施时若 xsoup 0.3.2 对 jsoup 高版有兼容问题再回退。

---

## 6. 文件改动清单

| # | 文件 | 类型 | 说明 |
|---|------|------|------|
| 1 | `locode-platform-core/pom.xml` | 改 | 新增 jsoup + xsoup 依赖 |
| 2 | `.../framework/common/HttpReceiveJSON.java` → `HttpRespondData.java` | 重命名+重构 | 新增 stringOf，保留所有公开方法 |
| 3 | `.../dde/engine/bizopt/data/HttpServiceOperation.java` | 改 | respondType 枚举 + 改用 HttpRespondData + 更新注释 |
| 4 | `.../dde/engine/impl/BizOptFlowImpl.java` | 改 | import 改名 + 第263行类名 |
| 5 | `.../dde/engine/bizopt/logic/HtmlParseOperation.java` | 新增 | htmlParse 组件 |
| 6 | `.../dde/engine/bizopt/logic/ALogicOperationRegister.java` | 改 | 注册 htmlParse |
| 7 | `contracts/gateway/nodes/html-parse.ts` | 新增 | 前端组件契约 |
| 8 | `contracts/gateway/fixtures/nodeCallParams/htmlParse.json` | 新增 | AI 参数说明 |
| 9 | `contracts/gateway/nodes/index.ts` | 改 | 4 处登记 htmlParse |
| 10 | `contracts/gateway/nodes/http.ts` | 改 | respondType 枚举替换 returnAsFile/autoUnpack |
| 11 | `contracts/gateway/fixtures/nodeCallParams/http.json` | 改 | 同步 respondType 描述 |

---

## 7. 实施步骤（建议顺序）

1. **依赖**：pom 加 jsoup + xsoup，`mvn compile` 验证可拉取。
2. **后端准备 2**：重命名/重构 `HttpRespondData`，保留旧方法签名。
3. **后端准备 1**：改造 `HttpServiceOperation`（respondType + HttpRespondData），更新 `BizOptFlowImpl` 引用。
4. **后端编译**：`cd locode-platform-core && mvn clean compile` 全绿。
5. **后端主体**：新增 `HtmlParseOperation` + 注册。
6. **前端 schema**：新增 html-parse.ts / htmlParse.json；改 http.ts / http.json；登记 index.ts。
7. **前端校验**：`pnpm lint` + contract 相关测试（`contracts/gateway/index.test.ts`）。
8. **联调验证**：见 §8。

---

## 8. 验证方案

- **后端单元**：为 `HtmlParseOperation` 写单测，用一个固定 HTML 片段 + CSS/XPath 规则，断言抽出的 List<Map> 字段值；覆盖 text/attr/html/outerHtml 四种取值、css/xpath 两种语法、有无 itemSelector 两种模式。
- **HttpRespondData 单测**：覆盖 stringOf / dataOfJson / valueOfJson 三种工厂的 getData() 行为。
- **端到端**：搭一个最小流程 `start → http(respondType=string) → htmlParse(fields) → update(入库)`，用本地/公开测试页验证抽取正确。
- **前端**：编辑器中 http 节点属性面板出现 respondType 下拉；新增 htmlParse 节点可拖入、属性面板渲染正确、fields 表格可增删行。

---

## 9. 风险与注意事项

1. **向后兼容**：旧的 http 节点 JSON 里可能仍带 `autoUnpack`/`returnAsFile`。`HttpServiceOperation` 改造时需做**双读取兼容**——优先读 `respondType`，若缺失则按旧两个字段推断 respondType（returnAsFile=true→file；autoUnpack=true→innerJson；否则→json）。**建议在计划确认后，这一兼容逻辑作为必选项实施。**
2. **respondType=string 时不解析 JSON**：现有 `dataOfJson` 会 `JSONOpt.parseJsonString`，string 路径必须用新的 `stringOf` 直接承载原文，避免 HTML 被 JSON 解析破坏。
3. **xpath 列表项选择**：xsoup 的 `evaluate(doc).getElements()` 对部分 XPath 表达式返回的是 TokenGroup，需确认能正确转为 Element 列表；若不稳，xpath 模式可先用 `Xsoup.select(doc, xpath).list()` 取字符串、再按需降级。实施时需验证。
4. **大 HTML 内存**：jsoup 全量解析，超大页面注意内存；本组件定位非海量爬取，暂不做流式。
5. **图标**：`html-parse.ts` 的 `icon` 需确认前端图标库是否有 `Code`/`FileSearch` 等可用图标。

---

## 10. 待确认问题（请确认后再执行）

1. **`respondType` 默认值**：计划默认 `json`（与现状 autoUnpack=false 一致），OK？
2. **旧 http 节点兼容**：是否按 §9.1 做 `respondType` 缺失时回退读取旧 `autoUnpack`/`returnAsFile` 的双兼容？（强烈建议是）
3. **nextPage 返回方式**：下一页 URL 存入约定 key `nodeId__nextPage`（供 cycle 判断翻页），还是改为不单独返回、由用户在 fields 里自配一条选择器来取？（前者更贴合"翻页爬取"场景）
4. **依赖版本**：jsoup 1.17.2 / xsoup 0.3.2（推荐）还是与 spider-flow 完全一致的 1.11.3 / 0.3.1？
5. **HtmlParseOperation 是否注入 FileManager**（htmlType=file 时读文件需要）：是 → 改为 `@Service` Spring bean 并 `@Autowired FileManager`（参照 HttpServiceOperation）；否 → 保持 `new` 注册但 file 模式不可用。计划默认**注入 FileManager、改为 `@Service`**。

---

## 附录：关键参考

- spider-flow 抽取工具：`org.spiderflow.core.utils.ExtractUtils`（CSS/XPath/JSONPath/正则）
- spider-flow 请求节点：`org.spiderflow.core.executor.shape.RequestExecutor`（retry/proxy/bloom）
- DDE 组件模板：`FilterDataOperation`（取参/返回/数据集写入范式）、`HttpServiceOperation`（FileManager 注入范式）
- 前端模板：`nodes/filter.ts`（objectListProp 字段表）、`props.ts`（enumProp/variableProp/fileProp）
