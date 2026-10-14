# 前端开发与扩展

所属领域：frontend。状态：当前开发规则。更新日期与代码核验：2026-10-14。
代码真源：[工程规则](../../../locode-www/AGENTS.md)、[插件 API](../../../locode-www/packages/editor-plugins/api/README.md)。

## 修改路径

| 问题/扩展 | 首查位置 | 联动范围 |
| --- | --- | --- |
| Schema 字段与契约 | schema/types、contracts | engine、Setter、诊断、AI描述、相关 fixture |
| 页渲染或动作 | engine/src | page 合同、preview runtime、运行门户 |
| 保存/历史/文件操作 | editor-core/create-editor、tab-manager、provider | useWorkspaceHost、Files、renderer bridge |
| 布局、命令、插件装配 | editor-ui、editor-plugins/api | 具体插件及preview-plugin-registry |
| 后端草稿同步/冲突 | shell/locode/synced-vfs、draft-link-store | application 版本合同、editor-core adapter |
| Gateway 节点 | schema/contracts/gateway、GatewayCanvas/gateway-document | 四源门禁及 DDE 合同 |
| 国际化 | 拥有文案的 namespace/locales | getter 与展示投影、真实语言切换回归 |

读取顺序是相关包 README → 跨包合同 → 源码和测试。以 actual package.json/lockfile 判定工具版本，以 current types 判定字段；不复制历史文件的行号、包列表或曾经“冻结”的接口声明。

## 接入插件

1. 在具体业务插件声明 manifest 和贡献；协议来自 api，不能自行定义第二份 PluginContext。
2. 通过 activate 注册资源并返回 cleanup；业务 store 与插件实例不能随翻译函数或标签树刷新重建。
3. 可触发操作接 commands，状态读写用稳定服务/accessor；贡献菜单、快捷键复用同一命令。
4. 文件 renderer 声明 fileTypes/matches；使用宿主文档桥保存、dirty 与历史，不另建全局正文缓存。
5. 在 preview registry 和需要的应用入口注册；领域静态检查、运行行为和宿主会话分别验证。

## Review 关注点

优先检查可复现缺陷、权限/身份边界、异步迟到结果、作用域切换、dirty/历史丢失及资源泄漏。反馈定位实际文件与紧凑行范围，说明触发、影响和修复；区分阻断缺陷与可选增强，给出未覆盖场景。大文件拆分应沿职责而不是只按行数，保持现有保存与撤销语义。

## 工作资产位置

算子生成清单与 AI 描述统一位于 [Gateway 合同目录](../../../locode-www/packages/schema/contracts/gateway)，运行 `pnpm dde:operators:manifest` 生成、`pnpm dde:operators:check` 校验。测试输入 PDF 在 [共享 fixtures](../../../locode-www/test/fixtures/documents)，Playwright 与性能报告写测试产物目录或显式 MEMORY_REPORT_PATH。产品/构建/测试不能读取 document 中的机器资产。
