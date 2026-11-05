# 本体使用与恢复

所属领域：ontology。状态：当前实现与契约。更新日期：2026-11-05。

在“校验与发布”中执行“技术检查”并查看统一诊断报告，控制台不再显示重复的“问题”标签。正文检查由 `@shenbi/schema/ontology` 在本地执行，输入为当前文件编辑内容及同模块其他文件的 VFS 保存正文，不调用后端校验或读取 API/流程正文。检查不保存、不自动改写模型；失败或过期不能显示为通过。先保存其他正在编辑的分组，才会进入本轮输入。纯需求设计未绑定实现不告警，inferred 事实和已有实现线索可继续跟踪，不强制补全运行配置。

需要确认接口、节点、流程或需求来源时，主动选择“核对工件关联”。它复用 workspace 本地清单及既有 reader：优先读正文缓存，冷缓存按需加载相关文件，继续沿用原有修订失效和同步通知。清单缺失、身份不唯一、权限不可见或读取失败均为待核实，不能当作已删除；原有关联保持不变。诊断定位后可在右侧属性栏直接编辑对应属性，应用可撤销，保存当前文件后才完成保存。

评审与发布针对保存版本。评审是用户主动选择的辅助记录：stage 比较 expectedRevisions 与 expectedDefinition，approve 校验 reviewId、contentHash、draftRevisions。正文 error 不阻断辅助评审，发布不要求先检查或批准；未保存、只读、真实权限、原生身份和 generation 不满足仍须先处理。发布追加不可变辅助快照并同事务重建依赖；不代表应用工件已经发布。

Agent 可读取当前未评审草稿生成上下文；已发布发现/impact 读取最新 published。上下文顶层身份由真实应用和模块提供，原生访问权限仍检查；正文角色、策略、敏感和 inferred 标记不作为访问控制。未知关联保留原文，需要实际资源时通过该资源自己的授权入口核对。

下表仅说明各操作的本体部分；本体发布版本与应用 Git 版本是不同概念。

| 操作 | 读取来源 | 本体写入与版本行为 |
| --- | --- | --- |
| 手工发布本体 | `F_APPLICATION_DOCUMENT` 中当前已保存的本体根文档与分组 | 合并正文，向 `F_ONTOLOGY_DEFINE` 追加快照、重建 `F_ONTOLOGY_DEPENDENCY`，同步草稿发布状态；本体 version 递增 |
| Git 保存、应用导出 | 当前采集读取本体文档、正式快照及对应版本依赖；已发布应用版本导出读取固定 Git 包 | 文档按 workspace 路径归档，正式记录与依赖写成 `info_<version>.json`、`dependency_<version>.json`；不改本体数据库内容、不调用发布、不递增本体 version |
| 应用/模块导入 | 归档中的本体文档；正式 info/dependency 仅作来源上下文 | 本体部分只写 `F_APPLICATION_DOCUMENT` 草稿，按目标身份和已验证映射处理；不写正式本体表或依赖索引，不自动发布、不递增本体 version |
| Git 开发/发布版本恢复 | 所选固定版本的本体文档；正式 info/dependency 仅作来源上下文 | 本体部分只恢复文档草稿；不回写 `F_ONTOLOGY_DEFINE`、`F_ONTOLOGY_DEPENDENCY`，不自动发布、不递增本体 version，不能据此宣称正式本体已经恢复 |

完整应用/模块导入仍按各领域合同处理页面、接口、流程、模块等其他业务对象，并非整个导入只写文档表。本体不是必需内容；没有本体文档时不补建本体、不触发发布或正式表/索引写入，正式 info/dependency 也不会代替文档生成草稿。完整项目恢复仍按预览处理目标中不在来源范围内的多余草稿。文件配对与字段合同见[归档格式](../../application/Description/archive-format.md)，导入及恢复的完整操作边界见[工作区与模块交换](../../application/Description/workspace-exchange.md)和[版本操作合同](../../application/Description/operation-contract.md)。

从本机备份恢复为新草稿前，先核对原模块和分组是否已存在。本体每模块/分组只有一个模型；文件改名或新 ID 不能规避该约束。已占用时保留原模型及备份，可“打开已有本体”或查看、下载备份，不自动覆盖原稿。不存在时沿用新身份副本恢复；原生归属缺失的无 scope 分组、权限不足、身份矛盾或查询失败会明确拒绝恢复，不能猜测模块。后端仍负责最终权限、唯一性与并发检查。通用恢复的步骤、失败状态和备份含义见 [Workspace 文件同步](../../platform/Description/workspace-file-sync.md)。

DDL 唯一源 [p10](../../../locode-background-apis/deploy/sql/p10_create_f_ontology.sql)、[依赖身份](../../../locode-background-apis/deploy/sql/p11_alter_f_ontology_dependency_ids.sql)；[workspace 工具](../../../locode-background-apis/scripts/db/20260913_ontology_workspace_migration.py) 显式使用私有连接及备份，不随启动执行。新生成的本体存储 ID 使用 UUID22，现有 varchar(64) 字段无需调整，不运行历史 ID 转换。不要重放已终态业务或改写用户模型来制造验证通过。
