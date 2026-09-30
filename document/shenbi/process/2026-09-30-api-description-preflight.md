# API说明存储预检、评测授权与恢复证据

2026-09-30；关联VERTICAL-API-002、VERTICAL-ACCESS-001及VERTICAL-001。原业务任务已完成，此处是通用修复和独立合成评测前提，不手工编写评测业务成果。

## 问题和最终行为

审批通过API的stage此前多次落到OPT_DESC SQL长度异常。后台create/update保存前缺少说明长度预检，旧失败请求因此不具备可安全替换的validation合同。模型后来报告已缩短本地说明，旧SQL失败仍出现；该部分精确队列/发送载荷未知，不能据模型解释确认缓存根因。

后台创建、更新及发布共用optDesc预检：超过256 UTF-16单元，在DAO写入前抛DATA_VALIDATE_ERROR，带field/maxLength/actualLength/lengthUnit及中英文i18n说明，不返回长正文或截断内容。Gateway静态校验从Unicode码点计数改成同一UTF-16边界。实际H2 varchar(256)补充字符存储回归确认128个双单元字符可保存，129个被拒。null/空串继续经过原持久化合同，不宣称null能清空默认DAO更新字段。

不为旧请求添加宽松回退：一般SQL、传输和未知提交仍受原保护。新预检能给新无效请求正确拒绝，不能把已有旧SQL请求直接证明为可丢弃。

## 验证

| 范围 | 结果 | 证明边界 |
| --- | --- | --- |
| 后端说明/模块保存/工作区同步/发布与事务 | 44/44，0跳过 | create/update/save和发布写前拒绝、合法边界、无DAO写入/版本变更、真实H2边界；Maven显式取消skipTests |
| Gateway静态校验 | 12/12 | 256/257与128/129补充字符边界，按所选graph检查 |
| 同步outbox/拒绝替换/恢复 | 61/61 | 原validation替换、并发/未知结果保护继续成立，不证明旧队列现场已恢复 |
| 上游流程布局/合同/后台格式 | 16/16 | 同步后的相关包回归；依赖先构建后执行 |
| core install、后台package、冻结pnpm安装及vendor构建 | 成功 | 包装跳过测试，不作为测试通过证据 |
| 真实工作区无效说明请求 | 明确validation拒绝，草稿hash和revision1009不变 | 证明实际加载的后台预检；没有业务行、发布或旧队列重放 |

真实探针见[去敏结果](agent-evaluation/vertical-001/api-description-live-probe.json)及[脚本](agent-evaluation/vertical-001/api-description-live-probe.mjs)。该请求用原有API稳定ID和节点版本提交257单元说明；HTTP200/business611，WORKSPACE_ARTIFACT_VALIDATION_FAILED、field=optDesc，cause长度准确，retryable=false。后台独立回读before/after SHA256均为3f2f41ecd78049379460a44501fcf0a598ead1666736f62279269af65e8ec743，revision1009保持。

最初直接PUT草稿探针被原开发者权限拒绝，两次403均未进入存储。改用实际工具采用且既有权限允许的工作区commit通道，不修改权限门禁。首次vendor构建和流程测试遇到本轮并行清理dist/旧依赖产物，顺序重建依赖后通过；初版Mockito回归错误拒绝了合法DAO读取，修正为核对只读且无写入后通过。这些是观测/测试编排问题，不记为Agent或业务生成失败。

## 用户批准的最小评测授权

直接人类回复“批准上述最小评测授权”，来源是[具体提案](agent-evaluation/vertical-001/access-change-proposal.md)。北京时间13:51:16～13:51:22执行角色创建、仅B成员加入及5项现存接口授权，共7次写入，逐项独立回读确认；不确定结果日志先保存，再回读，不盲重试。详情见[授权日志](agent-evaluation/vertical-001/access-authorized-change.json)。

- A原单人角色Rt1nu6k7tu：创建、本人列表/详情、提交四项原ID接口。
- B新增原生分配角色Rm43txdi43：仅Uscubjwi加入，当前只授审批详情；同意322857e86c216686fdae36、驳回a611b540138b4fd0e3676e未保存，等待草稿有效后再执行已批准范围。
- B原三人角色Rpw57xz326未改变，A其它授权摘要一致，U5qoqkot无角色/授权变化；未触及管理员/开发者、公用/匿名或原业务权限。

13:54独立账号采集确认A只读列表HTTP200/business0，B/U business403；A/B的目标MCP目录与角色范围相符。见[账号结果](agent-evaluation/vertical-001/actor-access-after-approved-grants.json)。它不证明所有者过滤、业务状态、API副作用或流程终态。最小授权是人工批准的评测条件变化，不能宣称无辅助闭环。

## 构建、服务与现场恢复

主工作区安全同步至origin/master be7058642后保留本地检查点c64c151ac。按AGENTS在空闲维护边界停止旧后台/Agent API/Vite，先core及reactor install、再后台package、冻结依赖安装、相关前端依赖与vendor构建成功，之后启动服务。没有VPN、旧IM5180或新重复定时Agent。

后台Java3028/8080进程13:42:37启动，Spring完成13:42:55；Agent API2572/3100及Vite15828/5173进程13:49:19启动。三账号原生登录verified，浏览器TestOnt01恢复既有身份；前端Agent health代理HTTP200、后台currentUser未带身份请求HTTP401，结合实际登录核对认证代理，不以首页200代替验证。

14:00:33在原合成评测session_c58509ab-83b9-4dc4-8dce-7922e80c36cb发送一次接续，先回读未知提交，保持原ID/分母/必要说明/授权界限；glm-5.3、Max、中等思考开启、子代理关闭。Trace trace_4af151c9-85e1-4098-b021-3ecf1c988515，client build c64c151ac658-2026-09-30T05:49:20.281Z，registry fnv1a-b6971b27。build字符串不单独证明全部模块加载；预检行为证据另列。

13:54后台[snapshot](agent-evaluation/vertical-001/snapshot-after-maintenance.json)仍8份文件/revision1009，R01～R12 checks空。14:10浏览器仍显示工作，出现无关图片工具错误及stage反复返回旧SQL错误；模型“管道持久缓存”归因未核实。同意/驳回保存、页面、映射及完整运行仍未完成。保持检查点和队列，不清IndexedDB、不手动补业务、不扩大可丢弃错误分类。

14:12:35元数据快照27完成轮：input1,499,202/output7,808/cache-read2,192,192，engine累计、失败与未完成usage分开。当前上下文估算179,313，普通工具结果141,213（78.75%），Skills入口5,133（2.86%）、参考0。详见[attempt-20持续快照](agent-evaluation/vertical-001/attempt-20-progress.evidence.json)，后续同Trace快照替代不相加。它支持优先调查工具返回和有效进展，不证明提供方协议根因、总体token下降或五域质量通过。

14:18:12本轮agent.run.failed，stopReason=tool_input_invalid。浏览器明确save_contract_metadata两项params.paramIn不符合enum，一次定向输入恢复失败，未执行工具；不是用户暂停/网络失败。[最终Trace](agent-evaluation/vertical-001/attempt-20.evidence.json)46个完成轮input2,182,385/output12,509/cache-read4,022,464，替代progress而不累加；最后上下文估算154,233中普通工具结果137,716（89.29%）、Skills入口5,133（3.33%）。各时点来源占比不同，不能视为全任务平均。

14:24最新[独立后台快照](agent-evaluation/vertical-001/snapshot-after-attempt-20.json)revision1013、9份文件：同意原ID322857e86c216686fdae36草稿已保存、hash cb15d3febc12d8650f8164650c1c075f37250969e935dd8da8269820c6d1ea41；计划hash与R01～R12全空checks保持。同期[7接口完整版本采集](agent-evaluation/vertical-001/api-after-attempt-20.json)确认6份有效草稿，创建/列表/详情/审批详情/提交五项已发布、配送一致；同意未发布，驳回不存在，4页面/映射及运行验收仍待办。同意保存获得独立证据，但原冻结operation的替换/回执链未采集，不据此将全恢复保护宣告完成。列表14/详情9项说明缺口仍在。

按已批准范围独立读回有效同意草稿、静态验收和角色边界，随后仅新增同意目标授权并逐项回读，当前6项授权确认、驳回1项等待，原权限保留摘要一致；不重放前五项授权。授权脚本补齐已创建角色条件下的只读复核，使dry-run按真实成员关系核对而非误用apply标志；先dry-run再执行本项成功。最新时点见授权日志，不改写13:51的历史五项记录。

## 恢复点

先取得旧SQL请求身份/冻结载荷/服务器回执的精确证据，区分已确认拒绝和不确定提交；不得回放已确认commit。然后从剩余原ID成果继续，每批1～3项，保存—独立回读—发布/运行—计划同步回读。继续完善字段说明和业务错误合同；完整7接口、4页面、R01～R12及子条款不缩小。后续收益取舍见[计划10.3](2026-09-28-agent-capability-efficiency-review.md#103-剩余工作的收益复审与建议调整)。
