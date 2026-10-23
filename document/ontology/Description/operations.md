# 本体使用与恢复

所属领域：ontology。状态：当前实现与契约。更新日期：2026-10-21。

在“校验与发布”中检查和查看统一诊断报告，控制台不再显示重复的“问题”标签。检查使用当前文件编辑内容及其他文件保存版本。检查不保存、不自动改写模型；失败或过期不能显示为通过。先保存其他正在编辑的分组，才会进入本轮输入。未实现动作、inferred 事实和需求来源变化可继续跟踪，不强制补全运行配置。

评审与发布仍针对保存版本。stage→approve 回执绑定 reviewId、contentHash、draftRevisions，发布核对有效评审并阻断 error；warning 不需第二次确认。暂存成功而确认失败时先回读/重新检查，只确认已有 staged 回执。发布追加不可变版本并同事务重建最新依赖。发布后修改重新保存、检查和评审；设计批准不等于业务授权。

当前 Agent/impact 取最新 published，历史行用于审计。来源明确越权或身份无法证明时拒绝详情读取；不要把无权当作已删除。授权来源失效是 warning，实际复用仍需相应工件存在且通过自己的检查。

DDL 唯一源 [p10](../../../locode-background-apis/deploy/sql/p10_create_f_ontology.sql)、[依赖身份](../../../locode-background-apis/deploy/sql/p11_alter_f_ontology_dependency_ids.sql)、[简化迁移](../../../locode-background-apis/deploy/sql/20260913_ontology_simplification.sql)；[workspace 工具](../../../locode-background-apis/scripts/db/20260913_ontology_workspace_migration.py) 显式使用私有连接及备份，不随启动执行。不要重放已终态业务或改写用户模型来制造验证通过。
