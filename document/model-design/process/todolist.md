# 整理平台的架构，并形成文档

本项目是一个以AI（agent）为核心的低代码研发平台。平台包括以下内容：

1. 多租户隔离（用户隔离、资源隔离、应用隔离）的运行环境；
2. 可视化的设计平台，包括：表结构、页面、业务逻辑（API）、工作流设计；
3. 内置agent 和 mcp + agent（比如：claude、codex、opencode) 的AI开发模型，

核心功能能相关代码：
后台：
1. 资源管理：locode-platform-core/src/main/java/net/locode/platform/resource 其中关键的是表结构设计 TableStructManagerImpl.java
2. 业务逻辑（API）设计 locode-platform-core/src/main/java/net/locode/platform/dde
3. 工作流引擎 locode-platform-core/src/main/java/net/locode/platform/workflow

前台相关代码在 locode-www/packages 目录中
AI 相关的内容  document/mcp 目录中是前期分析的ai相关的内容

现在的目标是 进一步提升平台的智能设计能力，所以想先分析现有的项目的架构，形成一个现有的项目总体架构描述文件，便于后面进一步优化 。
请先分析项目并将架构写入文档 document/platform/architecture.md 中

分析和生成这个架构文档不是一件容易的事情，我们可以逐步生成、逐步细化。

# 借鉴 Palantir的Foundry 本体论的思路提升项目的能力

document/platform/architecture.md 这文档中是当前项目的架构描述，项目作为一个业务研发工具，缺少像Palantir的Foundry中的本体论这样的业务模型，现在只有一个表结构模型（元数据）。
下面是关于Palantir的Foundry和它的本体相关的资料：

document/ai-prompt/model-design/Palantir-Foundry.md 这个文档是我和在线ai沟通了解的Palantir的Foundry相关的内容。
可以从 https://www.palantir.com/platforms/foundry/ 获得更多的信息

我希望项目添加类似于本体论这样的概念（或者增强现有的元数据描述的内容）来增强工具的能力，使得工具中的AI能够生成更好的API 和页面，生成更符合用户预期的工作流流程。

请问，可以怎么做，请将建议的方案以markdown格式写入到document/ai-prompt/model-design目录中，必要时可以再次读取项目相关的文档 document 和代码 locode-platform-core。

# locode 低代码平台 本体层设计方案进一步完善
document/ai-prompt/model-design 目录中是前期结合 Palantir Foundry 中的本体论 与locode低代码平台的特点（相关文档在 document/platform 目录中）的分析为 locode低代码 设计的本体层 建设方案。
现在 我们又有两个新的参考对象：
https://github.com/semantica-agi/semantica
https://www.chinasofti.com/pages/solution/21
请用互联网工具获取者两个产品的信息 ，并再次获取  https://www.palantir.com/platforms/foundry/  信息； 
获取适合locode低代码平台的特性， 更新document/ai-prompt/model-design 目录本体层建设方案

# 准备本体层研发
阅读 document/model-design 中关于本体层相关的设计文档，在开发之前，我再做最后的一点准备：

1. 阅读 document/ai-prompt/reconsitution/application-document-refactor-plan.md 文档，项目设计文档中可以存储本体层相关的设计文件
2. 阅读 https://help.aliyun.com/zh/polardb/polardb-for-postgresql/ontology?spm=a2c4g.11186623.help-menu-2249963.d_6_11_1.39ad237eltCH8C&scm=20140722.H_3032846._.OR_help-T_cn~zh-V_1
  相关的本体层知识， locode平台除了从需求分析 到 本体层设计 再到 数据库、页面、ape、流程设计这个流程，还需要添加 从数据库表结构 生成本体层 的设计，这个可以用户数据中台和数据治理相关的业务中。

根据上面收集的信息，进一步完善和细化 document/model-design  中的文档，然后我们按照计划分步实施

# 需要确认一个疑问（原则），
在引入本体层后，平台的研发是否可以跳过本体层分析按照现有的方式直接做应用的研发？

如果是的，把这一条写到设计原则中，如果不是的，请告诉我原因。

---

# 执行记录（2026-09-08）

本轮"准备本体层研发"任务已完成，文档修订如下：

1. **逆向建模方向（库表 → 本体）**：参照阿里云 PolarDB ONTOLOGY 本体构建（LLM 建模三步向导、快速建模、编译检查+自动修复、结构变更检测；实例数据同步/独立实例库不采用）。
   - `reference-features-analysis.md`：新增 §5 PolarDB 特性判定表，汇总清单增补 2 项（逆向建模向导、可自动修复诊断），不采用清单补充实例数据同步；
   - `ontology-enhancement-proposal.md`：§1 链路图区分正向（需求→本体→工件）与逆向（库表→本体，服务数据中台/数据治理）；新增 §3.3 PolarDB 采用/不采用摘要；新增 §15.1 逆向建模向导三步流程。
2. **本体草稿存储决策**：草稿定义存 `F_APPLICATION_DOCUMENT` 设计文档表（新增 DOC_TYPE=ontology，复用统一文档 API、lockDocument 并发、导入导出、Git 版本仓库），发布快照与索引仍建独立表（F_ONTOLOGY_DEFINE + 3 张索引表）；原 OntologyDraft/F_ONTOLOGY_DRAFT 取消。落点：方案 §9.1/§16，计划 ONT-M1-004/005/006 修订说明。
3. **代码目录独立性**：后端全部本体代码收敛在 `net/locode/platform/ontology` 包（新增 reverse 子包），前端收敛在 `locode-www/packages/editor-plugins/ontology` 独立插件包，共享契约集中在 `packages/schema`。落点：计划 §2.2/§3.2/§6.2/§7.1。
4. **新增任务**：ONT-EXT-006 逆向建模向导、ONT-EXT-007 结构变更检测与增量更新；ONT-EXT-001 明确为向导 LLM 模式的能力内核；M1/M2 里程碑产出同步更新。
5. **设计原则确认**：本体层是可选增强层、不是研发前置依赖——没有本体定义的应用可完全按现有方式研发运行，feature flag 关闭后全平台回到原有工件路径。已写入方案 §4.1（设计目标 7）和计划 §2.1（领域原则）。

下一步：按计划 M0（方案冻结：术语、试点、Schema 决策、权限边界）开始分步实施。

# 在方案中添加一个测试环境
测试环境除了可以用H2文件数据库作为业务数据库，还可以使用下面的MySql数据库
MySQL 测试库是专用 test 库，无有价值数据，可以创建/删除测试表；
URL：jdbc:mysql://192.168.137.63:30308/test?characterEncoding=UTF-8&useSSL=false&useUnicode=true&serverTimezone=UTC
用户名：root
密码：iIl1o0O

现在我们探讨一下下面的工作；
我的想法是是否把交互页面的设计工作提前，然后用页面来细化和指导后面的设计工作。
本体层的设计是可以作为产品的设计前导工作，我想在IDE的研发平台左侧的导航栏的最上方（网站地图的上方）添加一个 Ontology Studio 图标
请你给出一个 效果图，点击这个图标可以看到这个效果图。我们通过效果图来讨论设计的细节

请看这个是否可行，如果可行我们添加一个 M0.1 效果图设计 阶段

如果我们下一步做效果图设计，M0～M7 中哪些是前置条件，我们将这些前置条件一起合并到M0.1 中是否可行

我的想法是把效果图直接植入到 现在的IDE 中，我在IDE中可以直接看效果是不是更好理解。

# 对效果图的几点疑问
针对这个页面提出的 document/model-design/m0/ontology-studio-mockup.html

1. 如何在这个页面上查看 需求文档 ，因为需要用需求文档 生成这个本体层对象
2. 需要和页面设计一样 引入agent 本体层需要支持 人工编辑，更重要的需要支持agent编辑
3. 在通过表结构 反向生成本体层的时候，应该也可以看出表结构信息，可以选择表结构的范围

前端页面的设计要保持和其他模块一样的技术栈 和一样的风格，

# 还有一个疑问
如果本体层的对象太多，是否可以分组展示？比如：OA 把 报销相关的 和 考勤与考评 分两个组。

本体层的对象试图 是不是也是json格式的，如果是的不同的group是不是可以分不痛的json文件保存，并且存放在 ApplicationDocument， 如果是这样的，将这个设计更新到方案中。

Agent 助手 这个按钮不需要，直接使用 框架上的全局的（通用的） AI Agents

# 文档和对象存储方案

请在 document/model-design 中用一个单独的文档说明 所有和本体设计相关的 文件和对象的存储方案，
如果需要新建数据库表格的需要给出对应的SQL语句

# 研发契约
每一个阶段工作完成，记得要同步更改 document/model-design/ontology-development-plan.md 中的进度信息

# 阶段性讨论
有以下一个问题想和你确认一下：
1. 我们引入本体层的主要目的是为了让后面AI Agents 生成数据表结构（可选）、页面、DDE（API）、工作流等等开发工作，所以它的最主要的消费者是AI Agents对吗？
2. 在本体层设计（编辑）主要也是要用AI Agents 来生成的，需求文档 和 数据库表结构（方向工程）这些资料在 本体层设计时 主要是阅读，准确的是 给AI Agents 对吗？
如果上面两个都成立，可以这样认为，如果没有AI Agents（或者AI不可用）人工编辑本体层对象时，可以同时打开需求文档的维护页面和表结构的展示页面，
所以本着界面更简洁的原则，在本体层并不需要有显式的需求文档 和 数据库表结构 阅读界面（这个交给IDE页面逻辑）和对应的按钮，保留在AI Agents中可以阅读 这些相关资料就可以了，对吗？

# 仔细琢磨交互界面
不急动手，我们仔细琢磨交互界面和实际开发场景。 引入本体论后需求分析如何做，就是我们如何编辑和维护需求文档，它们是和本体论同时进行还是分步进行。
如果是同时进行，是否需要将需求文档的编辑和维护与本体层的设计融为一体，如果是分开进行我就在后面单独讨论需求文档的维护与设计，这边本体层添加对象引用需求时的跳转就可以了。
请问，你觉得哪一种方案更合理，然后我们再深入讨论。

# M2 中的 绑定适配器 的作用
暂停一下，我们来探讨一下 M2 中的 绑定适配器 的作用

ONT-M2-001 表和字段绑定适配器 的作用我能理解，因为我们需要通过 已有的数据库表结构来分析本体层的对象， 这个在数据中台（数据治理）工作中非常必要。

其他的ONT-M2-002 DDE API 绑定适配器、ONT-M2-003 工作流生命周期适配器、ONT-M2-004 页面投影适配器 用来干什么？

生成数据库表结构、页面、DDE API 和工作流 都适用现有的AI Agents的能力，只是通过输入本体层概念提高准确性。

开发库已经执行  p10 ，（locode-background-apis）已启动， 试点使用 topUnit ： Txuy9xgj ，applicationId：P5r46zx8 ， moduleId：P5r46zx8_7jFPWQVQThagZUqYdhB9Sg， docId：09d3926f770a82d58055761849f9563e 对应的 tableDesign 文档

我添加了一个测试登录接口
/sys/auth/testLogin 
登录信息 username ：codefan  password ： abc@Loco1 


# 几个严重的问题

一、 warning · ONT-IMPL-407 actions.query.implementation：动作 query 待生成或绑定实现；模型发布不表示业务可执行 · 当前文件 · 未声明分组
点击右侧定位后，在右侧的 属性面板上 没有显示这个动作没有实现， 应该用一个标记，比如 红色的框框 或者 红色* 号，或文字、hint之类的提示 。

二、 确认已暂存的设计评审 中的 评审说明 的输入框中 依然和输入法冲突，无法输入中文。

# 一个方案决策
发布版本时 F_ONTOLOGY_DEFINE 中已经保存了版本，F_ONTOLOGY_DEPENDENCY 这表中的依赖关系 仅仅是为了检索使用，所以F_ONTOLOGY_DEPENDENCY中的历史版本是没有意义的，
也没有地方使用这个历史的版本，如果恢复历史版本也可以从 F_ONTOLOGY_DEFINE恢复后重新发布重新生成。
另外，F_ONTOLOGY_DEPENDENCY 中的内容有比较多。 所以我认为 F_ONTOLOGY_DEPENDENCY 中保存历史版本是没有用的额，只要保留当前版本就可以了，这样可以提交检索效率
所以，我想发布时 如果删除当前本体的历史版本的F_ONTOLOGY_DEPENDENCY是不是更合理。


# 页面操作死循环还是没有解决

在校验已保存草稿后呈现的warning列表中，定位到对应的对象，如果有一个修改。然后就会进入下面的循环：

你会发现，当前本体文档变为 待保存状态， 校验已保存草稿、同步远端模型等等 就不可用（灰色） 这个应该是正确的。
点击保存后 也ok ，现在 校验已保存草稿、同步远端模型 可用了，这个应该也是正确的。

现在我在点击 校验已保存草稿 这时问题来了，好像没有你做任务操作，只是把 本体文档 又变为 待保存状态， 校验已保存草稿、同步远端模型等等 又不可用了
下面如果点击保存按钮 就会进入无意义的循环了。


# 校验草稿问题
一、 校验草稿 会出现一个问题列表，定位任意一个在 右侧属性中做一个修改，这个列表就会情况， 这个是不对的，应该标记一下这个问题 被处理了，而不是清空整个列表，这样就无法查看其他问题了。

二、接上面的场景，这是本体文件 变为待保存状态，这是正确的，但是保存（Ctrl+S）就会报错 “此文件已被其他标签页或编辑器更新，未保存修改已保留。请在同步恢复中比较版本后处理”， 显然现在就是我一个人在操作这个，不会和其他人或者后台冲突的。

# 我们来讨论一下这个流程 

发布流程（文档里已详述）

保存 → 校验已保存草稿 → 处理诊断（error 清零）
→ 暂存设计评审（服务端在后台草稿打 x-design-review 回执）
→ 同步远端模型（把带回执的正文拉回本地）
→ 重新校验 → 确认设计评审（勾选 + 必填评审说明）
→ 发布预检（ready / blocked / confirmation-required + token）
→ 发布新版本（快照不可变版本、重建依赖索引）
→ 同步远端模型刷新本地

这个流程是不是太复杂了。 你看我说的下面的流程是否有缺陷或者什么没有考虑的地方（也就是比现在流程减弱的地方）：

1 : 保存
2: ->同步远端模型
3: ->设计评审（更爱为设计评审） （同时添加 评审意见）
4: ->修改问题 （3 不提交 评审意见前可以 修改）
5: ->保存 ，界面上再次出现设计评审，进入 3
6: -> 发布 

其中 4 和 5 是可选的， 不知道上面的 发布预检 有什么用。

---------------------------------------------------------

发布流程重构完成（未提交，等你验证）

新流程（已实现）

保存 → （自动同步 + 自动校验）→ 诊断列表 + 评审表单
→（可选多轮"修改→保存"，列表保留标注、意见草稿保留）
→ 提交设计评审（内部 暂存→确认 连发 → 自动同步）
→ 发布（warning 勾选内联确认，服务端门禁兜底）→ 自动同步

后端（6 文件改 + 1 删 1 增）

- publication-preview 端点彻底删除：Controller 端点、Service 接口/实现、OntologyPublication.preview() 全部移除，无残留
- token → 布尔确认位：enforce(..., boolean warningsConfirmed)，服务端两段式强制——不带确认位发布被 ONT-PUB-602 拒绝并返回诊断清单，确认后重发即过；x-publish-review 不再记 token。令牌“防内容变化”职责本就由评审回执（contentHash +
- 编译修复：删掉的 canonical 唯一消费者是 OntologyDesignReview（hash/sameRevisions），已将同实现内联为私有方法，行为不变
- 测试：OntologyPublicationTest（新，4 用例）替代原 PreviewTest；BusinessPilot/Closeout/DesignReview/UnboundAction/Stage5 同步改新契约，17 用例全绿

前端（ModelReview.tsx 重写）

- 删按钮三个：“暂存设计评审”、“同步远端模型”、“发布预检”（publication/publishAck state 与 4 个 action 一并删除，只剩 check|submit|publish）
- 提交设计评审 = stage→approve 连发，成功后自动同步；中断恢复（暂存已落库、确认失败）时重校验后只发确认不重复暂存
- 保存后自动校验（同一正文指纹只跑一次、失败不重试，保留“重新校验”手动入口）；校验前自动同步（远端分歧时拉回并自动重校验闭环，同指纹只试一次防震荡）
- 发布：校验结果中的 warning（排除 ONT-BIND-121，与服务端同口径）内联列表 + 勾选后单按钮发布 {"confirmWarnings": true}
- 评审意见草稿跨循环保留（ref 持有、onChange 零 setState，IME 安全；换文件/换连接才清空）
- 测试 117/117 全绿（含新增：连发顺序、中断恢复、自动校验、自动同步、草稿保留、发布 body、601/602 兜底展示）

文档

ontology-enhancement-proposal.md §4.4 与发布入口段重写为新状态链；storage-design、diagnostics-codes（602 描述）、closeout-api（publish 协议）、test-case（DEV-02）同步更新；progress-history 属历史记录未改写。

-----------------------------------

与本次无关的既有问题（未处理）

- OntologyBusinessPilotTest:136 NPE 与 OntologyStage5IntegrationTest SQL 路径失败在 HEAD 上同样复现（后者是 BestPractice 目录两次迁移后 9 个测试文件仍引旧路径 document/dde/BestPractice/...，实际文件在 document/workflow/Description/最佳实践/sql/）
- locode-www 根 type-check 失败在 vendor/claude-lib/packages/locode-mcp（vendor 既有 TS 错）
- 另发现根 pom 默认 skipTests=true，跑测试须 -DskipTests=false

验证通过后告诉我“提交”即可。要不要顺手修 Stage5 那批测试的 SQL 旧路径（一行路径替换 ×9 文件），或排查你 todolist 里记录的 Ctrl+S externalConflict 问题，你定。


# 发布流程 中 关于自动同步和自动校验 疑点确认

1. 保存的时候 不需要 自动校验， 是否需要自动同步，我觉得这个需要讨论一下。 另外是否有必要添加一个手动同步。
2. 模型校验与评审 页面上的 重新校验 名称 更改为 技术检查，在点击技术检查时 应该自动同步一下，如果有冲突 ，需要先处理冲突
————
不知道现在的流程是否是这样。现在的提示：
```text
保存后自动校验，随后提交设计评审
保存后自动校验后台模块合并草稿（含其他分组）；提交设计评审时依次完成暂存与确认并自动同步远端。

远端内容有更新，已自动同步；同步完成后将自动重新校验。
```
这个提示 和我上面描述的不一致，
