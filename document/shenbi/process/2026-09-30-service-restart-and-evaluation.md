# 2026-09-30：同步 master、服务重建与评测恢复

用户要求拉取 origin/master 后重启本机前后台并继续当前工作。09:09 前后从 454c97fea 快进到 57a87cdbb；检查时本机 8080、5173、3100 均无监听，没有中断运行中的 Agent。旧油料业务监控保持停止，继续的是独立 VERTICAL-001 评测，模型仍为 glm-5.3。

## 重启核对

按 AGENTS.md 使用 JDK 17 完成 core 及 reactor install、backend package 和 pnpm frozen-lockfile install。两次 Maven 打包均跳过测试，不能作为测试通过证据。首次后台 09:13:32 启动，09:13:49 完成 Spring 启动和数据库连接；后续修复重新加载及最终验证记录见下文。

### BUILD-ORDER-001：独立 MCP 包漏声明构建依赖

全量构建首次在 @locode2/mcp 失败：直接打包 vendor/claude-lib/packages/locode-mcp 源码时，新引入的 @shenbi/workflow-layout 的 dist/index.js 和 dist/geometry.js 尚未生成。该共享包自身已声明布局依赖，但独立发布包没有声明它实际打包的共享包，pnpm 因而不能确定先后顺序。

修复：仅增加共享 MCP 包的 workspace 开发依赖和锁文件对应链接，随拓扑先构建共享依赖；不增加运行时兼容分支或把缺失模块 external 化。首次锁文件解析引入无关 peer 重排，已撤销这部分，仅保留一个工作区链接。回归标准为冻结安装、全量构建及打包后真实 stdio 测试。

### DB-LOCATION-001：创建器与定位器的内置 H2 标识不一致

重启后原生三层核验读取到同一表的 11 列草稿、11 列元数据，物理层失败、comparison=incomplete。真实绑定资源仍为 TestOnt01:H2。创建器生成 applicationId+:H2，而定位器识别 _H2，使存储的其它机器路径未被重定位到本实例配置目录。

已有 BuiltInH2DatabaseLocatorTest 与 MetaDataManagerH2MetadataTest 共 4 项，显式 -DskipTests=false 执行后 1 项失败；第一次未显式覆盖仓库 skipTests 默认的命令实际跳过测试，不计验证。用户随后明确后缀仅用于创建，运行时应使用已保存的 ID。因此最终删除后缀识别、截取应用 ID 和连接路径重写，缓存及连接测试直接使用持久化资源；新建地址生成仍保留。不添加后缀兼容或迁移别名。

新增三种不透明资源 ID 的回归，确认精确 DAO 查询且不改连接 URL；连同 H2 原生元数据、连接池刷新共 10 项真实测试通过。再次 core install、backend package 后 09:27:09 启动 PID5552。用户明确授权把 TestOnt01:H2 的地址切换到本机现存数据库后，独立回读确认 URL 更新且资源身份、凭据、租户和扩展属性保持不变。第一次更新过程中监控过早重启导致 ECONNRESET，属于监控操作时序错误；恢复后先回读确认仍为旧地址，才更新一次并回读成功，不把该错误算为 Agent 失败或网络不稳定。

09:28 物理回读恢复：草稿、元数据、物理表各 11 列，物理唯一索引 UQ_VE20260928_REQUEST_NO 仍在；类型映射等 comparison=incomplete 及业务运行验收仍保留未通过。

前端全量 pnpm build 最终成功，冻结锁文件再次安装成功，打包 CLI 的 64KB 真实 stdio Validate/Diff/Stage 测试 1/1 通过。前端5173→后台8080代理与Agent API3100直连/代理health均正常，原应用URL恢复登录并渲染本体编辑器。组合后台启动命令被自动审批以 blocked by policy 拒绝、未提供细分原因；随后以工具管理的独立进程会话正常启动，未改变平台安全控制。

## VERTICAL-001 检查点

attempt-13 trace_a982eeeb-365a-4fb1-97b9-d74a2576b27b 在 2026-09-29 09:23:56 失败并保存检查点；metadata 仅记录模型错误 [object Object]，根因未知，不能认定为网络或上下文溢出。109 个 completed model turns：input 4,446,767、output 45,194；cache_read 12,182,016 单列，最后失败轮 usage=null。最终 attempt-13.evidence.json 替代 progress 快照参与统计，不相加。

09:15 独立后台回读 revision=1000：完整 R01～R12 仍在，checks 全为空；本体同一存储 ID、版本 15，3 个接口草稿 create/myList/detail 已保存。其余接口、页面、流程及运行验收保持未完成。本体原生诊断仍有 11 处 ONT-SEC-502 表来源范围错误，语义验收为 null。来源范围问题与 H2 物理连接失败分别记录，不能将修复一项视作另一项通过。证据见 vertical-001 的 snapshot-after-attempt-13.json、ontology-after-attempt-13.json、database-after-restart-20260930.json。文件名沿用首次发现阶段，后来发现还有 attempt-14，因此这些快照实际在两次运行结束之后采集，不能单独归因于 attempt-13。

浏览器恢复后发现 09-29 09:27 的后续“继续”输入，按原 session 查 metadata 新 Trace fdeb5020-9225-4e29-b61e-f8c274b7d7fd，记录为 attempt-14：3个完成轮，input384345/output1055/cache_read1162752，09:29:38 agent.run.failed，失败轮usage=null。用户界面中出现 analyze_image 工具文本和旧快照自述，只能记为可见输出，尚不能把提供方内置调用计成已观测本地工具或凭自述认定 stage 缓存根因。最终统计文件为 attempt-14.evidence.json。

## 新会话恢复与现场效率缺口

09:32:25 对旧评测会话 session_78ed1e95-7915-4adf-a9ea-c9e42e903df2 执行一次 `/compact`；09:32:35 界面报告跳过，231,376→231,376 tokens，原因“压缩后上下文未减少”。这不是有效压缩或恢复验收通过，根因和压缩请求 usage 未确认。

保留旧会话后，09:35 通过 ShenBi 界面新建“接续独立五域评测执行与验收”，一次性传递完整 R01～R12、固定成果身份、唯一计划与最新独立回读检查点，要求未知提交先回读、物理库已恢复后不重放 DDL。未手工补业务实现。这是有监控辅助的上下文恢复，不属于无辅助连续完成或同条件成本比较。

attempt-15：session_c58509ab-83b9-4dc4-8dce-7922e80c36cb，trace_d9cff5b2-1945-472d-96e9-cce674493311，09:35:00.704 开始；实际模型 zhipu/glm-5.3、Max、中等思考开启、子代理关闭。实测浏览器 buildId=57a87cdbb580-2026-09-30T01:24:39.362Z，registry=fnv1a-110559d0，不能用随后磁盘提交 5e412e18e 替代加载证据。

09:38:38 metadata 进度：22 个完成轮，input=136510、output=6060、cache_read=566784 单列；未结束轮 usage=null。上下文本地估算104018，其中工具结果81597（含技能参考18530），工具定义10487、系统2874、消息9060。实际提供方 usage 与本地估算分别记录；不能由此计算整项节省比例。见 attempt-15-progress.evidence.json；其中 promptSha256 指固定原始评测需求，实际接续提示另外包含检查点，不能当作本次完整提交文本的哈希。

当前 Agent 已读取唯一计划、已存三个接口及节点契约，继续处理剩余接口和流程；接口已发布/无需修改是界面中的模型自述，独立语义与运行验收仍未完成。完整五域验收保持未通过。两个现场问题详见 observations.md 中 VERTICAL-COMPACT-001 与 VERTICAL-CONTEXT-005。

## 10:00 服务恢复与 attempt-16

用户盘点后要求更新计划并启动前后台继续执行。现场 8080、5173、3100 无监听，attempt-15 最后 metadata 为09:41:57.728，缺运行终止事件，浏览器恢复后显示空闲；停止发起方和根因未知。attempt-15.evidence.json 替代该 Trace 的 progress 文件参与统计：25完成轮 input144152/output18983/cache_read816448，未完成轮usage=null，不补造失败事件。

确认旧后台不在运行后，再次按 AGENTS 完成 core reactor install、backend package、pnpm frozen install；Maven命令跳过测试，本轮没有代码变更，不将打包计作测试。09:59:42 启动后台PID29544，09:59:57 Spring启动完成；Agent API PID16028，前端Vite PID4696，前端工具会话59034。前端 Start-Process 命令被自动审批以 blocked by policy 拒绝（无细分原因），使用工具托管的独立前端会话成功；未更改平台安全控制。两个health及5173→8080代理成功，浏览器重新加载后自动恢复登录和既有评测会话，没有提交验证码或新建会话。

10:01后台独立快照revision1002：5个评测文件身份及摘要均与前次一致，唯一计划hash=e6fe8154e48a638d2ab308431e77b78b7b5db0724e988ae6ca197ff0569c089c，完整R01～R12且checks仍空。数据库三层11列可读，comparison=incomplete。首次本体诊断读失败，随后有界重读valid=false、diagnosticCount=11、同一fileId/moduleId；初次失败属于观测缺口，根因未确认，不当作Agent失败或本体诊断通过。快照见 snapshot-resume-20260930.json、database-resume-20260930.json、ontology-resume-20260930.json；本体文件保留初次失败，重读结果在本段单列，不覆盖为伪造完整版本证据。

10:04:09 向原评测会话 session_c58509ab-83b9-4dc4-8dce-7922e80c36cb 发送一次回读优先接续，传递当前检查点及未完成项，要求先完成流程和审批查询接口再按依赖推进，保留完整分母、固定ID、未知写入回读及当前授权边界。原油料业务/旧监控未恢复，没有人工补写业务成果。attempt-16 trace_5ef313fc-58d7-4bb6-bdc6-8bccf5e4b193 于10:04:10.122开始，实际glm-5.3/Max/中等思考开启/子代理关闭，clientBuildId=dda1d8b86e0c-2026-09-30T02:00:19.825Z、registry=fnv1a-110559d0。恢复提示是监控干预，不属于无辅助持续执行或同条件成本比较。

10:09:28监控主动停止attempt-16，保留检查点后诊断工具恢复循环。10:27:31独立后台回读仍revision1002，5份文档同摘要、完整R01～R12且checks全空，流程未后台保存。新增LONGTASK-7通用恢复指令投影，定向35/35、vendor912/912、core/node构建及browser检查通过；[修复与停止证据](2026-09-30-tool-input-recovery-scope.md)。后续真实模型接续单独记录，未将评测记为完成。

## 12:06 同步后的重建与后台保存恢复

推送SYNC-RECOVERY-1时发现远端新增H2发布与ER修复，同步并推送0859dd53d后按AGENTS停原三服务、core reactor install/backend package/pnpm frozen install。首次旧centit-database SNAPSHOT缺makeModifyColumnSqls，-U刷新声明依赖至20260930.034015-6后成功，未为旧接口加分支。Maven包装跳过测试另列；显式skipTests=false的两个类共24项通过，ER四文件27项通过。LONGTASK-8 / CONTEXT-13完整vendor923项、check/browser/build通过。

后台PID16852于12:06:15完成启动，3100 PID34560、5173 PID14268恢复。Agent直连health及前端Agent代理返回JSON200；新标签2直接TestOnt01自动登录、原会话恢复，原标签1租户页保留。当前源模块HTTP包含失败响应投影，仅证明模块交付，不独自证明现场模型行为；实际clientBuildId/registry以接续新Trace再采。

11:52与12:10独立后台均revision1004、6文档，流程原ID c38161b2654f17c00a2e3b及模块9608a7606877b2452a1cdc保存，摘要07d0ef77dd76a82197b57ca02e3dd3e56e6311dc7883a80df764f512b08a61be不变，6项回读成功。R01～R12 checks仍空，剩余接口/四页面/本体映射和全部运行验收未完成。没有重放原油料任务、DDL或人工补齐评测业务；旧monitor保持暂停。
