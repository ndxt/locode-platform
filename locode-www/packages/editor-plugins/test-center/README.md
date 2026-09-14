# Test Center Editor Plugin

测试中心插件覆盖 IDE 内置 `debug` activity item，用 VFS 文件树作为测试目标来源，用后端草稿接口保存测试用例。

## Scope

- 左侧 primary panel 展示 `page | mobile | api` 文件。
- workbench view 展示用例列表、JSON 编辑器、执行结果和请求日志。
- 默认接口执行使用 sandbox runner，不写真实后端。
- 显式 `remoteDebug` 模式才会调用 `filesystem.executeFile(fileId, request, { mode: 'debug' })`。
- 页面用例首版提供 DOM step runner 和固定步骤合同，运行容器由测试中心视图托管。

## Draft API

- `GET /ide/test-cases/draft?applicationId=&targetFileId=`
- `POST /ide/test-cases/draft`
- `PUT /ide/test-cases/draft/{caseId}`
- `DELETE /ide/test-cases/draft/{caseId}`
- `POST /ide/test-cases/draft/batch`

后端不可用时，文件列表仍可展示，用例保存和执行区会禁用。

## Statistics persistence

Read the application statistics singleton through `GET /app/document/{applicationId}/testStats`.
Save one target through `PUT /app/document/test-stats/{applicationId}/{targetId}` with the target
statistics as the request body. The server locks and merges the target; clients must not replace the
entire statistics document or store statistics in a business module's table design.
