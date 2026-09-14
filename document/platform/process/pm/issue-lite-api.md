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
  "taskTitle": "保存时出现空白页",
  "taskContent": "复现步骤和截图说明（Markdown）",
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

## 权限

- 项目成员：查看、创建、评论。
- 创建人：只能编辑自己创建且仍为 Open 的 Issue。
- 项目开发者、项目经理、租户管理员：编辑任意 Issue，设置负责人/标签，关闭或重开。
- 被分配人必须是当前应用项目组成员；普通成员创建时不能传入负责人或标签。
- 不提供硬删除；关闭代替删除。

所有写接口都会写入平台操作日志，模块标识为 `pmIssue`。
