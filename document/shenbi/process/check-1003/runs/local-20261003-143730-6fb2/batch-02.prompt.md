继续原本机五域验收run local-20261003-143730-6fb2/case LOCAL-CHECK1003-6fb2/namespace SHENBI_CHECK1003_6FB2，沿用同SID、b01-r2与唯一已saved/valid需求源v7；15业务目标、12要求、41子检查、七API分母均保留。本批B02仅T03保存API、T06审批详情API、T10审批流程三个主目标；完成保存、可完成的原生发布与独立回读后真实checkpoint，不生成其他API/页面/映射，不globalComplete。

固定：tenant Tydmpovh/application SC6FB2/module TUU-VzJYL-_uUWQzXXau7A；resource KIjh8CsqOwq93LPR6eux4w、专用schema shenbi_check_1003_6fb2；A Ustk8tk9，B Uh9je2vz，U Uywb2kgc，开发会话Up2s66wx。T01 fileId2f74afb64ba84b3e95df12af9533ee41、ontologyId shenbi_check1003_6fb2_request、draft17 已native completed；T02唯一draft phEzC2vUTk-TluX6Usk1hw、metadata nFBkvPl5a-IX3XphcsNHXA、实际表ai_test_6fb2_requisition，发布S且11列/PK ID/UQ_REQUEST_NO已真实回读。不得更改本体/表/唯一需求源，不能引用公司TestDB/TestOnt/既有流程或换新run。

开始先按当前Skill/ToolSearch发现Gateway/Workflow、context/file与artifact保存发布工具合同，读必要已存在源/本体/表及完整分页文件身份。三虚拟目标路径：/workspace/T03_领用申请保存.api.json；/workspace/T06_领用审批详情.api.json；/workspace/T10_领用审批流程.flow.json。现真实ID未分配，先查询避免未知重复创建；每次原生回执返回fileId/nativeId/revision/digest立即保留。名称、ER节点、建议flowCode不算实际ID。嵌入Write自动同步若已成功则不再重放stage/commit；按当前真实保存链校验、审阅diff、一次保存、同ID回读。

T03严格冻结同一API两分支：新建不传id，只接itemName/quantity/purpose；申请单号服务端产生带AI_TEST_6FB2，申请人取A会话、时间服务端、status draft、flowInstId/decision/reviewedAt均明确null。六服务端字段只要请求包含任一就拒绝，不能改为忽略。修改必须真实已存在id、当前A本人draft，携expectedDraft三个旧值itemName/quantity/purpose；同一原生事务/原子条件更新核身份/状态/全部旧值且恰一行受影响，只改三个业务输入，其他字段保留。未知id不回退新建，不增第12版本字段或第8API；approved/rejected不能修改/改draft/重开。创建/修改均服务端拒绝quantity0/负数/小数/缺失，名称用途缺失/空串/全空白；不能以数据库整数转换代替API拒绝。不得扣库存或调用外部业务。

T06只读真实受派B范围，必须交叉验证申请行实际flowInstId↔本T10真实流程flowCode/flowOptId/发起人↔实际当前nodeInstId所属流程/审批nodeCode/状态↔当前会话及受派办理人B；拒绝自审、非受派、A/U、跨申请/流程/节点错绑且不泄露详情。页面入参userCode/grantor等不作授权证据。返回真实字段与明确null。不能只用租户权限替代该业务守卫。

T10单个B审批节点，关闭approve.dedup同人自动跳过，reject终止而非回开始。实际同意将来为流程C、节点C/agree/B，驳回为流程F、节点C/reject/B并有回执；仅停止流程不算审批。使用flow_layout后当前原生校验/保存；定义发布必须走包含依赖的原生复合合同。现在T14尚未生成，不填伪pageId，不猜optCode/参数；没有真实页面依赖则如实阻碍发布。无论定义是否能发布，本批绝不启动任何流程实例/业务保存/提交/审批。首次实例必须等T14已正式发布，原T10绑定其真实pageId和当前支持task/flow参数，重新发布并独立核对后另批执行。

两API完整维护canonical optDesc、参数必填/类型/边界、requestBody、真实成功/错误responses、fakeData与实现一致。发现实际响应格式，不预设code/data包装，不造静态Swagger副本。本体id逻辑STRING与真实BIGINT的API序列化/采用应明确记录，不静默改模型或表。按当前artifact_validate与独立contract检查纠错；草稿/发布/业务/fake判定分别记录，本批不运行fake或业务POST。

原生发布每批最多三个目标，必须先审阅fresh artifact_publish预览，再用原样nextAction.input单次确认，独立读回published状态/digest；artifact_commit公开stageId，别加旧generation/CAS参数。明确403/校验拒绝记rejected；未知保存/发布先只读原身份/receipt，不换ID/重POST。按原ledger来源登记正确内容checks并verify，同步实际IDs/dependencies/版本与未验项后真实checkpoint。最多30完成普通模型请求/20分钟；同类错误一次定向修正仍失败或无变化就checkpoint。工具不可见先ToolSearch，无图像/网页研究任务。