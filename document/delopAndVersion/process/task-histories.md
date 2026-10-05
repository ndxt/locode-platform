# 项目版本与发布

现在系统中一个项目相关的内容，包括以下部分：

1. 设计内容; 包括：页面、接口、流程、表结构 等等
2. 过程与文档； 计划文档、需求文档、本体文档、workspace文档 等等
3. 资源信息（数据）； 相关的数据与服务、数据字典、规则 与权限表达式 （这些都是租户全局的，是引用关系）
4. 配置信息； 业务模块、角色与权限
5. 运行相关的数据： 组织架构、用户信息、用户角色配置、工作流程实例数据、文件
6. 业务数据； 这个是存放在业务专有的数据库中的

其中纳入 git管理内容包括 1~4 中的所有内容（这一期暂时不管5和6的内容）。现在要做两类操作（部分代码已经实现，没有验证）：

一、 git版本管理操作 GitVersionController

1. 将数据库中1~4的内容 以文件的形式 保存到git上，目录结构类似于workspace中的结构，添加文件中没有的内容放在固定的目录中，比如：workspace文件本身，3 和 4 中的信息，workspace中没有的文件，需要设计（现在代码中已经有部分内容，需要分析偏差）
2. 从git的某个版本（时间的）恢复1~4中的信息。

二、应用版本标记与导出和导入工作 ApplicationVersionController

1. 版本的发布，这是会要求按照已发布的内容（表结构中是以元数据为准，页面、接口、流程 以发布状态的为准）导出到git中，并且打一个tag。并记录版本信息
2. 版本导出，根据选择的版本导入（针对上面的文件打一个zip包）
3. 版本导入， 这个是最麻烦的，因为一个导出的版本可能在多个项目中导入，所以需要处理主键替换的问题，这个系统已经有对应的算法，但是这个算法可能在效率和准确性上面都有问题

## git 配置信息

git服务url ：

http://gitlab.centit.com/gitlab/ctm/projects/testlocorepo 

git@gitlab.centit.com:ctm/projects/testlocorepo.git

Project Access Tokens ：

FGa7ceQPF_rxooonekWy

## 项目配置中添加 git 相关的配置

locode-platform-core\src\main\java\net\locode\platform\application\po\ApplicationInfo.java
类中的 gitConfig 属性

## 版本与发布 

IDE左侧的 导航栏 在 Issues 任务跟踪 下方 项目组员 上方 添加各一个 版本与发布（git）
检索前端页面中是否有对应的页面（以前实现过），我们重新设计，这些页面本身可以清理，但是我们可以借鉴他们的样式，如果没有就不用管。
版本与发布的前端界面设计风格和样式要和其他模块保存一致。

分析 后端接口 
locode-platform-core\src\main\java\net\locode\platform\application\controller\GitVersionController.java
locode-platform-core\src\main\java\net\locode\platform\application\controller\ApplicationVersionController.java
这些接口 现在前端应该也没有使用的地方，可以重新设计。 

## 现在的任务是

根据文档前面提到的 两类操作 设计一个详细的方案，并对比现有代码制定一个 详细的实施计划。
将方案保存到 document\delopAndVersion\Description目录中， 计划保存到 document\delopAndVersion\process 目录中 
等方案得到确认后我们分步实施，因为codex会话时间长效率会降低，所以实施计划中要分步分会话实施不同的部分。


## 测试用例准备

测试项目 用 http://localhost:5173/?id=TestDB  可以用ShenBi Agent 根据下面的需求 生成一组测试模块，也可以用你（Codex + MCP） 或者你自己认为的方便的方式创建 一个只有请假审批功能的OA系统。 有三个页面：请假类别、申请请假、审批请假 和对应的接口 和 一个只有一步的审批流程。

----

继续 D:\projects\centit\locode-platform 的“项目版本与发布”实施，恢复暂停的研发。

先读取根 AGENTS.md、document/delopAndVersion/process/next-session-prompt.md、session-handoff-20261002.md 和 project-version-and-release-progress.md；修改前端前读取 locode-www/AGENTS.md。按完整交接接续，不重新审计或设计。

暂停检查点 08e030bf7 已推送。保留未提交/未跟踪文件，两份 task-histories.md 均保持原样并排除提交。继续提交推送相关代码与文档。

从 T01 申请表接续；类别表已发布，禁止重建或重放发布。真实 OA 工件提交前，先修正交接中记录的私有 stage 入口地址并核齐冻结绑定。随后完成 OA 基线、恢复、B/C 追加及远端验收。

保持原生 JSON、统一 PrettyFormat、Git 全量、交换部分追加和 B/C 独立键；不以新 generation 重标旧任务。持续执行，只在必须由我决策时提问，区分实现、测试、部署与验收。

另外，现在测试环境有两套

一套是 用 locode-background-apis\src\main\resources\application-local-h2.yaml 中的全部H2 数据库
用这套环境 就用 http://localhost:5173/?id=TestDB 项目, 前面 说的  测试用例准备 就是针对这个测试环境的

另一套是 locode-background-apis\src\main\resources\application.yaml 中 公司环境，
用这个环境 就用 document\model-design\process\test-ontplogy-case.md 的 TestOnt01 项目 http://localhost:5173/?id=TestOnt01 ，如果用这个库就不需要再新建接口、页面、流程等对象了，这个库中都是现存的

但是这个环境不够问题，需要Centi VPN 连接。

另外，我在本机上新建了两个空数据库 
| 数据库        | 字符集     | 排序规则               | 授权用户           |
| ---------- | ------- | ------------------ | -------------- |
| `locotest` | utf8mb4 | utf8mb4_0900_ai_ci | `locode`（全部权限） |
| `testapp`  | utf8mb4 | utf8mb4_0900_ai_ci | `locode`（全部权限） |

locotest 这个可以作为 开发库（现在是空的） testapp 可以作为业务库 
本机 端口 3306  用户  `locode` 密码 `abc@LOCO1` 
用这个环境，需要从头构建 数据中的数据

# 交代一个前面关于导入对象ID替换的设计逻辑

页面、接口、工作流 等 对象中都有

```java
   @Column(name = "SOURCE_ID")
    @Schema(title = "源追溯ID")
    private String sourceId;
```
这个 SOURCE_ID 字段，使用的逻辑是这样的
导出时 如果SOURCE_ID为空（null）时用 对象的ID 填充这个 SOURCE_ID， 流程用FLOW_CODE  表示这个对象的源头

导入时 和本地的对象对比，如果本地对象 有 SOURCE_ID 和待导入对象的source_id 一致的 直接使用 本地这个对象ID 替换，跟新时直接覆盖，这个可以解决多次导入相同应用中对象的问题，起到可以升级的作用。

如果 找不到，还分两种情况，如果 待导入的ID 和本地库中的 对象不冲突，直接使用这个ID 不替换，这个可以用于 开发环境到生产环境发布
如果有冲突就需要新生成ID 然后替换，

不管哪种情况 导入后 对应的对象的SOURCE_ID都设置为被导入对象的SOURCE_ID

这个在原来的代码中有实现，忘了交代了，如果觉得这个方案不错，可以继续沿用。

——————————
现在又频繁压缩上下文了，请在合适的检查点暂停研发工作 ，提交并推送修改文档和代码，用表格的方式汇报一下S0~S15的工作完成情况。分析一下剩余的工作 必要性进行分析，对与一些不常用不重要的特性可以安排到第二期中实现。 做好这个分析后另外编写一个在新的会话中继续后续工作的第一个提示词。

# 最后一个增强

页面导出json放到git中下面三个属性会变为 特别长的 字符串，不好按行比较， 

```java
    @Column(name = "APP_PAGE_DEFINITION")
    @Schema(title = "移动页面json", description = "移动页面json")
    @Basic(fetch = FetchType.LAZY)
    private String appPageDefinition;

    @Column(name = "PAGE_DEFINITION")
    @Schema(title = "页面定义json", description = "页面定义json")
    @Basic(fetch = FetchType.LAZY)
    private String pageDefinition;

    @Column(name = "DATA_STRUCTURE")
    @Schema(title = "数据结构和通用的函数", description = "数据结构和通用的函数")
    @Basic(fetch = FetchType.LAZY)
    private String dataStructure;
```

现在将这三个字段更改为

```java
    @Column(name = "APP_PAGE_DEFINITION")
    @Schema(title = "移动页面json", description = "移动页面json")
    @Basic(fetch = FetchType.LAZY)
    private JSONObject appPageDefinition;

    @Column(name = "PAGE_DEFINITION")
    @Schema(title = "页面定义json", description = "页面定义json")
    @Basic(fetch = FetchType.LAZY)
    private JSONObject pageDefinition;

    @Column(name = "DATA_STRUCTURE")
    @Schema(title = "数据结构和通用的函数", description = "数据结构和通用的函数")
    @Basic(fetch = FetchType.LAZY)
    private JSONObject dataStructure;
```

这个应该不影响后台，也应该不影响数据库中存放的内容，但是 可能会影响前端 提交 页面新建和变更，
也可能涉及 ShenBi Agent 中的页面生成 

请仔细分析 相关的改动 可能涉及的内容，并做一个相关的测试