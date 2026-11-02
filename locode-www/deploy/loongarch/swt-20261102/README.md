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

`RealDatabaseFixtureProbe.java` 是已在当前海量业务库执行的临时表探测，密码仅从标准输入读取，不写命令行或证据；使用运行包内同版 pgJDBC 42.6.0 和 Java 17。仅创建当前连接的临时表，不更新应用或历史记录，连接关闭即释放。覆盖批量、排序分页、精确数值、中文/表情、日期、NULL/空串、约束失败后的整批回滚与恢复。输出另列 JDBC 实际 scale 和固定尾零格式是否保留；当前 11 项行为通过，但四位尾零读回未通过。

`RestoreTableCountProbe.java` 同样从标准输入读取密码，以只读连接逐表对比当前完整业务库与本轮独立恢复库；实际 192 表合计 754,534 行一致。不重新散列全部 BLOB 内容，不能把行数一致当作全量字节重验。

## 重复执行五用户只读验收

`stability-readonly.mjs` 固定本轮目标应用、合成办件及三个已发布入口，运行 30 分钟。先通过正常验证码登录取得五个合成账号的会话，以账号名为键保存 `{ "cookie": "..." }` 到受限 JSON，账号名为 swt-admin、swt-window、swt-review-a、swt-review-b、swt-viewer。凭据文件不能放入仓库。无授权角色的两个业务入口应返回 403，字典返回 3 项；其余角色读取本轮合成办件和自己的待办分页，带伪造 userCode 参数不改变当前身份。

```powershell
$env:NODE_EXTRA_CA_CERTS = '受信任实验CA路径'
node stability-readonly.mjs '受限会话JSON路径' '新的证据目录'
```

同步在麒麟记录资源；使用新的输出文件并提前创建受限父目录：

```bash
sudo python3 resource-sample.py /home/rthf/新的受限目录/resources.jsonl
```

完成后将资源日志安全取回，汇总为不含正文的证据：

```powershell
python summarize-stability.py '新的证据目录/requests.jsonl' '资源日志路径' '新的证据目录/resources-summary.json'
```

这是一秒停顿的五用户 API 读查询/鉴权工作负载，访问日志会正常写入。不含持续业务写入、浏览器渲染或 AI 吞吐测试，不推断生产容量。期间不要重启、备份或切换服务；原始请求日志只记录路径、代码、延迟和判断，不保存响应业务正文。详细采样指标的范围与限制会一并写入汇总。
