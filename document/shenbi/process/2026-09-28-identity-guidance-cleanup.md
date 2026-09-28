# IDENTITY-2：分配指导统一与遗留错误清理

日期：2026-09-28。继续检查 Skills 时发现，IDENTITY-1 虽已修复离线校验器及主要
身份说明，流程 definition-workflow 仍写固定 12 位，DB offline-workflow 仍把文档
与图节点一起称为短 ID；六个入口/最小 DSL 仍保留 count-only 示例。此前“统一”
不能解释为整个资料库已经无矛盾，本批补齐这些有实际调用风险的遗漏。

## 修改

- 分配参数只在 locode/references/artifact-identity.md 说明，各域入口和条件工作流
  链接该共享资料。保留真实后台身份、普通文档 UUID32、图内节点及元数据身份的区分。
- 按当前 locode-mcp/toolDefinitions.ts 与 toolHandlers.ts 核对：value 必填；length
  默认 22，普通文档显式 32；count 默认 1；结果同时含 id 和 ids。单个使用 value、
  批量使用 value:index 作为哈希输入，所以扩大 count 不能用于重建原单个 ID。
- 保存分配参数及 key-to-ID 映射；扩展范围单独分配，重试复用已存映射，先回读不确定保存。
- 不改 ID 工具、不加参数兜底、不截断已有 ID，也不修改合法的图内随机 ID 生成器。

## 验证与边界

Skills 29/29 通过（包含入口资源可达性、身份及跨文件引用检查），10 项注册/内容检查
通过，342 个生成参考逐文件一致；对旧 count-only、固定 12 位和错误返回分支的定向
搜索无残留。该批只调整资料，无业务 ID 分配或写入；没有新增刻意复述文档的测试，
也不将删改文本量换算为实际 token 收益。真实跨域生成与后台引用验收仍待完成。
