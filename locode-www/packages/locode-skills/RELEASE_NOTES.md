# @locode2/skills 1.1.0

状态：已于 2026-08-31 发布，npm `latest` 与 `next` 均指向 `1.1.0`。

## 新增

- `locode-db`：已有元数据字段的生成规则、引用数据、预览/确认写和部分失败恢复指引。
- `locode-api`：metadata code/Desc 响应边界、Swagger 只读字段和二元
  `dict(catalogCode, value)` 的 map/append 用法。
- `locode-page`：四个系统 Picker、表单/搜索 code、列表/详情 Desc、code 保持排序，以及
  对应生成器和验证器规则。
- `locode`：DB → API → Page 跨栈路由和精确 MCP 工具工作流。

## 兼容性

- 仍包含九个 Skill，安装目录和 CLI 保持不变。
- 普通用户/机构 Picker 保持原值类型；`UnitUserPicker` 只在显式配置时生成。
- `topUnit` 不是客户端切换租户的参数；权限过滤属性名统一为 `formula`。
