# 项目规则：默认使用中文提交信息

## 总则

- 默认使用简体中文编写提交信息，除非用户明确要求英文。
- 保持与 Conventional Commits 兼容，便于工具链与历史审阅。

## 提交格式

- 头部格式：`<type>(<scope>): <summary>`。
- `type` 使用约定的英文关键字：`feat`、`fix`、`docs`、`chore`、`refactor`、`perf`、`style`、`test`、`build`、`ci`、`revert`。
- `scope` 使用包名或模块名（例如：`example-pkg`、`plop`、`repo`）。
- `summary` 使用简体中文、祈使语气，首字不大写，末尾不加句号，建议不超过 72 字符。
- `body` 与 `footer` 使用中文描述动机、影响与关联事项；`BREAKING CHANGE:` 前缀保留英文以兼容工具，但说明文本使用中文。

## 示例

- `feat(example-pkg): 增加 hello 方法返回字符串而非打印`
- `fix(plop): 修复包名清洗导致多余连字符`
- `docs(repo): 补充新包生成流程与注意事项`
- `chore: 忽略 pnpm-lock.yaml 并移除索引`

## 生成约定

- 当助手代为生成或建议提交信息时，默认使用以上中文规范。
- 如用户指定英文或特定格式，按用户要求覆盖本默认规则。
