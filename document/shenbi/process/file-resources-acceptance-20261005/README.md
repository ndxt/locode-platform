# 文件资源真实验收（2026-10-05）

本轮使用本机 `http://127.0.0.1:8080/apis`、MySQL `locotest` 的现有项目 `Uif90ce2`，租户 `Tydmpovh`。用户指定账号 `codefan` 是文件库所有者。所有写入限制在新建的唯一 `file-resource-acceptance-<时间与随机串>` 目录，以及同前缀的根目录测试文件。脚本不启动服务，不创建文件库，不修改原有资源，不修改后台接口。

`real-api.mjs` 使用现有 `testLogin`、文件库查询、目录 CRUD、目录文件列表、整体上传、指定文件 ID 下载/预览、目录 ZIP 下载及文件改名/移动/直接删除接口。登录密码仅在进程内从已授权的账号资料读取，JSON 报告不包含密码或会话 token。`local-context.json` 记录本机项目和非库所有者权限期望，未包含凭据。每个非库所有者的 T/W/U 读写期望必须明确配置；缺失会在资源写入前终止，不能把“成功或 403 都接受”作为通过。

从仓库根目录，在启动负责人确认本地后台及数据库连接正常后执行：

```powershell
node document/shenbi/process/file-resources-acceptance-20261005/real-api.mjs --backend-ready --config document/shenbi/process/file-resources-acceptance-20261005/local-context.json
```

脚本生成 `runs/<runId>.json`，逐项记录实际结果、创建的 ID、内容 SHA-256 和清理结果。默认清理全部本轮数据。如需浏览器继续验收，加 `--keep-fixture`，脚本仅保留主测试目录下的 `ui-fixture`、可修改属性目录及两条同名记录，并将路径和 ID 写入报告。浏览器验收结束后运行：

```powershell
node document/shenbi/process/file-resources-acceptance-20261005/real-api.mjs --backend-ready --config document/shenbi/process/file-resources-acceptance-20261005/local-context.json --cleanup-report document/shenbi/process/file-resources-acceptance-20261005/runs/20261005082300470-5373ee3d.json
```

覆盖项目根目录/子目录列表、目录属性改名、独立读权限 A/G/T/W/U/O/P 和写权限 G/T/W/U/O/P 的保存、六个非库所有者的正常与拒绝访问、读写相互独立、匿名公共文件读取、上传及原始文件名空格、图片预览与下载 SHA-256、同名不同内容两条独立 ID、同内容重复上传复用 ID、ZIP 保留两条内容、指定 ID 改名和同库移动（含根目录）、源/目标目录写权限拒绝、非法目标不改变原文件、单条文件及含子目录的目录直接删除，最后核对原有根资源 ID 均仍存在。文本预览检查短中文 UTF-8、BOM、ASCII、正常 GB18030、中文 CSV 和空文件；非空文本同时验证原始 bytes 哈希与响应声明 charset 解码结果，空文件验证零 bytes 并记录响应头。

后端没有文件版本模型。本机实测同名不同内容创建独立 ID；相同内容、同名、同目录、同库及同文件所有者重复上传复用 ID。前端的“多个版本”仅表示同名记录合并展示。当前项目范围校验由真实前端 host 执行，不能把全局后台多文件库接口误写为“仅支持当前项目”。这部分另由前端合同测试和真实浏览器请求验收。

最终严格矩阵报告为 [20261005090252936-cc07926b.json](runs/20261005090252936-cc07926b.json)：135 项通过，零失败，清理全部成功。短中文 UTF-8、BOM 和中文 CSV 声明 UTF-8，ASCII 声明 ISO-8859-1，正常 GB18030 文本声明 GB18030；全部原始 bytes 哈希及声明字符集解码符合原文。空文件与图片预览也通过。早期 [20261005082555424-52b1ec57.json](runs/20261005082555424-52b1ec57.json) 保留 115 项通过、文本预览 1 项失败的历史。后台负责人随后补齐同版本 Tika 文本模块的编码检测 SPI 依赖，未新增或更改预览 API；本脚本未把该失败改成“预期通过”，新运行实际验证其修复。

六个非库所有者为 UserD/A/B/U/M 与 admin。只读 SQL 完整成员查询及源码确认：admin 同时属于 system 和 Tydmpovh，Tydmpovh 关系时间为 2026-10-02 23:09:52，早于本轮；仅选中 system 会话不代表他不属于文件库租户。T/U 对这批账号均允许；工作组 W 仅 UserD 允许；非库所有者 O/P 均拒绝。早期 [20261005085603684-e10beff3.json](runs/20261005085603684-e10beff3.json) 的 4 个失败源于误把 admin 作为 T/U 非成员的验收配置，失败断言保留，未修改后台 ACL 或身份关系。最终矩阵基于正确关系修正显式期望后复跑。所有已知可登录账号均有 Tydmpovh 成员关系，因此真实 T/U 跨租户拒绝分支本轮未覆盖，不能报告为通过；短而无编码标记的旧编码文本也存在自动检测歧义，不声称任意编码必然无乱码。

较早的报告保留排查过程：首轮脚本 `loginSource` 过长导致登录失败，无资源写入；第二轮在 `TestDB` 发现绝对目录路径的前导 `/` 会被现有后台解析成空目录。该轮显式目录及自动创建的空目录链、文件均已按本轮 ID 清理，恢复三个原有根目录和零根文件。后续 API 脚本使用后台所需的相对目录路径（根目录为 `/`）。`ResourcePanel` 原来已提交相对路径；本次修复的是 host 收到绝对路径时缺少转换的合同缺口，保持原始名称和空格。真实浏览器上传、指定目录 ID 持久化、既有上传操作日志及后台/前端代理下载哈希闭环见 [ui-api-readback.json](ui-api-readback.json)，该证据无需新增后台接口。

浏览器最终状态只读回验共 10 项通过：目录改名及 W/O 权限、同名两条 ID 恢复合并、OO 新目录、指定文件 ID 改名和移动、取消删除后仍存在、原始上传操作日志、8080 与 5173 代理身份和下载哈希均已核对。浏览器点击下载仅说明操作已启动；本轮未取得 IAB 下载事件的本地文件路径，不声称浏览器下载已落盘。内容证据来自实际后台与前端代理响应 bytes 的 SHA-256。

编码依赖修复后，浏览器再次实际打开两条同名记录并显示对应中文内容；独立 [文本预览 API 回读](runs/20261005085603684-e10beff3-preview-readback.json) 共 6 项通过，按两个独立 ID 核验 8080 与 5173 代理的 bytes、哈希及 charset。`preview-api-readback.mjs` 接受新 fixture 报告路径，可复跑同一检查。

所有本轮 API 和浏览器测试数据已清理。早期独立 [cleanup-proof.json](cleanup-proof.json) 共 38 项通过；最终 [cleanup-proof-after-preview.json](cleanup-proof-after-preview.json) 共 48 项通过，逐 ID 确认新一轮目录和文件不存在，项目根精确保留三个原目录、零根文件，无空名目录。清理前先通过真实根目录列表确认唯一 scope 的 ID/名称/库/父节点/创建者，再遍历当前子树、核对受控 ID；每次删除重新核验实际祖先链，目录只在文件和子目录均已清空后删除。缺少证明就保留数据并报告清理失败，不能凭台账路径前缀删除。

报告的 `originalDataMutation: false` 表示本脚本写请求的限定范围，根资源校验证明原 ID 集合仍存在；本轮未为其他资源全部属性和哈希建立全量前后快照，不将该声明当作其他并行数据未变化的独立证明。`ui-api-readback.json` 是清理前实际状态的快照，`ui-api-readback.mjs` 固定使用该次浏览器创建的 ID；如需新一轮复验，先执行 `real-api.mjs --keep-fixture` 建立新数据，再使用新 ID。
