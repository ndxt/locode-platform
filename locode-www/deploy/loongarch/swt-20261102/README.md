# 商务厅目标应用运行适配材料

`application-adaptations.json` 记录本轮 70 个 API 和 2 个页面、876 个叶节点的精确运行差异：从最早取得的目标草稿基线，到最终原生发布、独立读回的目标状态。包含运行图和编辑图两个镜像；保留原字段位置、修改前后摘要及 UTF-16 文本差异。不是业务导出包，不含办件记录或凭据。

作用域固定为 `swt_native` / `swtlab`，冻结来源摘要见 JSON。公共模块和文件节点等身份属于本次目标应用，不能直接套用于新应用或云端；在新应用重演时先通过原生导入映射解析实际身份。历史来源 `sourceId` 不作为运行上下文替换。

差异涵盖应用/租户/公共模块上下文、真实附件库及目录、原生与历史办件查询、Oracle 空字符串条件、KEEP/DENSE_RANK、ROWNUM、二进制长度和文件关系 ID。最终查询恢复源 legacy/native 条件，旧工作流只在完整业务库 schema 中只读使用。两个缺失字典与 41 条孤立授权按用户决定排除，不通过补造依赖来掩盖缺口。内嵌编号前缀与来源身份不能根据字符串前缀批量改写；拍卖与空白证签发不在已通过范围。

以下工具只读检查既有目标状态，不自动写入或发布：

```powershell
$env:NODE_EXTRA_CA_CERTS = '受信任实验CA的路径'
node verify-application-adaptations.mjs https://192.168.137.12:8088 '受限目录中的会话Cookie文件'
```

原生补丁已逐项保存、按 draftDigest 发布并独立读回。再次修改时先核对作用域及修改前摘要，通过原生草稿和发布入口操作；遇到不同内容先分析差异，不能覆盖未知编辑。工具离线模式可核对受限目录内的修改前后回执：

```powershell
node verify-application-adaptations.mjs --offline-baselines '受限目录中的final-adaptation-baselines-private.json'
```

结构补充材料另按原生 ER/预览回执保留，禁止把业务 API 差异直接当作数据库迁移执行。JBRSH、SPRYSH 是从真实来源只读取得的模块配置；目标种子配置、来源摘要及回执保存在受限目录。数据库凭据、原 ZIP 和完整运行备份不进入本目录。

`50_oracle_empty_string_view_semantics.sql` 为已执行的三视图 NULL 占位语义修正，仅适用于 MD5 守卫对应的修复前定义。已修复库重跑会明确拒绝；不是幂等建库脚本，也不修改基表记录。完整 Oracle 迁移生成器及其三个覆盖定义位于独立 jsswtspV3 仓库，本目录不复制真实业务数据。
