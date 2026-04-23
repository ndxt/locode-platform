# 附录B：OptFlow 节点类型速查表

本附录列出 Locode 平台 OptFlow 引擎支持的所有节点类型，按分类汇总。每个节点标注类型键（type）、中文名称、所属分类、是否返回数据以及简要描述。详细配置和用法请参阅对应的章节。

---

## B.1 控制节点

控制节点管理流程的执行逻辑，包括流程入口、分支、循环和模块调用。

| 类型键（type） | 中文名称 | 是否返回数据 | 简要描述 | 详细文档 |
|----------------|----------|:------------:|----------|----------|
| `start` | 开始节点 | false | 流程入口，不执行具体业务操作，仅标识起始位置。每个流程有且仅有一个。 | [4.4.1](../chapter4-optflow/4.4-control-nodes.md) |
| `results` | 返回结果节点 | false | 根据返回类型（resultType）返回数据集、状态、文件、错误或内部调试信息。 | [4.4.2](../chapter4-optflow/4.4-control-nodes.md) |
| `branch` | 分支控制节点 | false | 依据连线上的表达式（expression）选择后续执行路径，实现条件分支。 | [4.4.3](../chapter4-optflow/4.4-control-nodes.md) |
| `cycle` | 循环控制节点 | false | 支持 forEach、range、traverseTree 三种遍历模式，驱动循环体执行。 | [4.4.4](../chapter4-optflow/4.4-control-nodes.md) |
| `jumpCycle` | 循环跳出节点 | false | 控制循环流转，endType 支持 break（跳出循环）和 continue（跳过本次）。 | [4.4.5](../chapter4-optflow/4.4-control-nodes.md) |
| `finishCycle` | 结束循环节点 | false | 标识循环体的结束边界，循环体执行完毕后进入下一轮或下一节点。 | [4.4.6](../chapter4-optflow/4.4-control-nodes.md) |
| `callModule` | 模块调用节点 | true | 调用指定的子 API（子流程），并将返回的结果数据集合并到当前流程上下文。 | [4.4.7](../chapter4-optflow/4.4-control-nodes.md) |

---

## B.2 数据节点

数据节点负责与关系型数据库交互，包括查询、更新、SQL 执行和事务管理。

| 类型键（type） | 中文名称 | 是否返回数据 | 简要描述 | 详细文档 |
|----------------|----------|:------------:|----------|----------|
| `query` | 元数据查询节点 | true | 基于元数据的对象查询，支持单对象查询（含级联）和列表查询。类似 Hibernate 的对象查询。 | [4.5.1](../chapter4-optflow/4.5-data-nodes.md) |
| `update` | 元数据更新节点 | false | 根据元数据中的表结构自动更新数据库，支持关联关系数据的级联更新。 | [4.5.2](../chapter4-optflow/4.5-data-nodes.md) |
| `sqlQuery` | SQL 查询节点 | true | 在指定数据库中执行 SQL 查询语句，将查询结果作为数据集返回。 | [4.5.3](../chapter4-optflow/4.5-data-nodes.md) |
| `sqlRun` | SQL 执行节点 | false | 执行单条参数驱动的 SQL 语句，支持 update、insert、delete 及存储过程调用。 | [4.5.4](../chapter4-optflow/4.5-data-nodes.md) |
| `sqlWrite` | SQL 写入节点 | true | 将指定数据写入关系型数据库的特定表中，并将写入结果追加到数据集。 | [4.5.5](../chapter4-optflow/4.5-data-nodes.md) |
| `commit` | 事务提交节点 | false | 手动事务操作，支持按数据库提交/回滚或自动提交/回滚所有已操作的数据库。用于与第三方服务共享数据场景。 | [4.5.6](../chapter4-optflow/4.5-data-nodes.md) |

---

## B.3 转换节点

转换节点对数据集进行加工、变换和重组。

| 类型键（type） | 中文名称 | 是否返回数据 | 简要描述 | 详细文档 |
|----------------|----------|:------------:|----------|----------|
| `map` | 字段映射节点 | true | 将数据集中的内容通过表达式方式映射生成新的数据集。 | [4.6.1](../chapter4-optflow/4.6-transform-nodes.md) |
| `filter` | 数据筛选节点 | true | 通过条件表达式对数据集进行筛选，生成原数据集的子集。 | [4.6.2](../chapter4-optflow/4.6-transform-nodes.md) |
| `append` | 添加派生字段节点 | true | 在指定数据集中添加新的属性，或修改已有属性（属性名相同时覆盖原值）。 | [4.6.3](../chapter4-optflow/4.6-transform-nodes.md) |
| `desensitize` | 数据脱敏节点 | true | 对敏感数据进行脱敏操作。支持中文姓名、身份证号、手机号、地址、邮箱、银行卡号、账号密码等类型。 | [4.6.4](../chapter4-optflow/4.6-transform-nodes.md) |
| `assignment` | 数据赋值节点 | false | 给已存在的数据集进行赋值操作。 | [4.6.5](../chapter4-optflow/4.6-transform-nodes.md) |
| `check` | 数据校验节点 | true | 按照规则对数据集中的数据进行校验，生成校验结果字段，返回校验不通过的数据和错误信息。 | [4.6.6](../chapter4-optflow/4.6-transform-nodes.md) |
| `stat` | 分组统计节点 | true | 对类别列表数据集进行分组统计（分组非必须），功能类似 SQL 的分组统计查询。 | [4.6.7](../chapter4-optflow/4.6-transform-nodes.md) |
| `interLine` | 跨行计算节点 | true | 类似 Oracle 的 lag/lead 函数，需分组和排序，对同一分组中按指定字段排序的行之间进行计算。 | [4.6.8](../chapter4-optflow/4.6-transform-nodes.md) |
| `crossTable` | 交叉制表节点 | true | 行转列操作，将行数据转为列展示。 | [4.6.9](../chapter4-optflow/4.6-transform-nodes.md) |
| `sort` | 排序节点 | true | 将指定数据根据排序字段进行排序。 | [4.6.10](../chapter4-optflow/4.6-transform-nodes.md) |
| `sortAsTree` | 树形排序节点 | true | 按照父子关系进行树形排序，结果为按深度优先遍历树的列表。 | [4.6.11](../chapter4-optflow/4.6-transform-nodes.md) |
| `toTree` | 生成树节点 | true | 类似 sortAsTree，但生成树形结构的数据集（而非扁平列表）。 | [4.6.12](../chapter4-optflow/4.6-transform-nodes.md) |
| `join` | 数据连接节点 | true | 类似 SQL 的 JOIN 操作，将左右两个数据集按条件合并。同库数据建议直接使用 SQL JOIN。 | [4.6.13](../chapter4-optflow/4.6-transform-nodes.md) |
| `union` | 数据合并节点 | true | 将两个数据集合并为一个新的数据集。 | [4.6.14](../chapter4-optflow/4.6-transform-nodes.md) |
| `intersect` | 交集节点 | true | 求两个数据集的交集，按主键比对。 | [4.6.15](../chapter4-optflow/4.6-transform-nodes.md) |
| `minus` | 差集节点 | true | 求两个数据集的差集，筛选主数据中主键不包含在从数据集中的记录。 | [4.6.16](../chapter4-optflow/4.6-transform-nodes.md) |
| `compare` | 数据比较节点 | true | 比较两个数据集之间的数据变化。 | [4.6.17](../chapter4-optflow/4.6-transform-nodes.md) |
| `defineData` | 定义数据节点 | true | 根据描述语言生成一个新的数据集，供其他节点使用。 | [4.6.18](../chapter4-optflow/4.6-transform-nodes.md) |
| `script` | 脚本执行节点 | true | 利用 Nashorn（Java 嵌入式 JavaScript 引擎）通过 JS 脚本对数据进行处理。 | [4.6.19](../chapter4-optflow/4.6-transform-nodes.md) |
| `encrypt` | 数据加密节点 | true | 对数据进行对称加密，加密时需记住密码，解密时需使用相同密码。 | [4.6.20](../chapter4-optflow/4.6-transform-nodes.md) |
| `decipher` | 数据解密节点 | true | 对数据进行对称解密，与 encrypt 节点配对使用。 | [4.6.21](../chapter4-optflow/4.6-transform-nodes.md) |
| `signature` | 数字签名节点 | true | 对文件或数据进行数字签名与验签，支持 SM2_WITH_SM3 算法。签名值可按 raw、base64 或 hex 编码。 | [4.6.22](../chapter4-optflow/4.6-transform-nodes.md) |

---

## B.4 数据服务节点（外部数据源）

外部数据源节点用于与第三方服务、ElasticSearch、Redis 等交互。代码位于 `bizopt/data/`，与数据库操作节点同属数据服务大类。

| 类型键（type） | 中文名称 | 是否返回数据 | 简要描述 | 详细文档 |
|----------------|----------|:------------:|----------|----------|
| `http` | HTTP 调用节点 | true | 调用第三方服务，目前支持 HTTP(S) 协议的 REST 服务。 | [4.5](../chapter4-optflow/4.5-data-nodes.md) |
| `esQuery` | ES 查询节点 | true | 查询 ElasticSearch 数据库，支持全文检索、过滤条件、高亮、排序和分页。 | [4.5](../chapter4-optflow/4.5-data-nodes.md) |
| `esWrite` | ES 写入节点 | false | 将数据写入 ElasticSearch，支持 insert/update/delete/merge 操作。 | [4.5](../chapter4-optflow/4.5-data-nodes.md) |
| `redisRead` | Redis 读取节点 | true | 从 Redis 数据库中读取数据。 | [4.5](../chapter4-optflow/4.5-data-nodes.md) |
| `redisWrite` | Redis 写入节点 | false | 将数据写入 Redis 服务器中，可设置过期时间。 | [4.5](../chapter4-optflow/4.5-data-nodes.md) |

---

## B.5 文件操作节点

文件操作节点处理文件的上传、下载、转换、压缩等操作。

| 类型键（type） | 中文名称 | 是否返回数据 | 简要描述 | 详细文档 |
|----------------|----------|:------------:|----------|----------|
| `excelIn` | Excel 导入节点 | true | 从 Excel 格式文件中读取数据。 | [4.8.1](../chapter4-optflow/4.8-file-nodes.md) |
| `excelOut` | Excel 导出节点 | true | 根据数据生成 Excel 文件。支持纯数据导出和模板导出。 | [4.8.2](../chapter4-optflow/4.8-file-nodes.md) |
| `zip` | 压缩解压节点 | true | 文件压缩与解压操作。压缩时可选择多个文件并指定输出文件名；解压时对单个压缩包进行处理。 | [4.8.3](../chapter4-optflow/4.8-file-nodes.md) |
| `report` | 报告生成节点 | true | 根据带有 FreeMarker 标识的 Word 文档生成指定格式的文书报告。 | [4.8.4](../chapter4-optflow/4.8-file-nodes.md) |
| `markShade` | 水印节点 | true | 为图片和 PDF 添加文字或图片水印。 | [4.8.5](../chapter4-optflow/4.8-file-nodes.md) |
| `qrCode` | 二维码节点 | true | 生成二维码图片，可将多个二维码拼接成 PDF 文件。 | [4.8.6](../chapter4-optflow/4.8-file-nodes.md) |
| `fileLoad` | 文件下载节点 | true | 根据文件 ID 从文件服务器上下载文件。 | [4.8.7](../chapter4-optflow/4.8-file-nodes.md) |
| `fileSave` | 文件上传节点 | true | 将指定文件上传到内置文件服务器上。 | [4.8.8](../chapter4-optflow/4.8-file-nodes.md) |
| `fileDelete` | 文件删除节点 | false | 按文件 ID 删除文件，支持单个或多个。物理删除且不可恢复。 | [4.8.9](../chapter4-optflow/4.8-file-nodes.md) |
| `fileAuth` | 文件授权节点 | false | 为用户授予文件访问权限，支持一次授权多个用户或多个文件。 | [4.8.10](../chapter4-optflow/4.8-file-nodes.md) |
| `chartImage` | 统计图节点 | true | 根据数据集生成统计图图片，支持柱状图、饼状图、折线图，可设置标题、宽高及样式。 | [4.8.11](../chapter4-optflow/4.8-file-nodes.md) |
| `toPdf` | 文档转 PDF 节点 | true | 将 Word、Excel 文档转换为 PDF 文件。 | [4.8.12](../chapter4-optflow/4.8-file-nodes.md) |
| `ftpUpload` | FTP 上传节点 | true | 将指定文件上传到 FTP 服务器。 | [4.8.13](../chapter4-optflow/4.8-file-nodes.md) |
| `ftpDownload` | FTP 下载节点 | true | 从 FTP 服务器下载文件。 | [4.8.14](../chapter4-optflow/4.8-file-nodes.md) |
| `fileCheck` | 文件检查节点 | true | 文件合法性检查，支持文件大小、XML Schema 和图片尺寸校验。 | [4.8.15](../chapter4-optflow/4.8-file-nodes.md) |
| `fileMerge` | 文件合并节点 | true | 合并多个文件为一个文件，目前支持 PDF 格式。 | [4.8.16](../chapter4-optflow/4.8-file-nodes.md) |
| `csvRead` | CSV 读取节点 | true | 读取 CSV 文件并解析为数据集，支持编码设置、首行标题和自定义列名。 | [4.8.17](../chapter4-optflow/4.8-file-nodes.md) |
| `csvWrite` | CSV 写入节点 | true | 将数据集写为 CSV 文件，支持文件名模板、编码和首行标题设置。 | [4.8.18](../chapter4-optflow/4.8-file-nodes.md) |
| `objRead` | 对象文件读取节点 | true | 读取 JSON 或 XML 对象文件并解析为数据，支持指定文件类型。 | [4.8.19](../chapter4-optflow/4.8-file-nodes.md) |
| `objWrite` | 对象文件写入节点 | true | 将对象数据写为 JSON 或 XML 文件，可设置文件名模板和 XML 根节点名。 | [4.8.20](../chapter4-optflow/4.8-file-nodes.md) |
| `sqliteOut` | SQLite 导出节点 | true | 将数据集导出为 SQLite 数据库文件，支持单表、多表模式及复合主键配置。 | [4.8.21](../chapter4-optflow/4.8-file-nodes.md) |
| `sqliteIn` | SQLite 导入节点 | true | 从 SQLite 文件读取数据，支持单表、SQL 查询、多表和全部表模式。 | [4.8.22](../chapter4-optflow/4.8-file-nodes.md) |

---

## B.6 系统功能节点

系统功能节点提供平台内置的业务能力，包括组织架构、消息通知、日志、序列号、会话和工作日历。

| 类型键（type） | 中文名称 | 是否返回数据 | 简要描述 | 详细文档 |
|----------------|----------|:------------:|----------|----------|
| `unitFilter` | 机构过滤节点 | true | 按表达式、属性或角色公式过滤机构，可选包含子机构、包含用户列表或返回树形结构。 | [4.9.1](../chapter4-optflow/4.9-system-nodes.md) |
| `userFilter` | 用户过滤节点 | true | 按属性、表达式或角色公式过滤用户，可携带参数。 | [4.9.2](../chapter4-optflow/4.9-system-nodes.md) |
| `userManager` | 用户维护节点 | false | 用户创建、更新和删除。删除可选物理删除或逻辑删除。 | [4.9.3](../chapter4-optflow/4.9-system-nodes.md) |
| `unitManager` | 机构维护节点 | false | 机构创建、更新和删除。 | [4.9.4](../chapter4-optflow/4.9-system-nodes.md) |
| `userRoleM` | 用户角色维护节点 | false | 用户与角色关系的创建和删除，需提供用户代码与角色代码。 | [4.9.5](../chapter4-optflow/4.9-system-nodes.md) |
| `userUnitM` | 用户机构关系维护节点 | false | 用户与机构关系的创建、更新和删除。 | [4.9.6](../chapter4-optflow/4.9-system-nodes.md) |
| `userRoleQ` | 用户角色查询节点 | true | 查询单个用户的角色，可按租户或应用范围查询。 | [4.9.7](../chapter4-optflow/4.9-system-nodes.md) |
| `userUnitQ` | 用户机构查询节点 | true | 用户机构查询或机构用户查询，仅支持单个用户或单个机构。 | [4.9.8](../chapter4-optflow/4.9-system-nodes.md) |
| `dictionary` | 数据字典节点 | true | 数据字典操作，支持返回树形结构，可指定起始节点和层级深度。 | [4.9.9](../chapter4-optflow/4.9-system-nodes.md) |
| `notice` | 消息发送节点 | false | 发送消息，支持邮件和内部消息，可指定接收用户、主题、内容和消息类别。 | [4.9.10](../chapter4-optflow/4.9-system-nodes.md) |
| `logWrite` | 日志写入节点 | false | 写入操作日志，支持差异比较日志和普通日志，可设置日志级别和业务标签。 | [4.9.11](../chapter4-optflow/4.9-system-nodes.md) |
| `logQuery` | 日志查询节点 | true | 查询日志，支持按属性条件过滤（包含、列表匹配等）。 | [4.9.12](../chapter4-optflow/4.9-system-nodes.md) |
| `serialNumber` | 序列号节点 | true | 生成或预览序列号，支持多种基准日期类型和模板变量替换。 | [4.9.13](../chapter4-optflow/4.9-system-nodes.md) |
| `sessionData` | 会话数据节点 | false | 会话管理操作，支持登录、登出、踢掉其他会话和修改会话数据。 | [4.9.14](../chapter4-optflow/4.9-system-nodes.md) |
| `workCalendar` | 工作日历节点 | true | 工作日计算，支持判断工作日、计算工作日/假期天数和工作截止日期。 | [4.9.15](../chapter4-optflow/4.9-system-nodes.md) |

---

## B.7 工作流节点

工作流节点用于与 Locode 内置的流程引擎集成，包括流程创建、提交、待办管理和流程管理。

| 类型键（type） | 中文名称 | 是否返回数据 | 简要描述 | 详细文档 |
|----------------|----------|:------------:|----------|----------|
| `createFlow` | 创建流程节点 | true | 创建业务流程实例，需提供流程代码、业务主键和创建人，可设置流程变量、全局变量和办理人员。 | [5.5.1](../chapter5-workflow/5.5-optflow-workflow-nodes.md) |
| `submitFlow` | 提交流程节点 | true | 提交流程节点，需提供节点实例与创建人，可选授权用户、流程变量、全局变量和办理人员。 | [5.5.2](../chapter5-workflow/5.5-optflow-workflow-nodes.md) |
| `taskList` | 待办查询节点 | true | 流程待办查询，支持静态待办、委托待办、岗位待办、全部待办、节点任务和机构待办。 | [5.5.3](../chapter5-workflow/5.5-optflow-workflow-nodes.md) |
| `taskManager` | 待办管理节点 | false | 流程待办管理，支持任务转移和任务委托关系的维护。 | [5.5.4](../chapter5-workflow/5.5-optflow-workflow-nodes.md) |
| `flowRuntime` | 流程运行时管理节点 | false | 流程运行时管理，支持流程变量、流程角色和流程机构的维护与管理。 | [5.5.5](../chapter5-workflow/5.5-optflow-workflow-nodes.md) |
| `flowStatus` | 流程状态管理节点 | false | 流程状态管理，支持流程暂停/激活/终止、节点挂起/激活/状态更新和流程删除。 | [5.5.6](../chapter5-workflow/5.5-optflow-workflow-nodes.md) |
| `flowDispatch` | 流程调度管理节点 | true(addPreNode) | 流程调度管理，支持节点回退、回收、重置和添加前置节点操作。 | [5.5.7](../chapter5-workflow/5.5-optflow-workflow-nodes.md) |
| `flowScript` | 流程脚本节点 | true | 在流程上下文中执行脚本，支持变量操作、角色分配、条件执行等指令。 | [5.5.8](../chapter5-workflow/5.5-optflow-workflow-nodes.md) |
| `viewFlow` | 流程预览节点 | true | 查看流程运行状态，支持节点列表（时序图）和流程状态图两种视图。 | [5.5.9](../chapter5-workflow/5.5-optflow-workflow-nodes.md) |

---

## B.8 节点分类统计

| 分类 | 节点数量 | 类型键列表 |
|------|:--------:|-----------|
| 控制节点 | 7 | `start`, `results`, `branch`, `cycle`, `jumpCycle`, `finishCycle`, `callModule` |
| 数据服务节点（数据库） | 6 | `query`, `update`, `sqlQuery`, `sqlRun`, `sqlWrite`, `commit` |
| 数据服务节点（外部数据源） | 5 | `http`, `esQuery`, `esWrite`, `redisRead`, `redisWrite` |
| 数据处理节点 | 22 | `map`, `filter`, `append`, `desensitize`, `assignment`, `check`, `stat`, `interLine`, `crossTable`, `sort`, `sortAsTree`, `toTree`, `join`, `union`, `intersect`, `minus`, `compare`, `defineData`, `script`, `encrypt`, `decipher`, `signature` |
| 文件操作节点 | 22 | `excelIn`, `excelOut`, `zip`, `report`, `markShade`, `qrCode`, `fileLoad`, `fileSave`, `fileDelete`, `fileAuth`, `chartImage`, `toPdf`, `ftpUpload`, `ftpDownload`, `fileCheck`, `fileMerge`, `csvRead`, `csvWrite`, `objRead`, `objWrite`, `sqliteOut`, `sqliteIn` |
| 系统功能节点 | 15 | `unitFilter`, `userFilter`, `userManager`, `unitManager`, `userRoleM`, `userUnitM`, `userRoleQ`, `userUnitQ`, `dictionary`, `notice`, `logWrite`, `logQuery`, `serialNumber`, `sessionData`, `workCalendar` |
| 工作流节点 | 9 | `createFlow`, `submitFlow`, `taskList`, `taskManager`, `flowRuntime`, `flowStatus`, `flowDispatch`, `flowScript`, `viewFlow` |
| **合计** | **86** | |
