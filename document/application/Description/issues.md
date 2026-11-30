# 项目问题与反馈接口

## 数据边界

- 不新建表。
- `f_develop_task_info` 是 Issue 主表：`TASK_ID` 为内部标识，`TASK_OFFICER` 只保存一名负责人。
- `f_develop_task_log` 的 `LOG_TYPE=I` 保存 Issue 元数据，包括同应用内显示编号、自由标签、创建及最后修改时间；这些字段在接口返回时补齐，不增加主表列。`LOG_TYPE=M` 是 Issue 评论，评论仅支持新增、查询。
- `TASK_STATE`：`O` Open、`C` Closed。`TASK_CLASS`：`B` Bug、`F` 功能、`T` 任务。

现行实现复用任务、日志和流水号表；反馈列表与保存不另建专用数据表。

## 接口

应用统一前缀为 `/apis`，因此完整接口前缀为 `/apis/pm/issues`。

| 方法       | 路径                                    | 用途                                                   |
| ---------- | --------------------------------------- | ------------------------------------------------------ |
| POST       | `/pm/issues`                            | 创建 Issue                                             |
| POST       | `/pm/issues/attachment-folder`          | 准备当前应用的反馈截图目录                             |
| GET        | `/pm/issues`                            | 分页列表，默认 `taskState=O`                           |
| GET        | `/pm/issues/feedback`                   | 当前登录用户创建的问题列表，默认只查询未关闭问题       |
| GET        | `/pm/issues/feedback/{taskId}`          | 当前登录用户创建的问题详情                             |
| PUT        | `/pm/issues/feedback/{taskId}`          | 修改本人创建、未关闭且未分配负责人的问题               |
| DELETE     | `/pm/issues/feedback/{taskId}`          | 删除本人创建、未关闭且未分配负责人的问题               |
| GET / POST | `/pm/issues/feedback/{taskId}/comments` | 查询 / 新增本人反馈的评论                              |
| GET        | `/pm/issues/{taskId}`                   | 详情                                                   |
| PUT        | `/pm/issues/{taskId}`                   | 更新标题、内容、类型、优先级、截止日期、模块和操作方法 |
| PUT        | `/pm/issues/{taskId}/state`             | 关闭或重开                                             |
| PUT        | `/pm/issues/{taskId}/assignee`          | 设置或清空唯一负责人                                   |
| PUT        | `/pm/issues/{taskId}/labels`            | 整体替换自由标签                                       |
| GET / POST | `/pm/issues/{taskId}/comments`          | 查询 / 新增评论                                        |
| GET        | `/pm/issues/counts`                     | Open、Closed、总数                                     |
| GET        | `/pm/issues/label-suggestions`          | 当前应用已有标签建议                                   |

列表必要参数为 `applicationId`；可选 `topUnit` 仅作应用归属校验。支持 `taskState`（传 `all` 不限）、`taskClass`、`taskPriority`、`label`、`assignee`、`reporter`、`issueNo`、`keyword`、`mine` 和标准分页参数。每条列表数据带 `commentCount`。

列表候选查询必须显式绑定应用实际租户和应用编号。动态条件解析器仅返回动态筛选参数，不能直接将该参数集合用于包含固定租户、应用条件的 SQL；否则计数正确但列表为空。候选查询保留标准数据库列名，交由数据库工具统一转换字段名称，避免手工 camelCase 别名再次转换后丢失任务 ID 等字段。任务工作台列表与本人反馈列表共用此查询及元数据补齐逻辑。

本人反馈入口同样必须传 `applicationId`，可选 `topUnit` 只校验应用实际租户。列表支持 `includeClosed`（默认 `false`）和标准分页参数，按创建时间倒序返回；`includeClosed=true` 查询所有状态。创建人始终取当前登录会话，不能通过请求参数扩大查询范围。本人详情、修改、删除和评论也同时校验租户、应用和创建人。

本人反馈修改使用 `IssueFeedbackUpdateRequest`，只接受 `taskTitle`、`taskContent`、`taskPriority` 和 `deadlineTime` 四个可写字段。服务端保留原类型、正文模板标记、标签、负责人、创建人、状态、范围和问题编号；条件更新再次核验本人、Open 和未分配，避免页面打开后问题已分配或关闭仍被修改。本人修改和新增评论在实际租户、应用、创建人范围内锁定任务主行后读取元数据，避免覆盖并发的关闭或标签更新。查看与评论不受是否分配或关闭限制，仍只允许当前用户自己的反馈。评论查询使用标准分页参数，新增请求为 `{ "content": "Markdown 评论正文" }`，作者取当前会话，并沿用任务评论与审计记录。

问题编号沿用现有 `f_opt_flow_no_info` 和 `f_opt_flow_no_pool` 表。编号池最小序号查询已统一为现行表名，不创建 `F_OPTFLOWNOPOOL` 或 `F_OPTFLOWNOINFO` 别名表。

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

目录路径准备与反馈目录业务由 `DevelopTaskManager` 的 `getFolderByPathNoExistCreate`、`prepareIssueAttachmentFolder` 实现；上传控制器在通过空间与目录写权限校验后调用前者，反馈控制器在校验实际租户成员后调用后者。`FileLibraryManager` 负责库生命周期与访问，`FileFolderManager` 负责通用目录CRUD、目录权限和只读路径查询；两者不承担这两个反馈目录准备方法。

## 权限

- 创建标准模板 Issue：应用所属租户的用户即可，无需项目成员或开发权限。服务端先解析应用并校验可选 `topUnit` 归属，再按实际应用租户调用 `SecurityMetadata.assertTenantUser`。
- 准备反馈附件目录：与标准模板创建相同，仅要求当前应用实际租户的用户。服务端在该应用文件库中幂等准备 `attachments/feedback`，只将该反馈子目录设为 `readPower=T`、`writePower=T`。目录准备在事务中锁定应用根目录，重复或并发调用复用同一目录；既有应用缺少 `attachments` 时仅补建默认 `P/T` 父目录，已有父目录、根目录、`static` 及其他目录权限均不改变。不会重新创建缺失或已删除的文件库。
- 反馈截图的读取和上传按最终 `feedback` 目录权限判断，同租户用户（包括开发者）可读、可写，其他租户没有该目录权限；读取不要求父目录具备读权限。该授权不扩大任务详情或其他文件目录的访问权限。
- 当前应用实际租户的已登录用户：通过 `/feedback` 入口查看自己创建的问题列表和详情，无需项目成员或开发权限；不能查看其他人的反馈。
- 创建人通过本人反馈入口可修改自己仍为 Open 且未分配的问题，以及查看和新增自己反馈的评论。评论可用于已分配或已关闭的问题，不能通过这些入口访问他人反馈或修改负责人、标签、类型和状态。
- 项目成员、租户管理员：保留任务工作台的查看、评论权限。本人反馈入口不扩大普通租户用户对其他任务的读取或修改权限。
- 创建人：在具有任务读取权限的前提下，只能编辑自己创建且仍为 Open 的 Issue。
- 当前项目的 `manager`、`member` 和租户管理员：编辑任意 Issue，设置标签，关闭或重开，使用自由标签和空白模板。
- 当前项目的 `manager`、`member` 均可分配或清空负责人；租户管理员保留分配权限。被分配人必须是当前应用项目组成员；其他项目成员及没有加入当前项目的租户管理员均不能被指定。创建时指定负责人和单独修改负责人使用同一成员校验。非项目成员的普通租户用户创建时仅可使用标准模板，不能传入负责人或自由标签；标准模板系统标签由服务端添加。
- 本人反馈入口允许删除自己创建且状态为 Open、负责人为空的问题，后台条件删除再次核验当前状态，防止查询后问题被分配仍被删除。删除清理该问题及其问题日志，平台操作审计保留；不删除已上传的附件。已关闭、已分配和他人创建的问题不可删除。

Issue 和评论的写接口都会写入平台操作日志，模块标识为 `pmIssue`；附件上传沿用文件模块的日志。

普通租户用户的反馈界面使用 `/feedback` 系列接口展示本人列表，上方“反馈问题”按钮打开标准缺陷模板；保存后返回列表并刷新。默认只显示未关闭问题，“显示全部状态”开关查询所有状态。未分配且未关闭的问题提供“修改”和“删除”，修改保持原反馈类型及正文模板；其他问题提供“查看”，点击问题标题也可进入详情。详情展示任务评论并允许当前用户发表评论。反馈界面不能修改负责人、标签或状态，也不加载任务工作台的 `/capabilities`、`/label-suggestions`、`/counts`、`/stats` 或通用任务列表，这些读取接口仍要求项目成员或租户管理员。

反馈对话框、列表、详情、修改、评论、页面状态和业务文案统一由 `locode-www/packages/editor-plugins/issues` 任务模块维护，通过轻量 `@shenbi/editor-plugin-issues/feedback` 入口提供给宿主。反馈附件目录的准备与范围校验也由任务模块的 API 维护。应用默认框架仅保留菜单调用和当前应用、用户、页面资源、实际文件上传及持久化的宿主适配，不再维护另一套反馈页面。反馈详情沿用任务的正文卡片、信息栏和评论布局，按后台分页读取全部评论，编辑表单复用任务编辑器；运行时入口不加载完整 IDE 工作台或编辑器模块。

IDE 任务详情按 `canAssign` 展示负责人选择器，项目的 `manager`、`member` 可直接分配或清空负责人，无需进入任务全文编辑。候选范围与后台一致，包含当前项目全部成员；任务列表的负责人、创建人筛选也使用完整成员列表。全文编辑、标签和关闭任务仍由相应能力字段控制。编辑标题或正文时，负责人没有变化则不发起负责人修改请求。

缺陷模板的章节检查作为填写建议：章节为空或被删除时显示警告，不阻止保存，也不要求再次确认。用户不知道预期结果时可以留空或删除该章节，标题仍是必填项。后台不将模板章节完整性作为创建权限或保存条件。
