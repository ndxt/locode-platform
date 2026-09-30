# 六类恢复组合验收与限流截止时间

本批按批准第3项优先使用隔离夹具，不对原业务写入故障数据。Max/Pi分别执行14项组合场景，28/28通过，完整15目标和R01～R12的持久账本不缩减。证据、脚本和明确排除项见[恢复矩阵](agent-evaluation/recovery-matrix.md)及[机器结果](agent-evaluation/recovery-001/results.json)。

原生HTTP客户端此前丢失Retry-After，账本只看文本识别429；message=busy时误判普通读失败。本批保留httpStatus/retryAfterMs，采用max(既有有界指数退避,服务端延迟)记录下次可读时间，不阻塞睡眠。重建runtime仍尊重截止时间，明确暂停终止provider重试等待。HTTP delta/date/zero/invalid/negative五项边界通过，既有调度五项本次定向运行通过；core与MCP编译通过。

未新增缓存、worker、生产故障开关或业务恢复分支。未知写入按原身份独立回读，不分配新ID或重放；已提交、未提交、读取未知分别保留matched/mismatch/unknown。上游版本/身份/读取失败仅使相关后继失效，原证据留档，无关目标保持完成。摘要与账本分离，完整意图由TodoWrite.inspect按需获取。

下一小批为固定五域能力和数据库/跨域语义；四页面、映射、流程双终态及R01～R12仍未全部验证。本矩阵不是固定任务成功或整体token收益；glm-5.3同条件评测在其后进行。
