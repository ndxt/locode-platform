# 文件组织与权限重构执行记录

> 用户已于 2026-09-11 授权：先提交并推送方案文档，再按计划实施开发。
> 分支：`codex/refactor-project-structure`。方案文档提交 `e0fffd5cc` 已通过 SSH 推送。

## 当前进度

- P0：已读取开发库结构与数量，未修改开发库。已连通开发库和专用 test 库，均为 MySQL 8.0.30。
- P1：A/M 权限后端、统一授权快照、类型化单条写入、API 默认归属及清理逻辑已实现；16 项本地测试通过，其中 4 项 DAO 查询亦已在专用 MySQL 验证。开发库尚未执行 DDL/数据修复，前端仍待 P2 对接。
- P2：权限界面合并、完整应用接口清单、接口归属设置及菜单/Agent 占位接口移除已实现。52 项权限插件测试、22 项宿主命令测试、6 项 Agent 菜单测试、11 项 Gateway 转换测试及新增接口清单 DAO 测试通过。内部模块与 workspace 写入仍待后续阶段整体对接。
- P3–P7：未完成，不应部署为完成版本。

## 开发库只读盘点

2026-09-11 的快照：84 个应用、921 个模块、102 条角色权限、139 份应用文档、1219 条页面草稿、2407 条接口草稿、230 条流程定义记录（含不同版本）。

- C 类型模块 256 条，其中 `_files` 60 条、`_flow` 58 条；其余 C 仍需按应用核对，不能简单把剩余记录全部当作唯一通用模块。
- 进一步核对：83 个应用各有一个名称为“通用模块”的 C，1 个应用缺失；其余 C 包括 54 个内部资源模块和 1 个内部元数据模块，应整理类型，不作为第二通用模块。
- `_flow` 下有 218 条流程定义记录，以及 7 条变量、4 条角色、2 条机构、5 条阶段定义；1863 条 API 草稿当前关联 `_files`。
- `f_role_power` 主键确为 `(ROLE_CODE, OPT_API_ID)`，尚无 POWER_TYPE。
- 文档 MODULE_ID 当前非空；两张页面表已允许空，不需要为页面重复执行放宽 DDL。
- 文档尚无 IS_DELETED、CREATOR、CREATE_TIME。
- `f_flow_define.MODULE_ID` 非空，四张流程上下文定义表的 MODULE_ID 参与复合主键；修复需同步检查关联和主键重复。
- 当前文档包括 tableDesign、workspace、testStats、applicationMap、requirement，以及 ontology/ontoCandidate。后两者不属于本次功能开发，但通用文档清单不能无声删除其记录。

连接信息只存储在仓库外的本地临时配置中。若后续 VPN 中断，继续可离线验证的开发；到必须使用真实数据库的阶段暂停并等待网络恢复，不反复重试。

## 验证约定

根 POM 默认 `skipTests=true`，运行测试必须显式添加 `-DskipTests=false`。仅命令退出成功不能证明测试已运行，以 Surefire 测试数量为准。

数据库 DAO 测试默认用隔离 H2；指定 `LOCODE_REFACTOR_TEST_URL/USER/PASSWORD` 时在专用 MySQL `test` 库运行，仅创建会话临时表，不覆盖已有持久表。H2 不能代替 MySQL 迁移验收。

已执行：`RolePowerManagerImplTest` 8 项通过；`RolePowerDaoTest` 4 项在专用 MySQL 8.0.30 临时表通过。其后新增修改继续按阶段验证，不将该结果当作全项目通过。

## 已确认补充

数据范围定义 `F_OPT_DATA_SCOPE.MODULE_ID` 保留业务模块（菜单）归属，与接口一起组织权限体系。workspace 移动不改变这一归属；模块删除检查包含数据范围定义。
