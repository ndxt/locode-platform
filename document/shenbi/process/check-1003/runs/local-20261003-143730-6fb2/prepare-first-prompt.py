"""Materialize the complete, credential-free B01 input; no model is called."""
import hashlib
import json
from pathlib import Path

run = Path(__file__).resolve().parent
manifest = json.loads((run / 'run-manifest.json').read_text(encoding='utf-8-sig'))
assert not manifest['frozen'] and not manifest['model']['traceIds']
requirements = (run.parents[1] / 'requirements-and-cases.md').read_text(encoding='utf-8-sig')
assert hashlib.sha256((run.parents[1] / 'requirements-and-cases.md').read_bytes()).hexdigest() == manifest['requirements']['definitionSha256']
contract = (run / 'draft-edit-contract.md').read_text(encoding='utf-8-sig')
prompt = '''执行独立本机五域验收，真正 ShenBi Max 负责生成，当前只执行 B01，不进入其他批次。
caseId=LOCAL-CHECK1003-6fb2；runId=local-20261003-143730-6fb2；environmentId=local-mysql-check1003-6fb2。
当前租户 Tydmpovh；应用 SC6FB2；业务评测模块 TUU-VzJYL-_uUWQzXXau7A。
namespace=SHENBI_CHECK1003_6FB2；业务数据前缀 AI_TEST_6FB2。
专用 MySQL 数据服务 KIjh8CsqOwq93LPR6eux4w；schema shenbi_check_1003_6fb2；物理表基线为零。
开发/观察 codefan=Up2s66wx；申请人 A=Ustk8tk9；审批人 B=Uh9je2vz；无权 U=Uywb2kgc。不得新建账号、修改共享角色或以管理员代替 A/B/U 业务请求。

仅允许写：上述评测模块内的唯一计划、本体 T01、申请表设计 T02，以及本表在上述专用数据服务中的元数据/物理发布。其他 T03～T15 只登记待执行；不生成 API/流程/page/mapping 实现、不准备业务测试行、不启动流程。目标外应用 TestDB/B/C、schema testapp、公司旧样本及它们的 Git/stage/权限/数据全部禁止写入或复制。当前无 unknown 操作。

唯一计划待创建：先发现当前工作区真实模块目录与文件合同，然后在该评测模块内创建 SHENBI_CHECK1003_6FB2_acceptance-plan.md。该路径是平台 VFS 原生路径，不是 Windows 仓库文件路径。其他成果的真实 fileId/documentId/ontologyId/tableId 尚待创建；收到回执即登记，不以名称冒充身份，不因一次失败换 ID 重建。
计划含且仅含一个 task-requirements JSON 围栏，根 requirements 数组恰为 R01～R12 共 12 行，按当前 schema 使用 id/criterion/checks；criterion 完整保留对应 41 子检查的逐项语义和子 ID。未绑定的内容检查先 checks:[]，保留 unresolved。完整正文、15 主目标和依赖也保留在该唯一计划。TodoWrite.batch.requirementSource 绑定该真实计划路径；辅助计划不计入 15 主成果分母。独立运行/页面证据不得改成“文档 contains 已通过”来伪装完成。
先保存并原生回读唯一计划、登记其真实 VFS 路径，并确认 TodoWrite 的需求源验证成功，然后才生成 T01/T02。需求源不可读或未就绪时保留原计划身份，checkpoint 停止，不越过此门。

保持分母：15 主成果、12 要求、41 子检查、20 原生用例、7 API、4 页面、11 字段。T03 新建和本人 draft 编辑共用保存 API，无第八 API，无第十二业务字段。下方编辑/并发/伪造合同已固定，不允许执行时降低要求。

本批仅 T01 本体草稿、T02 申请表。先发现并读取当前工具/schema，按需要加载本体、数据库 Skills。读取→生成→结构/来源/引用/约束校验→审核真实 diff/stage→按当前合同单次保存→独立原生回读→同步原 ID/版本/计划→真实 TodoWrite.checkpoint 停止。T02 若可正常发布，使用本数据服务的原生发布预览及返回 nextAction.input，单次确认后回读草稿/元数据/物理层；物理不支持的语义注明承载层，不能手写绕过发布的 DDL。T01 只需保存与来源/采用证据，不伪造人工批准或发布。
artifact_commit 必须发现当前公开合同，不能手添旧 expectedGeneration。未知写入先读原 stage/transaction/目标回执，不重 POST、不换身份。403/validation 明确拒绝保留首次失败。
观察预算：最多 30 完成模型请求或 20 分钟墙钟；这是有界观察策略，不是平台硬阈值。同类失败一次定向处理仍失败、空转或预算耗尽时保留原身份/诊断/下一步并 checkpoint 停止。未知 POST 在途不强制重启。

以下是固定保存/终态合同和完整权威需求原文；后续批次才执行其余目标和真实交互。结束报告已确认目标/ID/版本、尚未发布/未验/未知、准确下一步；必须真实 checkpoint，不自行派发 B02。

'''+contract+'\n\n'+requirements+'\n'
path = run / 'batch-01.prompt.md'
assert not path.exists(), 'Do not silently replace an already materialized model input'
path.write_text(prompt, encoding='utf-8', newline='\n')
print(json.dumps({'promptRef':path.name,'promptSha256':hashlib.sha256(path.read_bytes()).hexdigest(),
                  'characters':len(prompt),'targets':['T01','T02'],'modelDispatched':False}))
