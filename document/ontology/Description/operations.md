# 本体使用与恢复

所属领域：ontology。状态：当前实现与契约。更新日期：2026-10-14。
代码核验：2026-10-14；文档清理基线 `b9177d40d`。

保存只推草稿，不自动技术检查。显式检查后台模块合并草稿及分组修订，评审stage→approve回执绑定reviewId/contentHash/draftRevisions。暂存已成功确认失败时回读/重新校验，只确认已有staged回执，不重复暂存。发布再核定error与warning确认，追加不可变版本并同事务重建最新依赖。

本地修改/作用域变化/服务端正文改写使旧校验批准失效，宿主自动同步最多续检一次，持续冲突重新核对。发布后修改重走保存→检查→评审→发布，设计批准不等于业务授权。

当前Agent/impact取最新published，历史行用于审计。旧对象/动作索引、IdentityMigration、publication-preview/confirmationToken已删，恢复不使用这些旧入口。DDL唯一源 [p10](../../../locode-background-apis/deploy/sql/p10_create_f_ontology.sql)、[依赖身份](../../../locode-background-apis/deploy/sql/p11_alter_f_ontology_dependency_ids.sql)、[简化迁移](../../../locode-background-apis/deploy/sql/20260913_ontology_simplification.sql)；[workspace工具](../../../locode-background-apis/scripts/db/20260913_ontology_workspace_migration.py)显式使用私有连接及备份，不随启动执行。
