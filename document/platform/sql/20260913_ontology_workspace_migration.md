# 本体 workspace 数据调整

2026-09-13 已在开发库执行 `20260913_ontology_workspace_migration.py`。

- 2 份 ontology 草稿分别位于 TestOnt01、P5r46zx8，修改正文的独立分组标识与文件名，补齐合法领域修订字段；ID、模块、workspace 父目录不变。
- 对应 2 份 workspace 的节点类型从 document 调整为 ontology；推进目录内容修订，并让持有旧增量游标的客户端重新取快照。
- 已有发布快照不变，草稿的旧设计/发布批准失效，需重新评审。1 份 ontoCandidate 保持原文档身份。
- 首轮执行后发现正文 Schema 要求保留 baseVersion，已修正脚本并完成修复执行；最终重复预检为 ontologyDocuments=2、updatedRows=0。
- 原始记录及修复前记录保存在执行机器临时目录 locode-workspace-refactor 下的 ontology-workspace-backup-20260913.json、ontology-workspace-baseversion-20260913.json，未提交仓库。连接配置也保存在仓库外。

脚本默认仅预检；显式 --apply 才更新。备份文件要求不存在，防止覆盖。所有更新在同一数据库事务中执行，不重建目录、不重新分配身份。

```text
python document/sql/20260913_ontology_workspace_migration.py --connections <私有连接配置.json> --connection dev --backup <新的私有备份路径.json> [--apply]
```

这是数据调整，无新增 DDL。后端运行程序需要使用本分支编译结果才能处理 ontology 文件类型。
