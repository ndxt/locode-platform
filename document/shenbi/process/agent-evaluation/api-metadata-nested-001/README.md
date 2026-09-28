# API-METADATA-NESTED-001

这是一个独立、无业务写入的真实 Agent 生成用例。需求见 `prompt.md`，输入不依赖原应用。

- `attempt-1.json`：浏览器可见生成代码块，保留原字段和原错误，JSON 格式化保存。
- `attempt-1.evidence.json`：只读 metadata Trace 的 usage、工具、上下文估算、输入/输出
  哈希和 30 项自动结果。只累计 model.turn.completed，缓存独列，缺失留 null。
- `attempt-2.json` / `attempt-2.evidence.json`：相同提示的新会话复测，原两项问题消失，
  但 statusCode 使用数字，现有 canonical 工具要求字符串，26/30，仍不通过。
- `attempt-3.json` / `attempt-3.evidence.json`：原样保留响应容器错误（OpenAPI 对象），
  25/30，不通过；没有将它改成平台数组。
- `interruption-4a.evidence.json`：开发热更新导致的中止，没有完整候选和质量评分；
  被中止轮 usage 未知，不记零，不归因模型/网络。
- `attempt-4.json` / `attempt-4.evidence.json`：构建结束后新会话生成，30/30；现有
  canonical 元数据解析器接受，契约审计无 findings，人工语义检查通过。单次成功，
  没有后台保存或运行验收；额外一次 ToolSearch 和缓存变化使效率结论仍受限。
- `verify.mjs`：固定需求的结构、边界正反例和 fakeData 检查；不推断自然语言、保存或运行成功。
- `verify.test.mjs`：13 项检查器回归，包括响应身份/缺schema不能掩盖字段描述的反例。
  validControl 只用于测试，不是模型生成或业务成果。
- `capture.mjs`：从显式指定的 metadata Trace 汇总证据；拒绝 detail 日志，使用指定输入
  commit 的技能哈希。新证据另记实际校验器源哈希，不将 Git 版本自动等同现场版本。

在仓库根目录运行：

```powershell
node --test document/shenbi/process/agent-evaluation/api-metadata-nested-001/verify.test.mjs
node document/shenbi/process/agent-evaluation/api-metadata-nested-001/verify.mjs document/shenbi/process/agent-evaluation/api-metadata-nested-001/attempt-1.json
```

第二条应返回退出码 1：原生成包含错误效果字段，不把失败样本改成绿灯。
依赖复用 locode-www 的 core 包已安装的 Ajv，无新增依赖。

下一次真实复测必须新建独立会话，提交相同 prompt（不附首轮结果或修复提示），保存未经
修改的新候选并运行所有检查。人工审阅用途/字段含义、未提供字段的行为及授权范围；
记录真实 Trace、模型、思考档位、实际加载技能与全过程调用。单次复测通过不能证明
稳定成功率或成本下降，也不能替代后台回读和业务运行验收。
