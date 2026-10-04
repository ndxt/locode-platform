本批只完成既有 T06/T07 的程序收束，最多两个目标；不是生成、修订、发布或运行业务的一批。

执行前冻结事实（由 ROOT 在发送前用 fresh 原生回读替换所有占位符，任何未替换占位符均禁止执行）：
- 当前源 HEAD：09cfa9efaa1bfc506047d040ff61abac916db5d3；源摘要：0378a68d025232630144c8c0dae1fdd8ac881c3aaf05725d7ccdb6fd414066ea。
- 原会话仍是 session_807780bc-3751-4960-8a42-c8124ebbd9c6；fresh idle 与无在途读写证据：2026-10-04T02:43:06.953Z原SID 18项账本/UI Stop不存在；R6真checkpoint7model7host/currentopen0，native和外部writer0；Max/glm-5.3/zhipu/anthropic/medium/thinkingON/subagentsOFF，服务复用无pull/sync/restart。。
- 当前源/部署/加载证明摘要：当前仅记录提交09cfa9efa已push成功proof4a8e8cc729553a23575778956b41dd1735a225f4d669b1082c57382bda757f19；实际部署代码08b3dff...，74源码逐文件一致digest0378，当前wrapper3ad41307261f2d82d38714a0c2ffbfaafd2ba76232dc10669608c25c65c29b33；真实5build/29readiness/4loaded，原bac3/75d0/ed686证明保留，不称新HEAD构建。。
- fresh 两目标 metadata、完整作者正文/原生回读与身份摘要：真实10GET两轮完整稿proof84829535da275a2887b4697a8aa4441a50ba50c2f0c05ffad804ee4df3a404db：两者原ID/path/module，T06 content113/draft73a19c0928dfbb5ac274067c3b9bc853fc19d19eadbe0e8b600a8806c1f74c53/nativeJSONda8509775d9cdaf474982467c50a4fac0e8a567f870e66fe6b7e4f559ebc9272；T07 content119/draft e267b64f6fd72ec1e9eda1d52e0de72ab4e313cb668bf257071a916ebc24a10b/nativeJSONddee621fb0a2abd7bc97c36ba7a273db783303d2dc73045290994855d65b4b96；当前workspace123/project135/gen0，两者unpublished且各7层stable。既有独立source组合c3affbc022fc9e2d1e3f86f8b8bba82a1aed22607d0b5764aeeeeef78382079d为历史source对照，新鲜业务语义/runtime未通过。T07已知/native执行图node5省略logLevel派生error表示，与作者source JSON不同层，保留旧严格图不完全一致事实，不改expected/图来变绿。。
- 唯一既有原生 ledger 的 fresh 18 项范围、完整 expected/checks/checkRevisions/依赖/需求绑定摘要：封存原18项ledger独立before05696/afterR6 5046/currentfresh，两目标expected/checks/history/requirements/依赖冻结逐值一致：T06 25checks无revision/history0，status=in_progress/reviewed=false；T07 20checks/15checkRevisions/statuscompleted，但最终inspect未执行不能用cache代替。其他16项全部冻结保持；全15/12R/41sub/20cases/7API/4page/11fields/2instances。当前成本42 b8962已封存82=74Codex+8human，旧41原样/历史gaps保留。本批新I83只加一次，不重置计划、需求块或采用actual重采expected。。

两目标的上次封存身份仅用作核验基线，fresh 事实必须先确认；不要把各历史读回时的 projectRevision 当成本批整个工作区版本：
1. T06：原 ID 94b84e417d5f，原路径 /workspace/T06_领用审批详情.api.json，模块 TUU-VzJYL-_uUWQzXXau7A、应用 SC6FB2。上次 contentRevision113/projectRevision126/generation0，unpublished。已有作者 metadata-only 修正及完整25 checks；当前 ledger 仍 in_progress/reviewed=false，缓存 saved/valid/matched/checksPassed 不能冒充本批真实验证。
2. T07：原 ID 50c657d3c412，原路径 /workspace/T07_领用申请提交.api.json，同模块/应用。上次 contentRevision119/projectRevision131/generation0，unpublished。已有20 checks和15条 checkRevisions，原 FIRST commit/全文回读/integrated verify已实证；最终成功后的 inspect 未实执行。本批补完整当前程序收束，保留所有旧失败及有效修订历史。

先通过当前真实 ToolSearch 查明可用工具和参数，并完整加载当前 locode-api Skill。依当前 TodoWrite 合同 inspect 两目标完整约束、冻结 expected、checks、checkRevisions 与历史；独立完整读取这两个原 ID 的原生源/metadata，再核身份与原路径。不能用摘要、截断文本、缓存四 flags、provider 工具执行文字或 ROOT 的历史说明代替实际调用。

对每个目标串行完成当前原生程序链：validate → static test → diff → fresh stage → 本批 fresh stageId 的 FIRST commit → 返回原 ID 的独立完整原生 file_read → TodoWrite verify → 最终 TodoWrite inspect。静态测试严格用 static 模式，不做业务/fake HTTP。diff 即使 changed:false 也只记录实际结果；不得为制造 changed:true 修改正文。fresh stage 必须使用已冻结并核一致的现有作者意图/实际源，不能复用旧 stageId；只提交本批这个精确 stage 一次，记录真实 firstCommit/replayed/published 结果。若返回 uncertain，不重放提交，按工具当前合同只读取原 operation receipt，仍无法确认则 checkpoint 停止。

程序链必须满足同 ID、同模块、同应用、同原路径和完整作者意图保持。完整25/20 checks、全部旧 checkRevisions、冻结 expected、requirementSource、需求/子项绑定、依赖及关注事项/历史完整保留。不得添加、删掉、修订或弱化任何业务谓词，不以读回 actual 重置 expected，不以新的缓存 verifiedAt 冒充已经执行 final inspect。检查失败、身份漂移、源码与冻结 expected 不一致、提交未确认、缺少保存链或工具不可用时，保留原事实并写明确 blocker/unfinished checkpoint，不能为了完成状态改约束或重写正文。

范围硬边界：只允许上述两个原目标的程序工具及 ledger 状态/真实验证证据更新。禁止 Write/Edit 任何业务正文、API图/SQL/script/metadata/fakeData；禁止新 ID、新 API、复制替代目标、Move/Delete/路径修改；禁止改 T10 或其他16项的正文、expected/checks/history/依赖/需求绑定；禁止发布、创建或触发任何流程实例、业务 HTTP、fake POST、SQL/DML/DDL、页面、权限授权或资源设置。保留应用内18个 ledger 目标以及15主目标/12需求/41子项分母。全业务/C01/C03/C04、发布与运行时结果仍 unverified，程序收束不能将整目标或需求总体变 passed。

两项每一步都完成且最终 inspect 实际存在、四 flags 在当前原生验证中通过后，可按真实合同将这两项程序状态 reviewed/completed；这不是全任务完成。最后调用真实 TodoWrite checkpoint，reason 简短列明两项的实际完成链、缺失/阻碍、两项以外保持以及业务仍未验。不要继续下一目标，不执行全局 complete，不把原生 checkpoint 成功当业务通过。

本批观察预算最多30个普通模型完成请求、20分钟；25完成或15分钟开始收束。普通模型/host/compaction分列，工具或写锁在途时先等其真实终结；ROOT 负责 UI Stop，你不得伪造停止或终态。仅使用实际注册原生工具，不模仿 Z.ai analyze_image 等 provider 内容。本批失败可有界保留阻碍，不无限同类重试。
