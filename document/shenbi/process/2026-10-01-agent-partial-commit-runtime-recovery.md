# 原部分提交恢复及节点回执验收

第10.8节继续原四项，固定 VERTICAL-001 的15目标、R01～R12和20个原生用例不变。油料仓库不扩展；验收器未手工补业务实现。

第31次真实glm-5.3仅修改原两审批API四处时间参数，使用既有variable/currentDatetime()，保留原身份、状态、affectedRows及恢复分支。两个API各一次新鲜预览和确认发布，原计划同步后以batch_checkpoint停止。23个完成请求的input1337191/output13527/cache-read2212224分别保留，28次工具调用；一次Edit读取前置失败后补读。多次压缩未得到有效减量、末尾上下文约203k，不能当作效率成功或同条件成本对照。

证据：[提示](agent-evaluation/vertical-001/attempt-31-prompt.md)、[Trace采集](agent-evaluation/vertical-001/attempt-31.evidence.json)，截图`locode-platform-core/target/attempt-31-checkpoint.jpg`。

## 回执可观察性修复

恢复夹具第一次先读原节点/流程/记录，节点操作日志错误为空，立即停止，没有POST。节点日志服务错误地用workflow作租户，并传负分页；更正后发现oldValue全文检索会同时匹配其他字段中的节点ID，混入创建流程日志。最终按原流程、模块和真实租户分页，再精确比较存储的oldValue标量。匹配满200条才有界返回，不能把第一页不含该节点误认为不存在；超过搜索窗口由原writer显式拒绝，不能静默报全量完成。先校验节点属于原流程。

3项定向Java回归通过，含跨页精确匹配和错绑拒绝。首次2项测试只验证查询参数，未覆盖原生全文检索行为，其不足保留。实际8080阻碍需要加载修复，完成JDK17 core/reactor install、backend package、前端冻结依赖安装，原目录启动；上述skipTests构建不当作测试。3100/5173/8890没有重启。

前端5173代理登录、应用/API模块以及原两节点回执回读通过，各恰为1条B的submitNode回执。首次代理夹具使用错误应用URL而404，证据保留，修正为现用/app/info后成功；没有用首页200代替代理和模块验证。

证据：[首次恢复停止](agent-evaluation/vertical-001/native-partial-recovery-1.json)、[代理首次失败](agent-evaluation/vertical-001/node-log-restart-proxy.json)、[代理正确回读](agent-evaluation/vertical-001/node-log-restart-proxy-2.json)。测试/构建日志为`locode-platform-core/target/node-log-exact-*1001.log`。

## 原身份恢复结果

第二次夹具先读取已发布API并核对existing-business-recovery图：已完成节点只能走node_done_gate→node_written_gate→node_recover，恢复后续仅SQL/branch/end，无法到workflow动作。原B执行者、节点review/C/tag和记录↔流程↔节点绑定全部确认，才各调用原API一次。原两记录成功回写approved/rejected并具备decision/reviewedAt，原流程仍C/F，原节点及完整可观察回执hash一致，没有再次办理节点或新建实例。

终态重复API调用走already_written→end，业务、流程、节点、回执全部稳定；原审批记录终态再次提交被拒绝且状态稳定。完整流程列表恰为原2个实例。20例结果19通过/0失败/1未验；历史14通过/2失败/4未验和全部原始失败仍保留，恢复不冒充首次成功。沿用通过项保留来源。未验项terminal-create-update没有已存在的修改入口，不能用再次创建替代终态修改。

证据：[受保护夹具](agent-evaluation/vertical-001/native-partial-recovery.mjs)、[真实恢复](agent-evaluation/vertical-001/native-partial-recovery-2.json)。未知POST在派发前持久化，未知结果先回读；禁止依赖操作及确认写入重放。没有新建记录、提交、流程决策或授权写入。

## 继续定向减量及剩余范围

第31次上下文排名前列仍为普通Read，单项约42k字节/11k估算token，随后有大型MCP文件返回。针对发布后重复读取完整API仅证明发布这一实际误用，现用技能补三句话：已观察到原生摘要匹配的发布回执即可用作发布证据；publishTime不是摘要证据；新编辑、版本漂移和未解决内容仍须新鲜完整读取。

原两个当前API真实投影file_read JSON分别19668/19978字节，已有原生发布回执各968字节，摘要和版本前后稳定，纯预览writeAttempted=false。这只是单项返回字节测量，不是整体token收益；不新增缓存、不省略编辑必要源。见[测量](agent-evaluation/vertical-001/publication-context-measure.json)。既有6请求glm-5.3冻结条件对照保持独立，不将本批高成本续跑计入对照。

现用技能合同漂移/渐进工作流6项通过；复用既有完整工作区检查，没有再跑全量测试。

下一小批继续固定五域：真实页面发布/交互、本体采用与版本映射、语义映射文档、实际终态禁改入口仍未验。优先使用干净上下文加载原完整需求与账本，避免约203k旧历史的压缩失败；保留原ID、15/12分母和旧审批stage未知状态，禁止重放。共享JDBC仓库两文件提交推送仍待已提出的用户授权，主仓库继续独立推进。
