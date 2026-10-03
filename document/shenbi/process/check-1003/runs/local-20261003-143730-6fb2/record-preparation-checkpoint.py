"""Persist the current preparation checkpoint; does not dispatch platform writes."""
import json
from datetime import datetime, timezone
from pathlib import Path

run = Path(__file__).resolve().parent
path = run / 'run-manifest.json'
manifest = json.loads(path.read_text(encoding='utf-8-sig'))
assert manifest['kind'] == 'local_acceptance_manifest' and not manifest['frozen']
assert not manifest['model']['traceIds'] and not manifest['unknownOperations']
entries = [
    {'id':'I07','initiator':'Codex','kind':'metadata-capacity-repair',
     'action':'F_MODULE_INFO.APPLICATION_ID widened 8 to 32; MODULE_ID remains 32; all 26 module rows/IDs/indexes preserved',
     'evidenceRef':'module-application-capacity-migration-v2.json',
     'rejectedAttemptRef':'module-application-capacity-migration.json'},
    {'id':'I08','initiator':'human','kind':'contract-selection',
     'action':'User selected MODULE_ID 32 and bounded common-module initialization with native existing C identity consumption'},
    {'id':'I09','initiator':'human','kind':'frontend-constraint-change',
     'action':'User requested manual application/tenant/module IDs no longer than 16 characters; source work in progress'},
]
known = {entry['id'] for entry in manifest['interventions']}
manifest['interventions'].extend(entry for entry in entries if entry['id'] not in known)
manifest['batchPolicy']['nextPhase'] = 'A01'
manifest['batchPolicy']['stopReason'] = 'Generic source repair awaiting targeted tests and complete controlled rebuild/restart'
manifest['batchPolicy']['stopInitiator'] = 'Codex maintenance before first model dispatch'
manifest['preparationCheckpointAt'] = datetime.now(timezone.utc).isoformat()
path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')
(run / 'handoff.md').write_text('''# 本机 Agent 效率验收接续点

运行 local-20261003-143730-6fb2；caseId LOCAL-CHECK1003-6fb2；环境 local-mysql-check1003-6fb2。所有 HTTP 访问使用 localhost。

A00 已通过。A01 独立资源已正常创建并回读，尚待源码修复重建后的复核及需求冻结；真正 ShenBi 尚未收到提示，没有模型 Trace 或业务成果。

- 租户 Tydmpovh；应用 SC6FB2；namespace SHENBI_CHECK1003_6FB2；数据前缀 AI_TEST_6FB2。
- 评测模块 TUU-VzJYL-_uUWQzXXau7A；数据服务 KIjh8CsqOwq93LPR6eux4w；空业务 schema shenbi_check_1003_6fb2。
- 既有通用模块 SC6FB2_common 保留真实身份，不重命名。项目 identity gEUWEgMQQgKh1QPeD3Cp8w，generation 0；准备结束工作区 revision 1、v2 nodes 空。
- developer codefan/Up2s66wx；A UserA/Ustk8tk9；B UserB/Uh9je2vz；U UserU/Uywb2kgc。各自独立私有会话复用，不打印令牌，不额外登录。
- 新角色 developer Re37909ddb、applicant Re58681d0f、approver Rb35dc2c04；A/B 已获评测模块 M 权限。业务 API 权限待真实 ID 回读后仅向新角色配置；U 无新授权。

本机 locotest 的 f_module_info.APPLICATION_ID 已从 8 无损扩为 32；MODULE_ID 仍 32。26 行、全部 ID、索引与其他原生列属性保留。证据 module-application-capacity-migration-v2.json；首次执行器 SQL 提取收到明确 1064 后，原身份只读确认零变化，保留 module-application-capacity-migration.json，不重放未知 DDL。

源码正在修复新通用模块固定 32 字符 ID 及所有活动调用读取实际唯一 C 模块身份，并加入前端手工应用/租户/模块 ID <=16 约束。原已确认 backend PID 7060 已停止，源码和定向测试结束后必须 core/reactor install、backend package、pnpm install --frozen-lockfile 全部成功，再由既有受控 local-mysql 启动脚本重启；复核认证、代理、受影响模块和实际构建来源。现有 5173/3100/8890 服务复用，停止或启动前重新核对 PID。

下一步冻结 draft-edit-contract.md（T03 新建/本人 draft 编辑、expectedDraft 三旧值原子并发合同、六服务端字段出现即拒绝、重复动作明确拒绝），保持 15 主目标、12 R、41 子检查、20 原生例、7 API、4 页面、11 字段。准备 batch-01.prompt.md 完整正文，要求 ShenBi 在评测模块创建唯一 task-requirements 计划，绑定真实原生路径，首次仅 B01/T01+T02，30 完成模型请求或 20 分钟有界观察，真实 checkpoint 后停止。

所有业务项目前仍 unverified。无未决 unknown：原长应用 ID 创建失败与空 scope 的 M 权限拒绝均已原身份回读，保留首次失败；资源身份已审计 S01，未重 POST 原失败应用。首次提交前必须 T14 已发布且 T10 已绑定其真实待办页面与支持的业务参数；不先用 API 消耗两条待办。

证据根 C:/Users/codef/.locode/agent-acceptance/local-20261003-143730-6fb2。公司原 stage locode-stage-muo8lcfr-6be95b3e5e3ff 仍 unknown，不重放、不混入本轮通过。原用户两份 task-histories dirty 保留；不自动 commit/push/PR。Codex 只作准备、提示、验证和通用源码修复，业务 JSON/SQL/page/mapping 由真正 ShenBi 生成。
''', encoding='utf-8')
print('A01 checkpoint persisted; zero model dispatches')
