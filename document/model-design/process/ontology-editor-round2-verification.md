# 本体论编辑器第二轮交互改造验收记录

日期：2026-09-15。范围：本体论前端、宿主底部 Panel 协议与实现、分组策略合并及引用校验；未部署。

## 实现结果

- 字段、模型校验与评审贡献真实宿主底部标签，共用高度、最大化、还原、关闭和文件切换状态。字段点选直接编辑；清空对象选区显示选择提示。切换面板前提交单元格，正文和历史仍由文件会话唯一管理。
- 新增选择器统一工具栏、画布右键及对象加号；支持搜索、键盘和拖入。新增对象、字段、动作、策略直接形成可撤销草稿；拖线支持关联已有对象和一次创建“对象＋关系”。不推断动作类型、风险或权限操作范围。
- 对象、动作和策略共同呈现，连线区分业务关系及实际引用。动作、权限的零数据状态也保留新增入口；表单保留高级 JSON 入口和未知扩展。
- 改名、删除和粘贴核对模块文件、明确引用、文本命中与重复 ID；取消后的迟到检查不再写入。跨分组诊断依据文件索引、文档和分组标识定位。
- 本机布局兼容旧对象坐标，使用类型与稳定 ID 隔离；画布及侧栏创建、重命名共用防抖保存队列。只读浏览、AI 面板空间策略、ER 原抽屉保持。
- 后端合并增加分组 `policies`，补充 `policies.object` 校验。重复定义保留并报错；没有数据库或接口格式变更。

## 检查结果

| 检查 | 结果 |
| --- | --- |
| 本体论 Vitest | 78 项通过 |
| 插件协议 Vitest | 15 项通过 |
| 宿主底部会话、Console 插件标签、JSON 会话、公共抽屉 | 8 项通过 |
| 宿主 Inspector、AI 空间策略、主面板、布局及 Console 回归 | 42 项通过；8 项既有文件资源用例失败，见下文 |
| ER Vitest | 208 项通过 |
| Gateway Vitest | 194 项通过 |
| Preview App、插件组装、持久化 | 40 项通过 |
| 本体论 Playwright | 9 项通过 |
| 后端 JUnit：草稿合并、写入、设计评审、安全及校验规则 | 25 项通过 |
| 插件边界检查及边界测试 | 通过，5 项边界测试通过 |
| `pnpm type-check`、`pnpm build` | 通过；最后交互修补另通过本体论包构建 |
| 定向 ESLint、`git diff --check` | 通过 |

后续定向检查使用 `--maxWorkers=2` 控制并发，本体论及 Preview 集成测试使用 `--testTimeout=15000`，避免多个构建并行时默认 5 秒超时。后端命令：

```bash
mvn -pl locode-platform-core -am test -DskipTests=false \
  -Dtest=OntologyDraftStoreTest,OntologyDesignReviewTest,OntologyDocumentWriteGuardTest \
  -Dsurefire.failIfNoSpecifiedTests=false
```

另运行 `OntologySecurityTest`、`OntologyNumericSchemaTest`、`OntologySourceScopeTest`、`OntologyUnboundActionTest`、`SemanticGraphValidatorTest`、`CrossArtifactValidatorTest`，16 项全部通过，覆盖安全边界、缺实现警告及校验规则。

ER 测试初始化改为显式将 DOM matchers 注册到当前包的 Vitest；Preview 测试内联 Zustand 和 React Virtual，避免工作区及 vendor 依赖各自加载 React。这两项只调整测试环境，没有改动 ER 业务代码。

Console 的 8 项失败均为文件资源页旧用例依赖示例文件。使用改动前的 Console 源码运行同一组测试，得到完全相同的 8 项失败、14 项通过；本轮没有修改资源面板或移除这些用例。

## 浏览器与视觉

使用 `apps/preview/src/ontology-e2e.tsx` 的隔离内存文档、角色和 AI 会话，不写真实业务数据。

在 1366×768、1920×1080 下检查 light、dark、cursor、webstorm-dark 四种主题，覆盖模型概况、字段编辑、配置弹框、动作待完善、策略配置、只读、ER 字段及 Gateway，产出 64 张截图。截图目录为本机 `/tmp/ontology-round2-visual`，不作为业务资源提交。弹框截图等待进入动画结束后采集。

本机验收入口：`http://127.0.0.1:4173/ontology-e2e.html`。后端兼容代码需要在后续获准发布时随服务一起部署。
