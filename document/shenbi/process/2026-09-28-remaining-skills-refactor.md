# SKILLS-3：菜单、主题、移动端和 React 入口整理

日期：2026-09-28。基线：`12190714d`。本批延续未上线系统的简化要求，不增加兼容入口，不修改真实业务成果。

## 结果与规则归属

10 个技能入口均已完成首轮按需路由整理。这只代表入口整理完成，跨域语义配方、真实模型评测及生成质量验收仍未完成。

| 技能 | 入口保留的约束 | 条件资料与核对 |
| --- | --- | --- |
| menu | ModuleInfo 在线权威、真实页面 ID、独立角色授权、未知写入先回读、在线/离线验证边界 | 复用 menu-contract、menu-patterns、checklist 与 validation-rules；去掉离线 component 的旧约定例外 |
| page-theme | 默认视觉门禁、行为不变、删除确认、父对话框 footer、嵌套事件、Card 当前契约 | 场景规则归到既有 scenario；letter spacing 0、Timeline 默认场景补入既有原则和组件映射，未删除规则 |
| mobile | 手机布局、真实 ID、原状态所有者、按打开初始化、环境验证边界 | 原入口详细规则分到 runtime/list/form/overlay/page-input/route-workflow；保留单滚动区、加载状态、单控件 Form.Item、路由结果及缓存父页刷新；PC 转换复用既有两份参考 |
| react-page | JSON 默认、TSX 准入、宿主能力、source/content 分工、宿主注入、状态与授权边界 | runtime-bridge、page-input、project-modules、external-assets、live-workflow 与真实 TSX 示例按需读取；小修改不加载示例或外部资源规则 |

修复 React 旧入口内部矛盾：前文要求 `content` 保存页面元数据，后文却禁止传 `content`。以 artifactService 的实际校验和保存代码为准：TSX 在 `source`，可选 JSON `content` 保存元数据、params 和原生 paramsSchema。宿主不支持 TSX 时不能靠重启解决。

完整代码示例作为 `references/examples/basic.page.tsx` 发布，已通过真实 Web 资源列举与读取。没有为扩展名增加生产兼容分支。

## 上下文测量

可复现输入：[场景清单](2026-09-28-remaining-skill-context-scenarios.json)；逐资源路径、字节、码点、完整基线 SHA 和当前技能 digest：[测量结果](2026-09-28-remaining-skill-context-measurement.json)。

口径：LF、去入口 frontmatter、trim、每个场景资源只计一次。下面任务包含选定的必要参考和组件链接的 usage，未把搬移出去的正文当作凭空消失。移动端场景是已读取页面的限定修复，不能外推成完整 CRUD 生成。

| 场景 | 原字节 | 新字节 | 减少 |
| --- | ---: | ---: | ---: |
| 在线菜单变更 | 18,442 | 14,042 | 23.86% |
| 列表页面视觉调整 | 56,837 | 53,289 | 6.24% |
| 移动列表布局修复 | 88,059 | 80,659 | 8.40% |
| 移动表单控件绑定修复 | 80,575 | 72,561 | 9.95% |
| React 现有小修改并保存 | 21,086 | 16,297 | 22.71% |
| React 新建带输入表单 | 21,086 | 20,080 | 4.77% |
| React 现有多模块外部资产页面 | 21,086 | 18,682 | 11.40% |

四个入口正文各减少 62.45%–78.09%，明显高于实际路径降幅。新建 React 表单仍读取完整示例，不能只用入口压缩比例夸大收益。测量排除工具 schema、宿主包装、历史、模型调用；这些不是 token/费用或质量改善的证据。

## 验证

- Skills 全包 18/18；入口资源检查由 6 个技能扩到全部 10 个，补入新条件资料。
- Web 资源 7/7；新增移动端、React 参考及 `.tsx` 示例的真实 HTTP 列举/读取，内容与唯一源逐字一致。
- `skills:check`、技能内容校验通过；342 个生成参考逐文件一致。
- 未重启服务、未发布 npm 包、未执行真实业务改写。以上是代码与分发验证，真实任务 token/生成质量待前向评测。
