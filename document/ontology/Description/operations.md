# 本体使用与恢复

所属领域：ontology。状态：当前实现与契约。更新日期：2026-10-24。

在“校验与发布”中执行“技术检查”并查看统一诊断报告，控制台不再显示重复的“问题”标签。正文检查由 `@shenbi/schema/ontology` 在本地执行，输入为当前文件编辑内容及同模块其他文件的 VFS 保存正文，不调用后端校验或读取 API/流程正文。检查不保存、不自动改写模型；失败或过期不能显示为通过。先保存其他正在编辑的分组，才会进入本轮输入。纯需求设计未绑定实现不告警，inferred 事实和已有实现线索可继续跟踪，不强制补全运行配置。

需要确认接口、节点、流程或需求来源时，主动选择“核对工件关联”。它复用 workspace 本地清单及既有 reader：优先读正文缓存，冷缓存按需加载相关文件，继续沿用原有修订失效和同步通知。清单缺失、身份不唯一、权限不可见或读取失败均为待核实，不能当作已删除；原有关联保持不变。诊断定位后可在右侧属性栏直接编辑对应属性，应用可撤销，保存当前文件后才完成保存。

评审与发布仍针对保存版本。界面要求当前共享正文报告无 error，warning 不需第二次确认。提交时才读取完整原生修订，stage 比较 expectedRevisions 与 expectedDefinition，approve 回执绑定 reviewId、contentHash、draftRevisions。后端独立核对权限、保存内容、修订及评审回执/hash，不重复执行正文规则。暂存成功而确认失败时先回读/重新检查，只确认已有 staged 回执。发布追加不可变版本并同事务重建最新依赖。发布后修改重新保存、检查和评审；设计批准不等于业务授权。

当前 Agent/impact 取最新 published，历史行用于审计。来源明确越权或身份无法证明时拒绝详情读取；不要把无权当作已删除。授权来源失效是 warning，实际复用仍需相应工件存在且通过自己的检查。

从本机备份恢复为新草稿前，先核对原模块和分组是否已存在。本体每模块/分组只有一个模型；文件改名或新 ID 不能规避该约束。已占用时保留原模型及备份，可“打开已有本体”或查看、下载备份，不自动覆盖原稿。不存在时沿用新身份副本恢复；原生归属缺失的无 scope 分组、权限不足、身份矛盾或查询失败会明确拒绝恢复，不能猜测模块。后端仍负责最终权限、唯一性与并发检查。通用恢复的步骤、失败状态和备份含义见 [Workspace 文件同步](../../platform/Description/workspace-file-sync.md)。

DDL 唯一源 [p10](../../../locode-background-apis/deploy/sql/p10_create_f_ontology.sql)、[依赖身份](../../../locode-background-apis/deploy/sql/p11_alter_f_ontology_dependency_ids.sql)、[简化迁移](../../../locode-background-apis/deploy/sql/20260913_ontology_simplification.sql)；[workspace 工具](../../../locode-background-apis/scripts/db/20260913_ontology_workspace_migration.py) 显式使用私有连接及备份，不随启动执行。不要重放已终态业务或改写用户模型来制造验证通过。
