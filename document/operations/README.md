# 运行与维护

统一入口覆盖环境配置、构建/启停、前端代理、镜像部署、SQL工具、运行监控和故障恢复。应用Git/版本发布的业务语义见 [application](../application/README.md)。

| 阅读任务 | 文档 |
| --- | --- |
| 服务与配置 | [架构](Description/architecture.md)、[配置](Description/configuration.md)、[环境与启停](Description/operations.md) |
| 后台镜像/云端部署 | [部署](Description/deployment.md) |
| 济拓首次离线安装与交付准备 | [客户Ubuntu22.04已有Docker版](Description/jituo-ubuntu22-existing-docker.md)、[历史Ubuntu24.04完整包](Description/jituo-offline-installation.md)、[Ubuntu26.04测试机版](Description/jituo-ubuntu26-existing-docker.md)、[交付范围](Description/deployment.md#济拓离线交付) |
| 济拓交付文档归档 | [0.1.67 安装及验证 PDF、HTTPS 说明与运行环境](deliveries/jituo-0.1.67-20261020/README.md)，仅文档，不含安装包 |
| 运行指标、日志与ES排障 | [监控](Description/monitoring.md) |
| 持续验证与候选建设 | [测试](Description/testing.md)、[遗留](backlog.md) |

可执行脚本仍在代码模块：后台scripts、deploy/sql和src/main/resources/db/bootstrap；文档不是运行配置输入。历史部署记录只表示对应制品和验收窗口，不代表当前所有环境。
