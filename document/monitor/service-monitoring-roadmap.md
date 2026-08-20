# locode 平台服务监控能力研发计划

> 版本：v1.0（初稿）
> 日期：2026-08-13
> 状态：待评审
> 配套文档：[service-monitoring-design.md](./service-monitoring-design.md)（设计方案，含现状盘点、方法论、架构、指标体系）
>
> 人力估算单位：**人日（pd）**，按 1 名后端 + 0.5 名运维/前端协作估算；不含联调与评审缓冲。

---

## 1. 总体路线与里程碑

按"先补指标这条腿、再闭环告警、最后补链路"的节奏，分三阶段递进。一期即交付**可用的基础监控**，不依赖后续阶段。

```mermaid
gantt
  title locode 服务监控研发路线（粗略，单实例部署假设）
  dateFormat  YYYY-MM-DD
  axisFormat  %m-%d

  section 一期 M1 基础指标
  引入 Actuator+Micrometer          :m1a, 2026-08-18, 3d
  Prometheus+Grafana 部署            :m1b, after m1a, 3d
  JVM/CPU/磁盘+健康探针             :m1c, after m1a, 3d
  总览仪表盘+验收                   :m1d, after m1b, 3d

  section 二期 M2 业务与中间件+告警
  复用内部计数器接入                 :m2a, after m1d, 3d
  Hikari/Redis/ES 指标               :m2b, after m2a, 4d
  DDE 业务埋点+业务面板              :m2c, after m2a, 5d
  Agent 注册表+健康聚合              :m2d, after m2a, 4d
  Alertmanager+平台通知              :m2e, after m2c, 4d
  联调验收                           :m2f, after m2e, 3d

  section 三期 M3 链路与高级（按需）
  OpenTelemetry/链路                 :m3a, after m2f, 7d
  租户视角+SLO+主机指标              :m3b, after m3a, 6d
```

| 阶段 | 目标 | 周期 | 人力估算 |
| --- | --- | --- | --- |
| **M1 基础指标** | 开箱即用的 JVM / CPU / 磁盘 / HTTP 指标 + 健康探针 + 总览看板 | 约 2~3 周 | ≈ 12 pd |
| **M2 业务与中间件 + 告警** | USE + RED 全景 + 业务面板（打通 CallApiLog）+ 告警闭环 | 约 3~4 周 | ≈ 23 pd |
| **M3 链路与高级（按需）** | 分布式链路 + 租户视角 + SLO | 按需评估 | ≈ 13 pd |

> 总计一期 + 二期 ≈ **35 pd**（约 7 周），即可达成"可观测三支柱中 Metrics + Logs 两条腿完整、告警闭环"。三期视实际多实例 / 多租户诉求再启动。

---

## 2. 一期 M1：基础指标（开箱即用）

### 目标
用最小成本让平台"**看得见 CPU / 内存 / 磁盘 / JVM / HTTP**"，并具备两进程存活探针。

### 任务拆解

| 编号 | 任务 | 详情 | 依赖 | 产出 | 人日 |
| --- | --- | --- | --- | --- | --- |
| **M1-T1** | 引入 Actuator + Micrometer | 在 `locode-platform-core`（或 background-apis / task-agent 的 pom）添加 `spring-boot-starter-actuator`、`micrometer-registry-prometheus`（版本随 Spring Boot 3.5.x BOM） | — | pom 变更；`/actuator/prometheus` 可访问 | 1 |
| **M1-T2** | 配置 management 端点与安全 | `application.yaml` 配置 `management.endpoints.web.exposure`（health/info/prometheus）；Actuator 置独立 management 端口或纳入鉴权过滤链；最小暴露集 | M1-T1 | 安全的指标端点 | 1 |
| **M1-T3** | 双进程接入 | 确认主进程 + 定时任务进程均暴露指标，以 `job` 标签区分 | M1-T1 | 两 target 均可 scrape | 0.5 |
| **M1-T4** | 健康探针 | 启用 `/actuator/health`（liveness/readiness），作为两进程存活依据；为后续告警提供 up 指标 | M1-T1 | 健康端点 | 1 |
| **M1-T5** | 部署 Prometheus | 单实例 Prometheus，配置 2 个 scrape job（api、task-agent），间隔 15~30s，保留 15~30 天 | M1-T1 | prometheus.yml + 运行实例 | 1.5 |
| **M1-T6** | 部署 Grafana + 导入仪表盘 | 部署 Grafana；导入官方 [JVM SpringBoot3 #22108](https://grafana.com/grafana/dashboards/22108) | M1-T5 | Grafana 运行；JVM 看板可用 | 1.5 |
| **M1-T7** | 平台总览仪表盘 | 自建"总览"看板：两进程存活灯、整体 QPS / 错误率 / P99、CPU / 内存 / 磁盘健康灯 | M1-T6 | 总览 dashboard JSON | 2 |
| **M1-T8** | 基数规范基线 + 验收 | 检查默认标签无高基数项；编写一期验收清单 | M1-T7 | 验收报告 | 2 |
| **M1-T9** | 部署文档 | 编写 `document/monitor/deploy-m1.md`：docker-compose / 配置 / 端口 / 鉴权 | M1-T8 | 部署手册 | 1.5 |

### 一期验收标准
- [ ] 主进程与定时任务进程的 `/actuator/prometheus` 均返回 JVM（堆/非堆/GC/线程/类加载）、CPU、磁盘、HTTP RED 指标。
- [ ] `/actuator/health` 对两进程返回 `UP`。
- [ ] Grafana 可见 JVM 看板（#22108）与自建总览看板，数据连续无断点。
- [ ] Actuator 端点未随业务端口无鉴权公开。
- [ ] 部署文档可复现。

### 一期交付物
- pom 变更、`application.yaml` management 配置
- Prometheus / Grafana 部署脚本（docker-compose）
- 总览仪表盘 dashboard JSON
- `document/monitor/deploy-m1.md`

---

## 3. 二期 M2：业务与中间件 + 告警闭环

### 目标
覆盖 **USE + RED 全景**，把现成内部计数器与 `CallApiLog` 业务统计接入监控，建立**告警 → 平台通知**闭环。

### 任务拆解

| 编号 | 任务 | 详情 | 依赖 | 产出 | 人日 |
| --- | --- | --- | --- | --- | --- |
| **M2-T1** | 接入事务 scope 计数器 | 将 `TransactionScopeMetrics.snapshot()` 的 active/committed/rolledBack 等注册为 Micrometer 指标（`locode_txn_*`） | M1 | 事务指标进 Prometheus | 1 |
| **M2-T2** | 接入连接池快照 | 将 `AbstractDBConnectPools.snapshotPoolStatus()` 各池 active/idle/total/awaiting 注册为带 `pool` 标签的 `Gauge`（`locode_hikari_*`） | M1 | 连接池指标 | 1.5 |
| **M2-T3** | Redis 指标 | Lettuce Micrometer binding（命令延迟 / 连接 / 命中率），覆盖 cache-redis（db3）与 session-redis（db4） | M1 | Redis 指标 | 2 |
| **M2-T4** | ES 指标 | ES 客户端统计 + `_cluster/health`（写入延迟 / 集群状态 / 连接） | M1 | ES 指标 | 1.5 |
| **M2-T5** | 中间件仪表盘 | Druid→**HikariCP** 连接池面板 + Redis 面板 + ES 面板 | M2-T2~T4 | 中间件 dashboard JSON | 2 |
| **M2-T6** | DDE 业务埋点 | 在 `RunOptApiImpl`/`BizOptFlowImpl` 出入口用 `Timer`/`Counter` 记录按 `outcome` 的耗时与错误（**仅低基数标签**），异步、不影响业务 | M1 | `locode_dde_*` 指标 | 3 |
| **M2-T7** | 业务面板（打通 CallApiLog） | 业务看板数据源双轨：Prometheus（实时 RED）+ `CallApiLogManagerImpl` 统计接口（按 API/应用/租户明细）；配置 Grafana 下钻链接到 CallApiLog 查询页 | M2-T6 | 业务 dashboard JSON + 下钻 | 3 |
| **M2-T8** | Agent 注册表 + 健康聚合 | 主应用新建轻量 agent 注册表（地址清单），周期拉取各 agent `/about`，转换为 `locode_agent_*` 指标（pending/running/stale、claim 延迟、僵死作业） | M1 | Agent 监控面板 | 3 |
| **M2-T9** | 录制规则 | 预计算 RED 的 rate / error_ratio / 百分位，降低面板查询压力 | M2-T6 | recording rules | 1 |
| **M2-T10** | 告警规则 | 定义 P0（进程宕机、磁盘 >95%、5xx 洪峰）/ P1（CPU/内存/连接池饱和趋势、GC 异常）规则 | M2-T1~T8 | alerting rules | 2 |
| **M2-T11** | Alertmanager + 平台通知 | 部署 Alertmanager（或 Grafana Alerting）；webhook → 平台 `SystemNotify`/NotificationCenter + 邮件/IM；去重/抑制/恢复 | M2-T10 | 告警闭环 | 2 |
| **M2-T12** | 联调 + 验收 | 模拟故障（停进程、打满连接池、触发 5xx）验证告警端到端；基数 review | M2-T11 | 验收报告 | 1 |

### 二期验收标准
- [ ] HikariCP / Redis / ES / 事务 scope 指标在 Grafana 可见且数值合理。
- [ ] DDE API 实时调用量 / 错误率 / 耗时趋势可见，并可下钻到 `CallApiLog` 明细。
- [ ] Agent 健康面板聚合所有定时任务进程状态。
- [ ] 模拟"进程宕机"与"连接池打满"能触发告警，并通过 `SystemNotify` 送达，恢复时有恢复通知，无告警风暴。
- [ ] 指标标签经基数 review，无 `userId`/`topUnit`/`optApiId` 等高基数标签。

### 二期交付物
- 监控埋点代码（事务/连接池/Redis/ES/DDE/Agent）
- 中间件 / 业务 / Agent / 告警四套 dashboard JSON
- recording rules + alerting rules
- Alertmanager 部署与 webhook 对接
- 二期验收报告

---

## 4. 三期 M3：链路与高级（按需启动）

> 三期在 M1/M2 稳定、且出现"多实例 / 多租户 / 跨进程定位"诉求后再启动；以下为预案，不承诺周期。

| 编号 | 任务 | 详情 | 人日 |
| --- | --- | --- | --- |
| **M3-T1** | 分布式链路 | 在 Micrometer Observation + OpenTelemetry 之上接入链路（导出至 Tempo/Jaeger），或评估 SkyWalking OAP 统一 APM；打通 DDE 节点级 trace | 7 |
| **M3-T2** | 主机指标 | 引入 node_exporter 采集主机 CPU/内存/磁盘/网络（USE 全量，补 JVM 进程视角之外的系统视角） | 1.5 |
| **M3-T3** | 租户级视角 | 基于低基数分桶或 `CallApiLog` 租户统计，提供按租户归因的看板（**不**做高基数标签） | 3 |
| **M3-T4** | SLO / 容量 | 定义可用性 / 延迟 SLO，容量趋势与扩容建议 | 3 |

---

## 5. 依赖与前置条件

| 依赖项 | 说明 | 责任 |
| --- | --- | --- |
| Spring Boot 3.5.9 + Java 17 | Actuator/Micrometer 原生支持，无需升级 | 已满足 |
| Elasticsearch 7.17 | 已在用（CallApiLog/OperationLog）；可选作指标旁路存储 | 已满足 |
| Prometheus + Grafana 部署环境 | 需一台/一组服务器（可同机起步） | 运维 |
| Agent 地址清单 | M2-T8 需要主应用掌握各定时任务 agent 地址（目前缺失） | 后端 + 运维 |
| 告警通知通道 | `SystemNotify` / 邮件 / IM webhook 对接 | 后端 |

---

## 6. 风险与缓解

| 风险 | 缓解 |
| --- | --- |
| 高基数标签撑爆 Prometheus | M1-T8 / M2-T12 强制基数 review；禁止租户/用户/API ID 入标签 |
| 业务埋点影响 DDE 性能 | 异步、轻量、不抛异常；参照 `CallApiLogManagerImpl` 异步队列模式；埋点前后压测对比 |
| Actuator 暴露敏感信息 | 独立 management 端口 + 鉴权；最小暴露集（M1-T2） |
| 新增组件运维负担 | 一期单实例最小部署；提供 docker-compose 与部署手册；逐步纳入平台部署体系 |
| Agent 地址缺失阻塞 M2-T8 | 早期与运维对齐 agent 注册/发现方案；必要时一期先固定配置化地址、二期再做动态发现 |

---

## 7. 落地建议

1. **先跑通一期再做二期**：一期 2~3 周即可让平台具备基础可见性，价值立即兑现，也为二期埋点与告警提供验证环境。
2. **最大化复用**：`TransactionScopeMetrics`、`snapshotPoolStatus()`、`CallApiLog` 统计、Agent `/about` 均为现成资产，二期优先"接出来"而非"重写采集"。
3. **配置即代码**：所有 dashboard / rules / scrape 配置以 JSON/YAML 纳入 `document/monitor/` 版本管理，可复现、可评审。
4. **安全先行**：监控端点与 Grafana 访问的鉴权 / 角色隔离，与平台多租户边界一并设计，避免监控数据泄露跨租户信息。
5. **不锁定链路方案**：三期链路在 OpenTelemetry（可移植、与 Micrometer Observation 同源）与 SkyWalking（一体化、国产开源）之间择期决策，本期不提前承诺。

---

## 8. 关键配置示例（参考）

### 8.1 application.yaml（监控片段）

```yaml
management:
  server:
    port: 8081                       # Actuator 独立端口，与业务端口隔离
  endpoints:
    web:
      exposure:
        include: health,info,prometheus
  endpoint:
    health:
      show-details: when-authorized
  metrics:
    tags:
      application: locode            # 全局低基数标签
    distribution:
      percentiles-histogram:
        http.server.requests: true
```

### 8.2 pom.xml 依赖

```xml
<dependency>
  <groupId>org.springframework.boot</groupId>
  <artifactId>spring-boot-starter-actuator</artifactId>
</dependency>
<dependency>
  <groupId>io.micrometer</groupId>
  <artifactId>micrometer-registry-prometheus</artifactId>
</dependency>
```

### 8.3 Prometheus scrape（节选）

```yaml
scrape_configs:
  - job_name: locode-api
    metrics_path: /actuator/prometheus
    static_configs:
      - targets: ['locode-api-host:8081']
  - job_name: locode-task-agent
    metrics_path: /actuator/prometheus
    static_configs:
      - targets: ['locode-agent-host:8081']
```
