# B-P：仅发布两个已保存 API

沿用原 SID 与 Max / glm-5.3 / anthropic / medium / thinking ON / subagent OFF；不更换模型或设置。本批仅发布 T05、T06，每批目标数2≤3。原18账本项、原ID、checks、expected及history保持；其他业务目标不写。

已封存前提：两API当前canonical/static通过，contractAudit findings=[]，真实已保存/独立回读及程序closing证据保留；业务runtime/fake尚未验证，属于后验，不是发布先决。T14/T15尚未生成，不据此阻止这两个API，也不声称它们完成。

目标（摘要是原生publication draftDigest，不能替换成完整DTO SHA）：
- T05，fileType api，fileId 1a8ad73070a8256a1e2db285ac8c7737，contentRevision78，digest c61cce6065fc723fd9b534015ca9fb28482ea0a9f755b819ef89d1d5c5d84c8e。
- T06，fileType api，fileId 94b84e417d5f，contentRevision124，digest db7df0303dd2fb65e01f461e78c3d707cc9a3c0d7bb7057bdbe0b66605299c68。

先发现当前真实 artifact_publish 工具/schema（实名 mcp__locode_artifact__publish），不调用旧REST、不编expectedGeneration。确认locode、locode-api当前Skill readiness；已加载且无变化不要循环调用同Skill。

逐个目标执行：
1. 使用真实ID与fileType=api进行一次默认只读预览。它自行读取原生保存内容、验证并复核publication状态。必须核ok、validation、contentRevision及draftDigest；与上列冻结事实漂移则停止该目标并记录，不Edit/resave来造一致。
2. 预览nextAction.kind=confirm_publish时，在已授权范围内原样使用它的真实nextAction.input确认一次，字段是expectedDraftDigest，不是requiredDigest；不手造确认input或复用另一目标的input。若kind=none且当前published、draft/publishedDigest一致，则按实际已发布记录，不再POST。
3. 接收当前工具完整回执。仅ok=true、readback=observed、status=published、hasPublishedVersion=true且draftDigest=publishedDigest=刚审阅摘要可记发布通过。记录真实native ID/revision/digests、writeAttempted及acknowledgment；工具已独立回读状态，不为证明发布重复读取完整草稿。unknown/错误/身份或摘要不符不得重放确认或盲重试，保留真实失败并unfinished checkpoint。

不分配ID、不Write/Edit/Move/新stage/commit；不发布page/flow/ontology，不gateway_run/fake/SQL/业务执行，不改权限。本批发布状态与后续C01文档/角色、runtime/C03门分开，不把发布成功写成全验收通过。工具原生请求确认由ROOT按本批范围处理；权限未完成就等实际回执。

在原账本inspect确认全部18项原意图保留（其他16项不是本批目标），收集两个发布紧凑回执后用原生batch checkpoint收口（reason<200字符，unfinished合法）。30 completed请求/20分钟为上限；20 completed开始收口，25后仅完成必要closing，ROOT27 safeStop；同Skill重复且无新正式进展立即收束，不循环。

ROOT派发门：HEAD 46e32967c09b9aca997353edd6b14d70be98de4a；source C:/Users/codef/.locode/agent-acceptance/local-20261003-143730-6fb2/bp-t05-t06-current-source-version.actual-20261004-01.json SHA 3f264786fefa6adf2ff2a03c3a49fe2d936aab867b71063e616f7435e243a72a（74pins匹配，运行源码08b3dff）；freshidle C:/Users/codef/.locode/agent-acceptance/local-20261003-143730-6fb2/bp-t05-t06-predispatch-fresh-native-idle-ledger-20261004-01.json SHA 39a22cf3ca8d6dda618c4e5ec7e7946432069523848482ae7fbf8695b45de6f8；原SID/18账本精确保持，最后T15 client_abort/error空闲。当前介入I99=99/91Codex+8human。前检查点46e32967c实际push失败SSH22超时，不阻塞本段。仅本两API发布授权，必要工具权限按fresh nextAction.input一次核对，其他业务操作仍禁止。
