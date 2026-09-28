# 接口契约与说明统一交付记录

关联：[能力与效率实施计划](2026-09-28-agent-capability-efficiency-review.md)，P0-2A。

## 目标和范围

接口参数、返回结构、功能说明及模拟示例以 `extProps.params/requestBody/responses`、`optDesc`、`fakeData` 为真源。生成或编辑接口时维护这些字段；文档及 MCP 描述从它们派生。系统未上线，不为旧工具名或历史快照增加兼容代码，调用方、技能、文档及测试同步改动。

分为两个独立批次：API-META-1 改工具/技能及常规编辑器清空；API-META-2 改应用文档页消费端。前一批通过不能代表整条文档显示链已经切换。

## API-META-1：工具和技能

- 删除 `mcp__locode_swagger__read_api_context/save_api_document` 及对应短名；使用 `mcp__locode_api__read_contract_context/save_contract_metadata`，短名为 `api_read_contract_context/api_save_contract_metadata`。
- 读取返回当前 canonicalMetadata、请求/响应推断、节点来源与未决项。删除重复的完整 OpenAPI 生成/返回；推断只供审核，不自动覆盖真实契约。
- 保存要求 `reviewedMetadata` 至少一个字段。省略保留；数组/对象整体替换；`params/responses: []` 清空集合，`requestBody: null` 删除该字段，`optDesc/fakeData: ""` 清空文本。JSON 模拟数据以文本传递，不反推 schema。
- 读取最新草稿后合并，只 PUT 一次，随后独立 GET 比较完整 extProps 和说明/示例。响应丢失先回读；不能确认时明确不确定写入，不重放提交。后台已同步 workspace 时工具只读取真实节点及 revision，不再次重建 manifest。
- 保存为草稿，不调用正式 `PUT /dde/meta/{id}`，不发布、不执行业务写入来推断输出。未知扩展字段保留；没有专用旧快照迁移/兼容分支。
- API Skill 的最短生成流程包含元数据维护；按需参考改为 `references/api-contract-workflow.md`，删除旧 `swagger-workflow.md`，更新 Web 资源用例和路由。
- 常规编辑器 VFS 以前用 truthy 判断遗漏空字符串，现显式空 `optDesc/fakeData` 可发送；缺省/null 保持既有省略语义。先复现空串失败，再修复并验证四种输入。

## API-META-2：动态文档消费

已将应用文档页从草稿 `extProps.swagger.spec` 切换为正式文档目录与逐项 `/dde/meta/{optApiId}` 动态 ApiDocView，并纯转换为内存中的展示/导出结构。删除草稿枚举、静态快照读取和旧推导告警改写，提供刷新元数据操作；文件树仅用于分组，读取失败时按真实模块分组。

- 有业务路由使用后台gatewayUrl，否则使用runUrl；校验接口ID和所属应用，单项读取失败可见，不缩减正式目录分母。
- 参数投影保留后端支持的约束，正文/响应schema完整深拷贝；不根据fakeData推断结构，不填造200、object或JSON媒体类型。缺媒体类型时仍展示已声明schema/example并提示缺失。
- 展示optDesc、真实参数、请求体和响应、独立桩数据及后台合同警告。根据schema临时生成的示例明确标注，不写回元数据。
- T/M/S非HTTP类型保留目录分母，不显示HTTP操作、不计为读取失败。内存结构只服务展示与导出，缺失合同时不承诺完整OpenAPI符合性。

这里的“正式目录”不等同于已经证明发布：当前 `getAppDoc` 筛选正常、未删除的正式记录，没有独立检查 publish_time。UI 应准确表述来源与缺失，不用 403、空目录或草稿保存证明发布状态。完整发布语义/鉴权边界审计另列待办，不在本批顺带改变。

## 验证进度

| 检查 | 当前结果 |
| --- | --- |
| 后端既有元数据/文档/MCP/草稿持久化/发布回归（8类） | 46/46 通过，JUnit 实际执行 |
| 编辑器 workspace-sync-recovery | 34/34 通过，含新4种文本输入场景 |
| MCP 新合同、部分写入与全包回归 | 275通过/1跳过/0失败，包类型检查通过 |
| Skills 发布/引用及 Web 资源测试 | 包15/15、Web 7/7通过；契约page113/gateway99/flow30与内容校验通过 |
| vendor 类型、浏览器边界、构建/导出 | 全工作区check/build、browser、构建后exports通过；根测试735项721通过/14项既有Web UI失败，详见来源归因交付记录 |
| 应用文档页转换与读取链 | 2文件19/19通过，applications类型检查通过；含当前元数据刷新、归属/失败、完整分母、路由选择、缺失合同、schema/example/fakeData展示与导出 |

后端命令需显式 `-DskipTests=false`，父 POM 默认跳过测试。第一次命令只构建成功，第二次因 Maven 继承 JDK8 未执行用例；将该进程 JAVA_HOME 指向已安装 JDK17 后实际运行46项通过。前两次不算测试通过。

API-META-2使用纯转换及UI模拟测试，尚未进行真实后台联调。API-META-1已以8fd906941推送，来源归因与广域验证见e1847d53d；API-META-2由本批独立提交。

本轮不操作样本业务、不重启服务、不批量迁移旧数据。不宣称已加载到运行服务、真实模型 token 下降或业务端到端验收完成。
