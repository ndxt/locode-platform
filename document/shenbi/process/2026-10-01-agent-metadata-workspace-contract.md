# 规范元数据保存通道及明确拒绝合同

第10.8节第三项继续原样本，完整15目标/R01～R12。第32次干净glm-5.3会话重建原账本，只修改原列表/详情规范元数据及计划。独立回读发现原列表14处、详情9处description缺失；原提交API的恢复条件还有裸数组字段，保留下一批。七API动态文档与草稿规范字段同源匹配，不等于语义全部成立。

元数据保存三次失败，04:28:14由Codex维护停止；UI CLIENT_ABORTED/Stopped by user是控件标签，不是用户暂停或网络故障，也不是batch_checkpoint。20个完成请求input204811/output27841/cache-read331520、26次工具调用分别保留，失败不删。模型猜测x-agent合并差异没有证据，后台三次PUT均在权限Aspect明确403、尚未进入保存控制器；原草稿更新时间/摘要不变，14/9缺口仍在。工具却吞掉原拒绝并用GET差异包装未知写入，造成无效诊断和重复回读。

证据：[提示](agent-evaluation/vertical-001/attempt-32-prompt.md)、[Trace](agent-evaluation/vertical-001/attempt-32.evidence.json)、[原身份独立回读](agent-evaluation/vertical-001/metadata-save-rejected-readback.json)，原生日志`locode-platform-core/target/node-log-exact-backend-1001.out.log`的04:24:46/04:25:34/04:27:51。没有扩大角色或权限。

## 通用修复

`api_save_contract_metadata`删除旧草稿PUT保存调用，复用编辑器现用工作区原子提交及已有持久stage/回执机制：原应用、原节点/remoteId，版本快照先于草稿读取，用baseRevision拒绝并发覆盖，只更新显式reviewed字段，保留原运行图/权限/其他扩展。草稿和目录一起提交；不重建manifest，不直接改正式接口或绕过服务端权限检查。

明确403/409继续返回rejected及原businessCode。未知POST已经在派发前写入已有stage日志，最多再GET原operation回执一次，身份/transactionId匹配才接受；未知或不匹配保持错误，不再POST。之后独立读取规范草稿和工作区确认。返回原stageId，元数据回读失败时模型收到身份、确认/未验状态与恢复路径，不再回显大份reviewed元数据。原stage可通过现有artifact_commit只读回执恢复，禁止创建新的元数据保存来重试。未添加缓存、兼容别名或新的权限。

现用工具描述、类型、两个原调用夹具及一份API工作流参考一起更新；未再次重构Skills十入口。定向MCP五套受影响检查69项通过，新增并发CAS回归后只重跑两套27项通过（其余43项复用，独立总数70）；MCP TypeScript构建及技能构建/6项漂移与工作流检查通过。首次格式命令在子包没有prettier入口，改用工作区已有二进制；首次403回归暴露diagnostic丢businessCode，修复后通过。没有例行重启服务或重跑既有全工作区检查。

现有A/B账号读取各自授权的七MCP工具7/7，动态输入约束/必填、正文schema和输出schema同源匹配；U七项均403。管理员观察账号的MCP403不是授权A/B失败，未扩权。见[现有身份契约交付](agent-evaluation/vertical-001/actor-contract-delivery-1.json)。这证明交付同源和当前可见性，不替代R08全部语义或页面运行验收。

下一步加载修复后由同一真实模型小批继续两个原API，先GET原身份，再保存/发布/计划同步，检验新通道；真实抽验尚未完成。原两业务记录19/20恢复证据、2实例及四页面/本体采用/映射/终态禁改缺口保留，旧审批stage未知不重放。

## 第32次同会话恢复抽验

04:50:14–05:05:56，glm-5.3/Max/medium/思考开启/子代理关闭，原三目标完成后以真实 `batch_checkpoint` 停止。新通道两次 committed update，列表/详情 revision 1071/1072；各一次确认发布成功。独立原生回读缺失说明14/9→0/0，查询图与未审核规范字段哈希均保持不变，发布摘要分别 e166f4dd…/ae5a5291… 与当前草稿相同。原计划唯一12项清单和完整15目标保留，不计全任务完成。见[Trace](agent-evaluation/vertical-001/attempt-32-resume.evidence.json)、[原身份对照](agent-evaluation/vertical-001/metadata-save-comparison.json)、[计划回读](agent-evaluation/vertical-001/attempt-32-plan-readback.json)。

25完成请求 input323915/output15998/cache-read1250816，26工具调用；这不是同条件成本比较。最大两项仍为各32593字节的原计划Read，失败Edit之间的失效保护保留，不能为减量复用未知写入前的旧证据。列表首次确认被Skill前置检查拦截、两次计划Edit被完整Read门拦截均保留。Codex拒绝一次将第31次历史替换为第32次的Edit，模型改为追加后通过；UI将该拒绝称作用户拒绝，但其来源是Codex维护，不是用户暂停。未发送额外纠正提示，输入草稿已清除。

只重验受影响两个接口的A授权动态文档/MCP及U拒绝，2/2通过；其余五项明确引用旧版本证据而未重新检查，完整七接口分母保留，见[交付证据](agent-evaluation/vertical-001/actor-contract-delivery-2.json)。原UserA实际只读查询两条既有终态记录，两个真实HTTP响应均通过当前输出schema的类型/必填/结构检查；未验format或完整业务语义。两个stored fakeData均缺code/data，与schema不匹配，R08仍未通过；这是新发现，不人工改样本制造通过。见[真实查询及反例](agent-evaluation/vertical-001/query-contract-runtime-1.json)。下一批优先补共享契约诊断，再由模型修正原示例，保留提交API、四页面、采用/映射及终态禁改缺口。
