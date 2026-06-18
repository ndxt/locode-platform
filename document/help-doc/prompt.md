# 研发指南编写
这个项目是一个低代码研发平台，现在我们需要根据项目中的代码和文档，编写一个研发指南（注意不是操作手册），
内容包括 ：

1. 数据资源配置 数据库与服务、数据字典、校验规则、权限表达式

校验规则中的校验表达式语法为一个四则运算表达式，说明参见 `document/help-doc/chapter1-resource/1.3-check-rule.md`
权限表达式的语法参见 `document/help-doc/chapter1-resource/1.4-role-formula.md`
相关的java代码在 locode-platform-core/src/main/java/net/locode/platform/resource
2. 数据库设计，表结构设计（字段类型）、元数据维护、表结构的发布
表结构设计的格式以 `locode-platform-core/src/main/java/net/locode/platform/resource/po/TableStruct.java` 和 `MetaTable.java` 为准
相关的java代码在 locode-platform-core/src/main/java/net/locode/platform/resource 中的 
po/TableStruct.java 和 po/MetaTable.java 相关的维护代码
3. 页面配置（这部分内容暂缓）
4. API接口逻辑编排（optFlow）
optFlow 的格式和节点说明以 `document/help-doc/chapter4-optflow/`、`locode-platform-core/src/main/java/net/locode/platform/dde` 和前端 Gateway 合同为准
optFlow 的节点参数参见 `locode-www/packages/schema/contracts/gateway/fixtures/nodeCallParams` 中对应的文件，一个节点一个文件
optNode 的参数提供方式参见 `document/help-doc/chapter4-optflow/`
————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————
API接口逻辑编排是文档的一个重点，其中有一些细节非常关键：
a）json 数据格式转换规范参见 `document/help-doc/chapter4-optflow/`
b) 动态 sql 语句规范参见 `locode-platform-core/src/main/java/net/locode/platform/dde`
c）上面提到的optNode的参数提供方式
相关的java代码在 locode-platform-core/src/main/java/net/locode/platform/dde

5. 工作流引擎配置
工作流引擎的文件结构和示例以 `document/help-doc/chapter5-workflow/` 及 `locode-platform-core/src/main/java/net/locode/platform/workflow` 为准
相关的java代码在 locode-platform-core/src/main/java/net/locode/platform/workflow

——————

# 操作步骤
请先给出给出一个操作手册的文件结构并记录在 index.md
然后根据目录逐个文件编写操作手册
所有文档编写在 document/help-doc 目录下
上面提到的规范文件都是给ai用来生成代码的提示文件，不能直接作为给研发人员阅读的研发指南，需要根据这些文档和代码结合编写详细的文档

请先根据需求编写一个研发指南的文件结构，执行一个详细的编写计划，在按照计划逐步编写文档，编写时请仔细阅读java源代码，希望研发指南中将代码中的一个关键细节描述清楚


# 关于工作流引擎在API接口逻辑编排（OptFlow）中的组件
检查一下 “第四章 API接口逻辑编排（OptFlow）” 是不是没有和工作流相关的组件说明？
如果没有请在 “第五章 工作流引擎” 添加 流程相关API组件 章节
相关的java代码在 locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/workflow
同时更新相关的目录


# 元数据查询
help-doc/chapter4-optflow/4.5-data-nodes.md文件中 元数据查询 中国 queryParams 描述有误
参数名个格式为 字段名_语义后缀，如：userName_lk 就是用户名模糊匹配
值 value 和 template 理论上只有一个，template 优先级更高，参见 `document/help-doc/chapter4-optflow/`

查询参数名的 语义后缀 参见下面代码
/Users/codefan/projects/centit/centit-persistence/centit-database/src/main/java/com/centit/support/database/jsonmaptable/GeneralJsonObjectDao.java
中的 590行开始的 dealSuffixSql 方法 可以将这个 查询参数语义后缀 单独形成一个文档；es 查询的也有和这个一致的查询参数语义后缀（虽然实现方式不一样，但是语义是一致的）
es查询参数语义后缀 参见下面代码
centit-es-client/src/main/java/com/centit/search/service/Impl/ESSearcher.java 中276行开始的 makeFilterCondition 方法

# 重构 document/help-doc/chapter4-optflow 中的组件分类

chapter4-optflow 中的组件分类 没有和 locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt 中的代码分类一致
esQuery 组件的参数描述完全错误，需要参见
locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/data/EsQueryOperation.java
————
请根据代码和 `locode-www/packages/schema/contracts/gateway/fixtures/nodeCallParams` 的描述文件，仔细核对所有的组件参数。

# 执行顺序
请根据上面的问题，指定一个整改计划，然后按计划执行


# 引入html解析组件计划 htmlParse 组件研发计划

## 准备工作  改进 HttpServiceOperation 类

将 HttpServiceOperation 的参数 autoUnpack true/false 和 returnAsFile true/false 更改为枚举类型 respondType 枚举类型如下：
json 返回json格式 对应 returnAsFile =false autoUnpack = false
string 返回字符串 对应 returnAsFile =false autoUnpack = false 新增的 string 可以作为 html 来解析
innerJson Locode平台json数组 对应 returnAsFile =false autoUnpack = true
file 返回文件 对应 returnAsFile =true

对应的 将 locode-platform-core/src/main/java/net/locode/platform/framework/common/HttpReceiveJSON.java 类 更改为 HttpRespondData 类
respondType =  json ｜ string ｜ innerJson 返回的结构都保存在 HttpRespondData 类中 ， 其实就是新增 string 这一种情况
respondType = file 保持现在的逻辑 

这个参数修改，需要同步更新 runOpt 方法的注释， locode-www/packages/schema/contracts/gateway/fixtures/nodeCallParams/http.json 中的参数描述规范（这个参数说明是供AI使用的）
和 locode-www/packages/schema/contracts/gateway/nodes/http.ts 前端组件参数描述文件（这个描述文件是前端组件的属性配置文件）

## 准备工作 重构 HttpReceiveJSON 类
重构这个类首先需要满足上面的要求，其次要分析HttpReceiveJSON类现有的实现是否合理，可以做优化和重新设计。

## 引入 htmlParse 组件
这个组件位置放到 locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/logic 类别中，中文名为 html文件解析
-- 下面是引用前面分析生成的内容，稍有改动；主要是更改了html数据来源方式
同时需要 在 locode-www/packages/schema/contracts/gateway/fixtures/nodeCallParams/ 和 locode-www/packages/schema/contracts/gateway/nodes/ 目录中添加对应的参数说明 和 前端组件属性培智页面
`HtmlParseOperation`（type: `htmlParse`） —— 最关键

**定位**：引入 jsoup + xsoup，按一组「字段 → 选择器(XPath/CSS)」规则，从 HTML 文本抽出结构化数据集。直接复刻 spider-flow `ExtractUtils` 的能力。**这是让 DDE 真正具备"解析网页抽字段"能力的核心组件，建议优先实现。**

**callParams 结构**：

```json
{
  "type": "htmlParse",
  "callParams": {
    "htmlType" : "string | file",
    "htmlString": { "__type__": "variable", "value": "crawlerNode.html" },
    "htmlFile": { "__type__": "variable", "value": "crawlerNode.html" },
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
- `htmlType`：枚举型 string | file，表示来源是字符串还是 文件 ；
- `htmlString`：HTML 字符串；
- `htmlFile`：HTML 文件；
- `itemSelector`：列表项选择器，匹配出 N 个 item，每个 item 抽一条记录；
- `extractType`：`css` 或 `xpath`，决定 `selector` 用哪种语法；
- `fields`：字段抽取规则表，`type` 支持 `text`/`html`/`outerHtml`/`attr`（对应 `ExtractUtils` 的 `getTextBySelector`/`getHTMLBySelector`/`getOuterHTMLBySelector`/`getAttrBySelector`）；
- `nextPageSelector` + `nextPageAttr`：可选，抽出"下一页"URL，配合 `cycle` 实现翻页。

**返回**：`List<Map>` 结构化数据集存入 `bizModel`（节点 id），`ResponseData` success count = 记录数。

**依赖**：`org.jsoup:jsoup`、`us.codecraft:xsoup`（与 spider-flow 一致）。

## 约束与规范
根据上面的提示词，仔细分析并指定研发计划，将计划保存在 /Users/codefan/projects/centit/locode/document/dde/improve/htmlParse-plan.md 文件中
在我确认后执行
