继续同一会话、同一冻结运行 local-20261003-143730-6fb2。原始完整输入仍是本会话第一条，SHA256=0a331f5f33afb7162aa778b6181a7e60824cab690c0afbd18952accafb5fd56e；15主目标、12 R、41子检查、20原生例和终态合同不变。本次是独立诊断后的定向恢复，不重发原长输入。

独立GET确认 applicationId=SC6FB2 的工作区revision=1、generation=0，只有准备阶段数据服务tableDesign文件，计划0、本体0；没有保存的需求源。沿用真实评测模块TUU-VzJYL-_uUWQzXXau7A、真实既有C模块SC6FB2_common、数据服务KIjh8CsqOwq93LPR6eux4w。只写此应用范围，不换应用/资源/身份。

本段仅一个辅助目标：由你生成并保存唯一需求计划，原生回读、TodoWrite绑定、checkpoint停止。不要生成T01/T02或读取本体/数据库详细schema。本段不是主成果进展；全部业务验收仍未验。

诊断：先前ToolSearch三次准入失败的下一turn虽修复成功，后来又出现相同schemaIssues。ToolSearch公开参数是query:string，names可选string[]；没有count。每次最多激活8个。请使用精确工具名发现，一次query='requirement plan save and readback'，names列出 mcp__locode_id__generate、mcp__locode_artifact__validate、mcp__locode_artifact__diff、mcp__locode_artifact__stage、mcp__locode_artifact__commit、mcp__locode_file__read、mcp__locode_file_tree__list。确认本机返回schema后直接执行，不继续模糊搜索。

当前embedded原生最短链（以实际返回schema为准）：
1. id generate使用固定run+plan种子的value、length=32，分配一次并保留返回id。
2. 用原生Write将你生成的完整计划写到唯一 /workspace/SHENBI_CHECK1003_6FB2_REQUIREMENTS.md。正文完整保留原冻结输入的需求/41子项语义/15主目标/依赖/合同。只有一个task-requirements JSON围栏，根requirements恰为R01～R12，每行id/criterion/checks；未绑定内容check保留[]，不伪造已通过。若完整正文超过单次输出，分成有限Write/Edit步骤拼完正文后才validate，不能以部分正文通过源门。
3. validate、diff、stage依次使用paths数组，单项是path、同一个fileId、docType:'plan'；不传artifacts/content/localFiles或旧expectedGeneration。stage真实冻结generation；审核真实diff再commit一次，最小参数stageId。
4. 成功须原生commit status=completed、revision非空、committed含原fileId。再用file read {fileId:同ID,fileType:'md'}回读source，核对完整正文和唯一需求块，用file_tree list核对原remoteId/实际路径/修订。原生模块归属以平台回执为准，不为路径猜新的模块身份。
5. TodoWrite.batch登记完整既定业务目标及本辅助计划路径，requirementSource为真实计划路径，并把源路径也放入targets。计划不依赖生成目标；请求updates.status='verify'，计划check使用pointer:''、contains:'```task-requirements'。实际回执才算源verified。需求check不得指向源自身；空check继续unresolved。随后TodoWrite list kind:'requirements'核对实际12 R/41子条件语义与完整目标分母，最后真实checkpoint停止本段。

遇到unknown保存只读原stage/transaction/fileId，不重POST、不换ID。同类失败一次定向修复仍失败立即checkpoint并给准确诊断，不再搜工具空转。此恢复段最多12完成模型请求或7分钟有界观察，仍不是平台硬限。预算前尽早checkpoint。不要把运行存储checkpoint冒充TodoWrite批次checkpoint；不要将文档contains已通过变成业务验收。
