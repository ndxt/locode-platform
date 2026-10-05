# 本地 MySQL 文件资源验收结果

2026-10-05，使用 `codefan` 和用户指定项目 `http://localhost:5173/?id=Uif90ce2` 验收。8080 Java 服务已重新构建并启动，运行 PID 为 `28100`，JDK 17，profile 为 `local-mysql`，业务库为本机 `127.0.0.1:3306/locotest`。服务保持运行。

[`application-local-mysql.yaml`](../../../../locode-background-apis/src/main/resources/application-local-mysql.yaml) 已配置本地库，账号来自 `C:/develop/MySql.md`。密码通过启动环境变量 `LOCODE_LOCAL_MYSQL_PASSWORD` 注入，没有写入仓库或报告。现有会话数据目录继续使用原位置。启动与运行 JAR 证据见 [restart-proof.json](restart-proof.json)。

本轮修正宿主上传路径的接口格式：非根目录提交相对路径，根目录提交 `/`，名称内的空格保持原文；资源界面原来已提交相对路径，此修正覆盖宿主收到绝对路径的情况。真实浏览器上传记录、既有上传操作日志和后续移动回读证明文件落入所选目录，ID 与内容保持。

本轮还修复真实验收发现的中文文本预览 500：core 追加同版本 `tika-parser-text-module:3.2.3`，补齐已有 Tika 编码检测 SPI。未新增后台接口，未修改目录权限逻辑、文件删除机制或文件数据模型。

| 验证                          | 结果                             | 证据                                                                  |
| ----------------------------- | -------------------------------- | --------------------------------------------------------------------- |
| 现行文件资源/控制台 UI 单测   | 84 通过                          | [verification-notes.json](verification-notes.json)                    |
| 宿主命令单测                  | 66 通过                          | [verification-notes.json](verification-notes.json)                    |
| Java 文本预览回归             | 9 通过，无失败、错误或跳过       | [java-test-proof.json](java-test-proof.json)                          |
| 本机 MySQL 真实接口矩阵       | 135 通过，零失败                 | [最终接口报告](runs/20261005090252936-cc07926b.json)                  |
| 浏览器操作→8080/5173 数据回读 | 10 通过                          | [ui-api-readback.json](ui-api-readback.json)                          |
| 修复后逐 ID 文本预览接口回读  | 6 通过                           | [预览接口报告](runs/20261005085603684-e10beff3-preview-readback.json) |
| 修复后浏览器中文预览          | 3 通过，两条同名 ID 显示不同内容 | [ui-preview-retest.json](ui-preview-retest.json)                      |
| 最终测试数据清理              | 48 通过                          | [cleanup-proof-after-preview.json](cleanup-proof-after-preview.json)  |

实际接口覆盖目录列表和属性、独立读写权限、匿名静态文件读取、上传下载与内容哈希、同名文件独立 ID、重复内容去重、目录 ZIP、指定 ID 改名/移动/删除、目录删除及错误请求。浏览器核验右键属性、保存权限与名称、复制路径、新建目录、上传、文件改名和移动、同名组拆分/合并、列表/网格及取消删除。所有测试目录已清理，最后页面显示根目录三项：`static`、`attachments`、`项目文档`。测试写请求限定在本轮数据；没有为全部既有资源建立属性与内容的全量快照。

原八项失败已在 [逐项映射](old-eight-tests.md) 中复核：旧分类和软删除回收站按新要求取消，更多操作菜单改为右键属性，浏览、新建和改名有新合同测试。原“移动资源”用例操作的是目录；当前仅实现同库文件移动，目录移动未提供，不能宣称原八项原样全部修复。

验收边界如下：现有可登录账号均有目标租户成员关系，真实 T/U 非成员拒绝分支尚无账号覆盖；极短且没有编码标记的旧编码文本存在自动识别歧义；内嵌浏览器未返回下载落盘路径，内容完整性由真实后台及前端代理 bytes/哈希验证。前端 scoped lint 检出 HEAD 中已存在的授权命令 `expectedGenerations` 未使用错误，与本轮上传修正无关，未修改该授权模块。类型检查及本轮宿主格式检查通过，详细范围见 [verification-notes.json](verification-notes.json)。工作区其他并行修改未纳入本轮改动。

两次重启均执行 core install、backend package 和前端 frozen install。package 使用 `skipTests`，只作为构建证据；执行过的测试另列于上表。完整复跑方式、权限身份核对与历史失败留证见 [README](README.md)。
