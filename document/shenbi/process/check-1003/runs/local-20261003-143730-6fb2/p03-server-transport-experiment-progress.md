# P03 服务端传输实验实际审查

原运行 `local-20261003-143730-6fb2` 已在原身份下加载一个相关 serializer 改善；作者生成根因仍为 `unknown`，原验收计划未完成。本段没有模型抽验、作者保存、业务发布或新增通过。

真实 T14/T15 保留上下文有两个无回执历史工具调用，原 Anthropic 投影仍发出孤立 `tool_use`。十五次近期 Skill 回执完整，定向恢复已解除，所以不能把它们丢失或 UI 图片400断言为作者根因。新诊断窗口17分18秒；仅包装绑定复核2分54秒，均在各自上限内。

| 实际步骤 | 结果与保留边界 |
| --- | --- |
| v01 | Go门拒绝，未停服务或换模块。PS自动日期转换丢UTC，使新鲜idle被误判相差8小时；原拒绝保留。 |
| v02 | 正确停止22280后替换失败，candidatePID=null。原模块及原tsx/env仅回退一次到25568；失败和回退回执保留。 |
| v03 最后调整 | 私有双文件已证明 `$null` 绑定为空路径；两处改 `[NullString]::Value` 并锁25568实际回退身份。新鲜Go停止25568后，候选成功加载到13972。 |

新PID13972在启动原tsx server前，真实import `core/dist/adapters/anthropicModel.js`，同进程纯投影得到complete pair1、unpaired0、unknown注记1；实际请求factory引用同一模块。候选把不完整历史组改为显式unknown/unobserved/do-not-replay普通文字，保持完整配对与rawhistory，不补失败/成功/未执行回执。候选模块SHA `a696396f57b340a7f769c42d9739c26b8fde977817c049fbb2572f0a4020c0f4`；原模块两个私有备份都是 `9b5fd2bbb0e1feadee3e177bb57ec401e1bd6e68e2d6a6aff0177d9f36bc054d`。

ROOT实际 `http://localhost:3100/health` 为200/ok，8080仍34504；原 `localhost:5173/?id=SC6FB2` 的SID、host、client、316条消息、18项账本和settings与实验前相等。独审离线核回执/hash，并另核当前PID/端口和模块字节。没有reload/goto、src或5173文件修改；未保存内容没有独立逐字冻结比较，不编造字节相等。

**这是 ignored 生成模块的运行时传输实验。** `core/src/adapters/anthropicModel.ts` SHA仍 `047d9f06db6096989ddb5f517acd96840494d0b873e0d109f40c58eef21270f1`。不能说HEAD已交付源码修复，不能把89项源码pins当这个实验加载证据，后续core build也会覆盖实验模块。原五次Skill反馈候选仍prepared/unapplied。

实际相关通道变化允许ROOT新鲜准入后仅做一次T14真实抽验：1目标、最多15完成普通请求或10分钟，12收口/14Stop；连续3次无变化Skill/读取，或首个max_tokens且无作者工具进展即停。它不授权整批失败任务重派，不保证作者恢复；必须有真正ShenBi工具/保存回读/验证和原生收束证据。首次业务提交仍须真正发布T14及可解析办理上下文。

原15目标/12要求/41子检查/20原生例/7API/4页面/11字段/预期2实例分母保持，6/41及11字段存储边界不升级。本实验0新模型Trace，不改旧57成本或delta58/59、不推缺失usage/完整节省；仅未来真实Trace增量采成本。全部真实路径/hash与失败链见配套JSON。
