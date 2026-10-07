# Issue Lite 后端接口与边界

## 数据边界

- 不新建表。
- `f_develop_task_info` 是 Issue 主表：`TASK_ID` 为内部标识，`ISSUE_NO` 为同应用内显示编号；`TASK_OFFICER` 只保存一名负责人；`ISSUE_LABELS` 保存逗号分隔的自由标签。
- `f_develop_task_log` 的 `LOG_TYPE=M` 是 Issue 评论。评论仅支持新增、查询。
- `TASK_STATE`：`O` Open、`C` Closed。`TASK_CLASS`：`B` Bug、`F` 功能、`T` 任务。

迁移脚本为 [`pm_issue_lite_migration_mysql8.sql`](../../sql/pm_issue_lite_migration_mysql8.sql)，适用于 MySQL 8.0+，只包含原表的 `ALTER`、数据回填、序号初始化和索引创建。

## 接口

应用统一前缀为 `/apis`，因此完整接口前缀为 `/apis/pm/issues`。

| 方法 | 路径 | 用途 |
| --- | --- | --- |
| POST | `/pm/issues` | 创建 Issue |
| POST | `/pm/issues/attachment-folder` | 准备当前应用的反馈截图目录 |
| GET | `/pm/issues` | 分页列表，默认 `taskState=O` |
| GET | `/pm/issues/{taskId}` | 详情 |
| PUT | `/pm/issues/{taskId}` | 更新标题、内容、类型、优先级、截止日期、模块和操作方法 |
| PUT | `/pm/issues/{taskId}/state` | 关闭或重开 |
| PUT | `/pm/issues/{taskId}/assignee` | 设置或清空唯一负责人 |
| PUT | `/pm/issues/{taskId}/labels` | 整体替换自由标签 |
| GET / POST | `/pm/issues/{taskId}/comments` | 查询 / 新增评论 |
| GET | `/pm/issues/counts` | Open、Closed、总数 |
| GET | `/pm/issues/label-suggestions` | 当前应用已有标签建议 |

列表必要参数为 `applicationId`；可选 `topUnit` 仅作应用归属校验。支持 `taskState`（传 `all` 不限）、`taskClass`、`taskPriority`、`label`、`assignee`、`reporter`、`issueNo`、`keyword`、`mine` 和标准分页参数。每条列表数据带 `commentCount`。

## 请求示例

创建 Bug：

```json
{
  "applicationId": "demo-app",
  "issueTemplateId": "bug",
  "taskTitle": "保存时出现空白页",
  "taskContent": "## 问题描述\n保存时出现空白页\n\n## 复现步骤\n编辑页面后点击保存\n\n## 期望结果\n页面保存成功\n\n## 实际结果\n页面变为空白",
  "taskClass": "B",
  "taskPriority": "D",
  "moduleId": "page-editor"
}
```

设置负责人：

```json
{ "userCode": "developer01" }
```

设置标签：

```json
{ "labels": ["bug", "need-review"] }
```

关闭 Issue：

```json
{ "taskState": "C" }
```

新增评论：

```json
{ "content": "已定位到渲染器状态同步问题。" }
```

反馈截图上传前，先调用 `POST /apis/pm/issues/attachment-folder?applicationId=demo-app`。`applicationId` 是必填 query 参数，`topUnit` 是可选 query 参数，仅用于校验应用归属；无请求体。成功响应的 `data` 为：

```json
{
  "applicationId": "demo-app",
  "topUnit": "demo-tenant",
  "libraryId": "demo-app",
  "folderPath": "attachments/feedback",
  "folderId": "feedback-folder-id"
}
```

随后使用返回的 `libraryId`、`folderPath`、`applicationId` 调用现有 `POST /apis/file/upload/whole` multipart 上传接口（文件字段为 `file`）；上传服务按文件库确定实际租户，并继续执行原有空间、文件类型及上传权限检查。内容中的截图可使用 `/apis/file/download/preview/{fileId}`。客户端不需要读取文件库列表，也不能复用其他应用的目录结果。

目录路径准备与反馈目录业务由 `DevelopTaskManager` 的 `getFolderByPathNoExistCreate`、`prepareIssueAttachmentFolder` 实现；上传控制器在通过空间与目录写权限校验后调用前者，反馈控制器在校验实际租户成员后调用后者。`FileLibraryManager` 保留通用库/目录 CRUD、权限校验和只读路径查询，不再提供这两个目录准备方法。

## 权限

- 创建标准模板 Issue：应用所属租户的用户即可，无需项目成员或开发权限。服务端先解析应用并校验可选 `topUnit` 归属，再按实际应用租户调用 `SecurityMetadata.assertTenantUser`。
- 准备反馈附件目录：与标准模板创建相同，仅要求当前应用实际租户的用户。服务端在该应用文件库中幂等准备 `attachments/feedback`，只将该反馈子目录设为 `readPower=T`、`writePower=T`。目录准备在事务中锁定应用根目录，重复或并发调用复用同一目录；既有应用缺少 `attachments` 时仅补建默认 `P/T` 父目录，已有父目录、根目录、`static` 及其他目录权限均不改变。不会重新创建缺失或已删除的文件库。
- 反馈截图的读取和上传按最终 `feedback` 目录权限判断，同租户用户（包括开发者）可读、可写，其他租户没有该目录权限；读取不要求父目录具备读权限。该授权不扩大任务详情或其他文件目录的访问权限。
- 项目成员、租户管理员：查看、评论；未加入项目组的普通租户用户提交反馈后不会因此获得任务的读取或修改权限。
- 创建人：在具有任务读取权限的前提下，只能编辑自己创建且仍为 Open 的 Issue。
- 项目开发者、项目经理、租户管理员：编辑任意 Issue，设置负责人/标签，关闭或重开。
- 被分配人必须是当前应用项目组成员；普通租户用户创建时仅可使用标准模板，不能传入负责人或自由标签。标准模板系统标签由服务端添加，空白模板仍限项目开发者、项目经理、租户管理员。
- 不提供硬删除；关闭代替删除。

Issue 和评论的写接口都会写入平台操作日志，模块标识为 `pmIssue`；附件上传沿用文件模块的日志。

普通租户用户的反馈界面可直接提交标准模板，但不应加载任务工作台的 `/capabilities`、`/label-suggestions`、`/counts`、`/stats` 或任务列表：这些读取接口仍要求项目成员或租户管理员。负责人候选来自 `GET /sys/group/{applicationId}`，非空结果只要求同租户用户即可读取，但普通用户创建时仍不能指定负责人；反馈表单应省略负责人、自由标签及提交后的任务详情读取。
