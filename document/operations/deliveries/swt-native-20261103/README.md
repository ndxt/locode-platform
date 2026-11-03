# 2026-11-03 商务厅 ER 清理与查询补丁证据

范围、操作和剩余差异见[修复记录](../../process/swt-native-er-cleanup-20261103.md)。

- `runtime-patch-manifest.json`：固定构建来源、主分支代码、两个新程序摘要、增量包摘要、旧程序备份位置及测试分母。
- `metadata-case-activation-20261103.log`：实际旧程序摘要、备份目录、五项服务状态和新程序摘要。
- `actual-database-connections-20261103.json`：只读 JDBC 实连数据库、schema、表及视图数量。
- `metadata-case-schema-readback-20261103.json`：两张代表性表的元数据/数据库定义，三个文档软删除状态及两个资源映射；没有业务行或凭据。
- `activate-metadata-case-20261103.sh`：指定旧版本到本补丁的保护性更新入口，包含独占锁、摘要检查及程序回退。
- `db-design-cleaned-fixed.png`：删除两个空文档并刷新后，原生 IDE 的文件树、状态图例与剩余 27 项提示。
- `EVIDENCE_SHA256SUMS`：本目录各材料摘要，文件按 LF 保存并禁止 Git 文本转换。

增量程序包仅放受限实验交付目录，不进入 Git。2026-11-02 原验收归档保持独立，不将本次局部复测写成全部业务重新验收。
