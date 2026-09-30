# 发布前置检查与真实加载反例

第10.8节范围内按实际失败补必要规则。attempt-26新会话保留原15目标/R01～R12，只做创建接口发布、首个页面和原计划同步。19完成轮input150097/output19092/cache-read366784，另有1个未完成轮usage未知；与旧历史attempt-25不是同条件成本对照。

接口及页面写入已独立回读，workspace revision1043；未执行页面交互、其余页面或完整五域终态，均保留未验。模型尝试TodoWrite.checkpoint，被实际加载的旧schema拒绝；随后把结束原因写入objective不能代替检查点。22:18:53监控维护停止，由本次助手操作，不是人类用户暂停或网络故障。不得以UI通用Stopped by user标签替换实际发起方。

Vite原模块URL仍返回旧代码；新URL已读到新代码，但这不证明浏览器运行合同已更新。重新写入相同文件内容后原URL仍旧，需针对实际阻碍刷新服务并依AGENTS执行core reactor install、后台package、冻结依赖安装；包装跳过测试不记测试通过。服务更新后继续核对原URL和实际TodoWrite.checkpoint行为。

本轮另发现确认发布先等待授权，之后才拒绝未读locode/locode-api技能，增加无效授权和模型轮次。运行时改为先检查输入/当前会话技能，缺失直接返回诊断；授权后handler仍再次检查，保留版本冲突、未知写入独立回读及拒绝权限保护。预览仍可只读执行。

定向publication测试16/16、MCP TypeScript构建通过，包括缺失技能零授权零写入、预览可用、非法输入不请求授权、拒绝权限不写入、等待授权期间技能变化仍拒绝。沿用本批既有全工作区及两引擎基础检查，未无理由重跑。

22:30完成core reactor install、后台package及冻结安装，后台PID27604、Vite PID32824。原模块URL新鲜读取已包含TodoWrite检查点、QueryEngine停止分支及文件正文复用。只证明服务返回模块，不替代后续真实行为验收。独立页面回读保留四个原ID：1份已保存静态通过，3份未生成；页面交互仍未验。

22:32:59 attempt-27真实浏览器成功以batch_checkpoint结束：1模型请求、1次TodoWrite，无业务工具派发，无强制续跑；input41699/output234/cache-read0。此次只抽验检查点合同，完整15/12保留机制沿用两引擎确定性与隔离模型验收，未记全任务完成。后端登录和前端API代理均通过独立只读探针。随后attempt-28仅推进原定三个缺失页面。

证据：[Trace](agent-evaluation/vertical-001/attempt-26.evidence.json)、[工作区](agent-evaluation/vertical-001/snapshot-after-attempt-26.json)、[七接口](agent-evaluation/vertical-001/api-after-attempt-26.json)、[四页面](agent-evaluation/vertical-001/pages-after-attempt-26.json)、[模块](agent-evaluation/vertical-001/loaded-modules-after-attempt-26.json)。原业务监控testont01-agent保持PAUSED。下一步是真实已加载合同的检查点抽验及原范围必要能力验收，随后小规模同条件glm-5.3评测。
