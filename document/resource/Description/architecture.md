# 数据资源架构

所属领域：resource。当前实现核对：2026-10-14。

`DataService`选择资源连接，`ApplicationResources`记录应用关联R/W；`TableStruct`是同库同表共享结构草稿；`MetaTable/MetaColumn/MetaRelation`保存正式结构与业务配置；应用tableDesign文档保存资源、布局和稳定引用。目录/文件身份由workspace管理，不以模块名或表名代替原生docId/tableId。

TableStructManagerImpl比较共享草稿与已同步元数据，后端生成预览DDL、确认校验指纹、执行目标数据库DDL、记录发布日志并同步正式元数据。设计文件普通保存与物理发布分开，不能把VFS成功当作共享草稿或物理发布。

ER Diff扫描物理库、共享草稿和正式元数据，集中计算状态、eligible与漂移；Schema版本变化使旧扫描失效。资源绑定经现有应用事务创建tableDesign文档和workspace文件节点。元数据行为更新只改生成/引用/字典/规则等业务配置，结构变更走草稿与发布。

资源事务的scope所有权、分段、提交结果及连接池生命周期见 [transactions](transactions.md)。跨资源提交为best-effort，不提供XA或跨HTTP/ES/文件的数据库原子性。
