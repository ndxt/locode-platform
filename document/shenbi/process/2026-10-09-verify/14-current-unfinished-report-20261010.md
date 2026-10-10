# 当前完整未完成报告（2026-10-10）

公司四个服务已恢复，GLM Coding 原生思考强度修复已进入运行产物；UserA 的一次真实表单提交新增草稿并通过11字段存储回读。修复后的唯一 CREATE 抽验完成6次局部工作区编辑，在第15个完成普通模型请求后真实停止，未完成服务器保存、发布或业务验收。**原计划与五域整体验收仍未完成。**

后续从本文、[13当前机器差量](13-current-verification-20261010.actual.json)和[执行登记](work-ledger.json)继续。[12执行差量](12-continuation-20261010.md)保留本轮真实过程；[08完整冻结矩阵](08-current-unfinished-report.actual.json)保留原15目标、12要求、41子检查与逐项缺口，[11报告](11-current-unfinished-report.md)及09/10是前段历史证据。本轮不重写历史结果，也不把新宿主闲置当作旧写入终态。

## 范围与接受边界

| 范围 | 固定身份及分母 | 当前接受层 |
| --- | --- | --- |
| 本地 check-1003 | run `local-20261003-143730-6fb2`；Tydmpovh / SC6FB2 / TUU-VzJYL-_uUWQzXXau7A / KIjh8CsqOwq93LPR6eux4w；schema `shenbi_check_1003_6fb2`；原SID8077与18账本；15目标/12要求/41子检查/20原生例/7API/4页/11字段/预期2实例 | 保持8/41、legal-draft1/20、父项0；33个未通过子项及其他19个原生例继续保留；11字段仅存储维度。本轮没有新的本地验收通过 |
| 公司 VERTICAL-001 | Toftxj8v / TestOnt01 / project `1DBvOfOKQgy8pnMmUL93cg` / module `9608a7606877b2452a1cdc`；UserD `Uuxbgvbt`、原SID0070；15目标/12要求/20原生例/7API/4页/11字段/原2流程 | 保持历史19/20。新人工表单成功与存储层、10个本体属性引用层、运行入场层各自登记，不上调原生例、父项或本地分数 |

公司作者仍为Max/claude引擎、zhipu/glm-5.3、anthropic目录合同、medium、原生thinking开、子代理关。保留原会话、令牌、标签及未保存业务输入；UserA `Urlk7ejo`是原业务创建者，UserD文档读取不替代业务权限。未启动VPN、5180或额外预览服务。

## 本轮已完成的必要工作

| 工作 | 实际结果 | 不能据此提升的层 |
| --- | --- | --- |
| 公司运行恢复 | 核停旧8080后，core/reactor force install、后台force package、根pnpm frozen install依次exit0；8080 PID2472/JDK17/local-mysql，H2 session池实际启动，Redis session/cache与rate limit关闭。5173 PID36444保留，3100 PID28668，8890 PID6128；8GET登录/代理8/8 | skipTests构建不是测试通过；选定10class相等不是全部代码或执行覆盖 |
| 公共模型合同修复 | `2bcc1cac14dd9c36c78d02e8506e6490cc97407c`已提交推送，13/13定向测试、类型与格式通过；Agent bundle包含GLM分支，HTTP buildId一致 | 没有原作者upstream请求正文，实际thinking/effort透传仍未取证；不能解释旧max的因果，也不把空modules数组当浏览器加载证据 |
| FORM单次正向保存 | 用户在独立Chrome以UserA提交marker `AI_TEST_UI_20261010_0809`，数量2，回复成功。新增仅草稿 `a036267346e54874831acd91cde24b37`：11字段完整、applicantId Urlk7ejo、status draft，flowInstId/decision/reviewedAt null | 原浏览器HTTP ACK与最终导航地址未捕获；小数舍入、编辑与终态拒写未关闭；没有第二次创建请求 |
| 业务及流程隔离 | 保存前2行业务/2流程，保存后3行业务/2流程；旧2行与原2流程JSON值不变。作者抽验后3行和2流程也完全不变 | 新草稿不是第三流程；未重提、重决或由DB回滚推流程回滚 |
| LIST及旧unknown只读 | 原正式定义摘要仍3518bca…44fa0；原operation查询status unknown，缺与历史P22 REST500的请求关联；未重放发布 | 当前正式版本不能补出历史ACK；不能把两个来源的unknown合并关闭 |
| 本体引用与批准门 | 原draft15/base14的10个属性引用与完整11列metadata逐项相容10/10，未补造第11个属性。当前模块published scope total0；generation-context实际HTTP200/code611 `ONT-REV-702` | base14是此前草稿，非发布14。无有效设计批准、9项inferred、7动作缺implementation；发布、采用及映射仍未完成。缺实现是warning，inferred发布error不能由confirmWarnings绕过 |
| 原终态节点上下文 | 两实例nodeList及REVIEW正式definition均200/code0；原审批节点绑定REVIEW，mode=view、params=[]、viewPageId=null；REVIEW要求id与nodeInstId | 节点参数不自动产生业务id，mode=view不证明最终改跳DETAIL；UserD元数据GET不是B实际待办导航或页面动作 |

运行来源为2bcc，而非先前c765/4bb，更非文档提交后的HEAD。新JAR SHA256为`a990180d1d516838df13b032b4d60a935ad758b7ea7b774fb6efa308649efcaf`；core target/install/embed相等。共享application.yaml保留，秘密配置和managed key仅由执行器在内存核对，没有输出、保存或哈希。

## 唯一 CREATE 抽验与恢复点

原目标为 `6367092985e478d8bb1ac7`、`/VE_20260928/领用申请创建.api.json`、route `/ve-req/create`；没有新增第8API。Trace `trace_8d7f3c7f-e488-4fbc-af93-1487b44ac860`，run `run_158023cb-3b71-4348-bfa5-33d4050fc81b`，UTC00:19:00.596开始、00:27:30.517结束，原生duration509919ms。

实际策略已消费：15个完成普通模型请求/600000ms/首max停止/连续3无变化停止。此次15个普通请求均完成；`agent.execution_budget.exhausted`明确维度completed_model_requests，随后`agent.run.failed`、stopReason budget_exceeded。没有第16个普通请求；16个proxy请求与1次输入压缩另列。三次无变化门和首max分支此次未触发，不能新增这两个阈值命中证据。

实际6次成功Edit保留为**本地workspace revision6**。服务器原draft全部字段语义未变，正式仍revision1036、摘要`50da33caea85ead29c2a516aaf4addf5abcc6122e3ec6e53078d9f222297de76`；未validate/diff/stage/commit/publish，未调用业务Gateway/fake/SQL/流程。不可用“编辑已应用”冒充服务器保存或发布。

最终草稿独审留下四项作者缺口：

1. 模式门只接受非空字符串id，其else已接创建；已提供的数字、空串、null等非法id会落入创建方向，未满足“失败不得回退创建”。
2. expectedDraft仅检查isnotempty及quantity>0，缺字符串类型、非空白和真实正整数保护。
3. valid→模式门存在两条完全重复边；需作者去重，当前不推断实际双执行。
4. 顶层extProps仍是create-only，缺id/expectedDraft/702/edit响应。edit返回缺旧成功合同要求的requestNo、createdAt，不能发布该不一致合同。

CAS仅SET三业务字段，WHERE包含id、本人、draft与三旧值；typed参数及affectedRows判断静态方向正确，尚未运行验证。首次Edit实际错误是没有Native Read；另两次为精确文本不匹配和partial Read保护。保护门与作者参数错误不直接归为公共故障，不为此关闭保护或手补业务JSON。

本批没有原账本inspect/checkpoint工具回执；历史native账本漂移继续保留。run行残留errorCode AGENT_FILE_READ_INCOMPLETE，而真实run终态为budget_exceeded，两者分别记录，不用中途工具字段覆盖终态。停止后同SID ready、sending/activeSend=false、pending0、writer0。旧FORM Edit/run仍unknown，未重放或点击重试。

实际输入自动压缩于UTC00:21:20从188962降至139468；它在输入压力分支发生，并非max_tokens后的自动续发。单次输出额度仍8192，未修改模型、思考设置或输出额度绕过本批边界。

## 未完成工作及下一合法动作

| 执行卡/原成果 | 当前未完成层 | 下一步的入场条件 |
| --- | --- | --- |
| V01 模型通道 | 实际upstream anthropic请求正文及thinking/effort未取证 | 复用合法脱敏观测能力；目录合同、hash或服务buildId不能补实际请求值 |
| V02 公共生成与停止 | 通用故障未宣称解决；真实三次无变化阈值仍未命中；旧FORM终态未知 | 保留本次15请求停止与历史首max证据。新派发须有相关改善及新鲜有界入场；不连续续发同一失败批次 |
| V03 FORM | 数量小数/0/负数校验完整性、原HTTP ACK/导航、编辑与错误反馈 | 复用已创建同一草稿，不另发创建。小数1.5→2反例仍需真正作者修复；UserA存储层不填整体通过 |
| V03 LIST/DETAIL/REVIEW | 当前合法组件、查询/分页/真实详情/错误态、归属及办理上下文；原LIST ACK unknown | 沿原成果读真实回执；作者必要修复须通过相关改善门。不得重放未知发布或扩权 |
| V03 原2终态流程 | 业务页参数与实际最终导航、页面/API共用动作证据 | 保留原实例与历史同意/驳回；终态不可重决重提，params=[]的缺业务id不能用静态推导补通过 |
| V04 CREATE及第20原生例 | workspace revision6未验证保存发布；本人draft CAS、合法修改入口与终态禁改未实测 | 由真正ShenBi修上述四项，完成真实validate/diff/原生保存/独立回读/摘要绑定发布；之后使用同一新草稿与原终态记录定向验，不默认新增API或实例 |
| V04 本体/映射 | 当前设计批准、inferred真实确认、7动作实现引用、版本采用与五域语义映射 | 基于原draft和全组修订作真实评审；不得伪造approval或用10引用/11列存储代替采用。候选604不证明项目全部不存在映射 |
| 原本地余项 | 08矩阵保留33未通过子项及19未通过原生例，T08绑定、agree/B与错误响应缺口仍在；失败作者目标不原样重派 | 原身份/版本/台账独立续验；公司证据和DB rollback均不能填本地结果 |
| V05 成本与收束 | cache-creation、部分历史usage/unknown、全任务金额与净节省仍缺；没有新减量排名候选 | 仅登记本次新Trace差量，不封装旧57成本/64Trace，不估缺失usage，不重做旧六请求对照 |

已有成果的独立验收已推进到当前可证层；作者必要定义缺口仍阻止完整闭环。本批停止后不发布不完整workspace、不手工修业务定义、不把草稿或停止机制通过当作父项完成；继续保留具体恢复点，而非无条件循环重试。

## 本次新增投入与证据

复用原summarizeMetadataEvents仅处理上述新Trace metadata：15 started/completed、0 failed/open，15工具尝试，12成功/3失败/0open；6个成功工具为Edit。input534583、output10242、cache-read1386688各覆盖15/15；cache-creation缺15/15，完整usage、金额、全任务净节省均unknown。代理16与压缩1不加到普通请求数，压缩usage不补算；许可等待、工具、模型及维护时间可能重叠，不相加。

私有真实证据保留于`C:/Users/codef/.locode/agent-acceptance/local-20261003-143730-6fb2/v06-independent-verification-20261010-01/`与v07部署目录。最终Trace/workspace、服务器/业务回读、稳定比较、成本、停止后idle、人工保存、节点上下文及本体拒绝各自独立；精确hash见13。旧FORM、LIST及历史成本缺口不因新报告清零。
