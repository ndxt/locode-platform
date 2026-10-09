# 监控与效率证据复盘

日期：2026-10-09。本轮只重读既有摘要、案例索引、测量结果及少量直接证据，形成后续计划；未运行模型、服务、SQL、浏览器或验收测试，未重新采集旧 Trace。本文不产生新的验收通过、成本增量或运行加载证明。

当前最高收益方向是及时终止无进展生成、按实际工具返回排名缩减上下文，以及用版本绑定的独立验收判断有效进展。已交付的计量、去重、Skills 整理和小对照不重复开发；仍未闭合的真实生成、页面/流程和恢复边界继续保留。

## 1. 基线及计量边界

原 [能力与效率评审](../2026-09-28-agent-capability-efficiency-review.md) 第10.8节及后续记录是当前范围依据，第7节和较早“待执行”段是历史目录。[采集约定](../agent-observation/README.md) 与 [优化范围](../agent-observation/optimization-scope.json) 同时评价执行效率、生成质量；候选优化对象不等于确认根因。

| 样本 | 已有观测 | 可以说明 | 不可以说明 |
| --- | --- | --- | --- |
| 9月23日 TestOnt01 归档 | 35,841事件、25 Trace；2,375工具调用中207失败标记；Edit 274次中75失败；压缩106次 | 编辑、反馈、恢复值得优先审查 | 55.98小时观测跨度不是有效工作时间；工具失败标记不是业务缺陷率；25个run均缺参数身份，不能算准确同参数重复率 |
| 同归档 usage | completed 输入81,996,657、输出1,267,468，cache-read 228,236,608单列 | 对应已观察字段的规模 | 失败、压缩 usage及完整费用未知；不能再加引擎累计量、把缓存当节省或推算账单 |
| VERTICAL-001 | 原15目标、12要求、7 API、4页面及20例；多次监控指导、修复、接续 | 五域样本可暴露跨层合同缺口 | 不是未经辅助的一次成功；不同attempt或新会话不能直接作同条件成本对照 |
| check-1003 frozen cost57 | 912 started / 870 completed / 40 failed / 2 open；completed输入30,411,055、输出446,634、cache-read 86,896,256 | 57项既有快照中已完成普通请求的字段覆盖 | failed/open、cache-creation、压缩和全任务usage缺失；57快照不是当前64 Trace的完整总成本 |
| 后续增量58～64 | 逐个真实新Trace单独留证，旧57冻结 | 新批次的投入与终态 | 不将快照和差量重新封装成“完整总量”，不据局部终态抹历史unknown |

依据：[旧summary](../2026-09-23-TestOnt01-execution-data/summary.json)、[annotations](../2026-09-23-TestOnt01-execution-data/annotations.json)、[VERTICAL说明](../agent-evaluation/vertical-001/README.md)、[cost57](../check-1003/runs/local-20261003-143730-6fb2/cost-summary.json)。cost57中的工具executionAttempts=860、success=826、failed=33、open=1，是工具层事件；requested工具有106个turn报告缺口，backendRoundTrips仍null，不能将这些数量当HTTP往返。

截至既有登记，check-1003为64 Trace，local子项8/41、原生legal-draft 1/20、父项0，11字段仅存储维度通过；公司19/20是独立历史样本边界。原15目标/12要求/41子项/20例/7API/4页/11字段/18账本/预期2实例保持。通过数少说明验收仍未完成，不能由此反推模型有效生产时间或成本效率。本轮没有新Trace、新usage或新通过。

## 2. 最应停止的无收益模式

这些案例能排序投入方向，不能分配全任务耗时占比；各窗口包含的模型、工具、授权、监控活动可能重叠。

| 模式与直接证据 | 已确认事实 | 必要改进/停止条件 |
| --- | --- | --- |
| 大JSON超限后继续整块续写：旧OBS-007；check-1003 T09及R2 | 旧例四次8192输出后，骨架+分段编辑完成保存/回读但语义未验。T09首轮10完成请求、418.102秒、4次max_tokens、作者写0；R2再遇8192且作者写0后停止 | 输出预算须影响生成粒度；首个max_tokens且无作者保存/工具进展即停止扩展，保留同ID恢复点。不能连续重发同一超长JSON，也不能称分段策略已在所有场景奏效 |
| Skill/读取成功却没有业务作者进展：T12-R2、T13/T14/T15 | T12-R2 51完成请求、47 Skill+3参考+1账本读取，988.706秒，作者0；T13为19次locode-page Skill，T14为5次，T15为10次locode Skill，均无业务作者写入 | 成功读取/已在上下文不算成果进展。比较调用参数身份、目标版本、错误及状态变化；连续3次同Skill/读取无变化应及时收束，不换模型/会话绕过身份 |
| 有进展后仍转入循环：P18 T11 module-only | 一次Edit确实保存body.moduleId，outer module仍null；随后13次同参数Skill均alreadyInContext，stage/commit/checkpoint0 | 不能把“曾有Edit”无限延长预算。按当前必要层判断进展，缺归属/发布/回读仍是不完整成果；无相关通用改善不重派 |
| 版本增长、目录写入被当成果推进：VERTICAL-PROGRESS-001 | 13次目录commit、revision1013→1029，成果数仍9 | 进展应绑定原目标的正文/引用/持久化/验收层变化，revision增长和工具成功不单独算进展 |
| 界面故事先于真实参数归因 | 旧图片错误文字、CLIENT_ABORTED、工具成功标签不能证明模型协议根因、VPN故障或业务成功 | 先读真实输入、工具回执、业务码及独立回读；没有依据保存unknown，不能按图片400一概修代码或扩权限 |

直接记录：[T09](../check-1003/runs/local-20261003-143730-6fb2/t09-native-output-limit-failure-review.json)、[T09-R2](../check-1003/runs/local-20261003-143730-6fb2/t09-r2-bounded-output-strategy-failure-review.json)、[T12-R2](../check-1003/runs/local-20261003-143730-6fb2/t12-r2-readonly-loop-and-budget-failure-review.json)、[T13](../check-1003/runs/local-20261003-143730-6fb2/t13-skill-loop-no-author-early-stop-review.json)、[T14](../check-1003/runs/local-20261003-143730-6fb2/t14-skill-loop-no-author-early-stop-review.json)、[T15](../check-1003/runs/local-20261003-143730-6fb2/t15-skill-loop-no-author-early-stop-review.json)、[P18 sealed batch](../check-1003/runs/local-20261003-143730-6fb2/batch-17-p18-t11-module-only-guidance-probe.json)。仅P18已核精确Skill输入`{skill:'locode'}`及全部alreadyInContext；不能把其他同名事件泛化为全库准确同参数重复率。

监控本身也有真实失效。T12-R2超过30完成请求上限21次，达到安全停止阈值后延迟204.247秒；P18在15上限下完成17次，第三次无变化Skill后延迟141.651秒。这不是模型独有问题。后续应让运行时/观察守卫执行硬边界，并记录触发时刻与真正终态；人工晚停不能改写为预算通过。自动session持久化不等于作者TodoWrite.inspect/checkpoint；账本18项存在不等于所有状态、metadata和完整意图不变。

P18“恢复state残留导致循环”的候选已被定向诊断证伪，图片400根因仍unknown，不能再次清状态或原样重派。[P18完整未完成记录](../check-1003/runs/local-20261003-143730-6fb2/p18-current-unfinished-report.json)保留了该结论、真实cost64与旧历史缺口。

## 3. 已证明的改善，按证据层级保留

### 3.1 计量与上下文减量

来源归因已经交付：Max/Pi按实际出站投影计量，Skill入口/参考/普通工具结果/历史/未归因是消息+工具结果父桶的分项，不再加进总量。同modelRequestId的估算与后续usage更新合并。图片、工具参数、压缩后新投影等遗漏有确定性回归；估算和provider usage仍是两类数据。[Max来源交付](../2026-09-28-context-source-measurement.md)、[Pi来源交付](../2026-09-28-pi-context-measurement.md)证明测量链覆盖，不能单凭新增字段宣称节省。

[实际工具返回归因](../2026-09-30-context-tool-result-attribution.md)已在原模型请求中加载：53份结果的快照，前10份占工具结果估算95.93%；stage、Read、file-tree和diff主导。普通工具结果是这个快照的主要输入，应优先投影大返回。它不是长期均值，也不是提供方按工具实测的账单。

| 已收束候选 | 同一证据内的观测 | 正确范围 |
| --- | --- | --- |
| 文件树平铺分页 | 默认返回55,253→11,309字节，79.53%；133节点三页身份完整 | 返回字节及完整性，不是任务token节省 |
| diff有界预览 | 45,943→1,062字节，97.69%；完整变化计数/版本摘要保留 | 单处假设变更的只读返回，不是修改成功或业务质量 |
| 同版本重复读取投影 | 两次新鲜原计划回读相同，47,671→24,633字节，48.327% | 出站只保一份全文，原始审计结果仍保留；不是执行缓存 |
| 发布证明引用已有摘要匹配回执 | 仅已存在正式回执及稳定摘要的目标省去证明发布用的全文重复读 | 编辑、版本漂移或必要正文验收仍须读取；不能以旧回执冒新鲜发布 |

依据：[文件树交付](../2026-09-30-file-tree-context-pagination.md)、[diff机器测量](../agent-evaluation/vertical-001/diff-projection-measure.json)、[读取机器测量](../agent-evaluation/file-read-projection-001/measurement.json)、[发布证明测量](../agent-evaluation/vertical-001/publication-context-measure.json)。不再次全库重写Skills或建设另一套采集框架。

十个Skills入口首轮整理已完成。四份静态场景测量不是四次真实业务实验，baseline不同、场景有重叠，不能求和成为总节省。三个入口正文51,976→28,128字节（45.88%），但实际选择资料的页面预填审计只下降8.67%；CRUD跨域验收下降5.28%，本体交接/映射反增9.61%，是新增必要资料的成本。入口缩短不能代表整个请求缩短或质量提升。依据：[入口场景](../2026-09-28-skill-context-measurement.json)、[领域场景](../2026-09-28-domain-skill-context-measurement.json)、[其余场景](../2026-09-28-remaining-skill-context-measurement.json)、[跨域场景](../2026-09-28-cross-domain-context-measurement.json)。

### 3.2 小规模真实模型对照已经完成

[glm-5.3冻结读取历史对照](../2026-10-01-agent-glm-paired-evaluation.md)和[六请求机器结果](../agent-evaluation/file-read-projection-001/paired-results.json)是已有真实对照，不再列为未执行。固定glm-5.3/medium，普通身份提取、验收判断、未知写入恢复各一对，交替顺序，每分支每场景1请求，不补跑、不执行返回工具。

| 分支 | 门槛 | input | output | cache-read | 请求数 |
| --- | --- | ---: | ---: | ---: | ---: |
| 原始历史 | 2/3 | 16,169 | 4,720 | 31,872 | 3 |
| 重复正文投影 | 3/3 | 459 | 5,874 | 25,088 | 3 |

按本次Anthropic形式usage的input+cache-read归一口径为48,041→25,547（46.82%），含输出52,761→31,421（40.45%）；输出增加24.45%。无缺失usage或传输失败。原始验收答案把15目标误记为5域，失败保留。两分支都未宣称全任务完成、未知写入都应先读原身份。

这支持收束该重复读取候选。缓存热度/顺序影响拆分，六请求不能证明统计显著、完整五域生成成本或账单金额；本夹具工具、返工、干预各0只是没有执行工具。后续只在新增高占用候选或相关合同变化时补一个小对照，不默认扩全模型/引擎矩阵。

### 3.3 完成边界与恢复机制

原评审第10.8节第1项的通用有界批次修复及真实checkpoint抽验已通过，不能因后续新失败倒写“从未实现”。但check-1003缺inspect、作者checkpoint缺失/超限和晚停是独立真实反例，当前端加载、调用合同或守卫变化时仍需受影响回归。

[六类恢复组合](../2026-09-30-agent-recovery-matrix.md)Max/Pi各14项共28/28已通过；[H2隔离语义/MCP跨层](../2026-09-30-agent-database-semantic-acceptance.md)3/3与12/12已通过。它们证明隔离机制的原合同，不能替代固定五域真实恢复、页面/流程或数据库业务语义。原矩阵仅按受影响合同重验，不能默认全部恢复、全部引擎或完整业务重跑。

旧GOOD-001～005提供有用过程：可解析骨架、合法能力降级、逐目标回读、索引反馈和批量保存后分对象核对。它们各自仍缺完整语义、运行或因果质量证据，不提升为整体提效百分比。OBS-018已证renderer OOM且缓解已加载，但分配根因和充分长时回归未确认；OBS-038有修复/加载及确定性回归，历史现场缺口不抹掉。

## 4. 当前成本闭包如何使用

cost57冻结于I108，870个completed普通请求的input/output/cache-read覆盖完整；cache-creation 870项全缺，compaction计数口径与已完成usage覆盖另列，不把“观察小计0”写成费用0。其历史3个非终态/上层缺口、2个ordinary open和1个工具open不因后续新批次空闲而关闭。

实际cost64已按唯一Trace封存：17 completed、2 failed、0 open，17工具成功；完成普通usage为input408,140/output1,477/cache-read2,293,696，cache-creation仍null，3个请求turn报告缺失，failed/fullRunUsage/backendRoundTrips/savingsPercent仍null。sealed batch的pending是封存时状态，后续报告中的真实cost64补证才是成本闭包；不可修改sealed历史或把旧pending当当前未采集。私有cost64文件SHA已与[P18报告引用](../check-1003/runs/local-20261003-143730-6fb2/p18-current-unfinished-report.json)核对为`43be395c34e514f39e899504ddd7213b0fbd097afff2cdada7394ed256bb2afd`。

干预按逻辑动作计一次，human/Codex分开，未知at保留null与recordedAt。旧initiator异构标签、覆盖缺口及当前待归并干预不强行重算成精确历史总量。监控只读验收、部署排障、模型生成、人工业务/界面操作分别记录，不能把模型修复成本藏入“监控工作”或把人工完成计作无辅助生成。

## 5. 后续仅保留必要或收益明确的工作

以下为计划，尚未执行。最新HEAD `69750a6bd`等model catalog修复只是静态线索；本轮没有证明原作者已加载、实际发送正确模型合同或生成改善。不得仅凭代码存在重发失败批次。

| 优先次序 | 最小动作 | 测量/完成门 | 退出或延期条件 |
| --- | --- | --- | --- |
| 1 必须 | 将T12/P18及新真实失败转成最窄无进展/预算反例，核当前运行时与监控守卫归属 | 精确工具参数身份、alreadyInContext、目标版本、状态变化、ordinary完成数；第三次无变化及15/时间上限触发与终态分别可审计；合法轮询、参数变更和真实成果进展反例保留 | 没有可复现通用问题不扩大实现；相同失败无通道改善不再真实派发 |
| 2 必须 | 校验“源码→实际加载→原作者工具合同”链后，才对相关通用修复做一次原session单目标抽验 | 原模型/思考/子代理设置、同目标ID、实际传入指导与工具schema、独立canonical/归属/发布门；最多15完成或10分钟，首个max_tokens无作者进展停止，3次无变化提前收束 | 不更模型/会话绕过身份；无写进展/无明确改善即保留阻碍，不以连续续跑代替诊断 |
| 3 高收益 | 从下一真实新增请求的已有toolResultBreakdown选择一个最大可减返回 | 原参数身份/目标版本、新鲜读取完整性、父子估算守恒、正文投影差量；保留错误/未知/完整计数，写后回读不去重 | 只读测量不再占主输入，或已收束候选没有新证据，则停止；不再次全库Skills整理 |
| 4 必须 | 已有成果独立验收继续推进，监控记录每个目标当前必要层及验收变化 | 原分母不变；生成/保存/发布/fake/权限/运行/页面/流程分别计；draft/version漂移只失效相关层；未知写入按原ID只读协调 | 无正当新写入口不造业务JSON/SQL凑通过；不重放未知发布/终态动作、不追加第三实例 |
| 5 条件性 | 一个候选通过加载和确定性合同后，再做冻结小对照或一次真实修复抽验 | 同模型、任务输入、版本与质量门；普通/恢复用例按实际影响选择；usage原字段、失败覆盖、工具执行、返工、干预、终态分别列 | 质量未通过不报告“通过任务成本节省”；无明确收益收束，不扩多模型/多Agent/worker/新缓存架构 |

新增计量沿现有元数据采集器做增量，不整批重读旧Trace。请求identity采用traceId+modelRequestId，估算更新和provider usage合并；子来源不与父桶重复加总。计时分model/工具/许可等待/人工/维护及可恢复阻碍，重叠不加成总墙钟。对真正遗漏的usage及参数身份只补未来字段，不用算法回填历史。

质量门先于速度门：固定需求覆盖和实际用户任务可完成，才能比较“通过验收的目标投入”。当前真实五域闭环仍未通过；小读取对照已完成、隔离恢复机制已测、静态字节缩减已收束，三者各自保留，不能互相冒充。

## 6. 本轮核证范围

仅从摘要/索引定位OBS-001/007/018/020/021/035/038/039及GOOD案例，未读events.jsonl、detail或整批历史Trace。定向核了读取测量、六请求机器结果、T09/T12/T13/T14/T15/P18封存事实、cost57摘要及cost64引用。本文唯一写入为本文件，不改计划、manifest、账本、业务成果或秘密配置。

| 本轮直接核对的安全文件 | SHA-256 |
| --- | --- |
| 旧summary.json | `82c3e983c99c15af083549a79c364d9c415a8a28709156c843096b7f6b838000` |
| 旧annotations.json | `2baefb8ec8519bd885a05bea598ec438f495c345846d59d82556851d13616c59` |
| file-read-projection-001/measurement.json | `fd54c571f8833cf07551f0a54dcc9ccf54e259da72a694f6b90db83f61c57010` |
| file-read-projection-001/paired-results.json | `d71a68503142e6bb0a668cafa2c574a0804e436e6a3f29275ca4a601678bd8a1` |
| check-1003 frozen cost-summary.json | `c9111542108a31bf9ae0267c1a9fc986808bc027450eb941a6ad220ee20ac8ef` |
| sealed batch-17-p18-t11-module-only-guidance-probe.json | `bf15f6be6fb1449fb8db5877ea36430c32c3b24aba60edf9be215df39488a5f2` |
