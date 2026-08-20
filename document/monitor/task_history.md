# worktree 的使用方法

claude --worktree feature-monitor

/merge 或者 finish this feature

git worktree remove .claude/worktrees/feature-monitor
git branch -D worktree-feature-monitor

# 平台监控能力开发
## 目的
当前项目locode低代码AI agent 研发平台 （参见 document/ai-prompt/model-design/architecture.md） 
现在平台缺少 服务监控（CPU/内存/磁盘 等等）能力，请在网络上检索类似的产品的服务监控能力，给本项目提供一份服务监控能力设计方案和研发计划。
方案和计划以markdown的格式保存在 document/monitor 目录中。

## 背景与材料
平台的相关信息可以阅读：
1. 平台的架构 document/ai-prompt/model-design/architecture.md
2. 平台的目标与前景 document/ai-prompt/model-design/locode-platform-analysis.md

现在平台只有一个运行日志记录 ，日志记录在Elastic Search中：
locode-platform-core/src/main/java/net/locode/platform/dde/service/impl/CallApiLogManagerImpl.java


