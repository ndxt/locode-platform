# T05/T06 发布后合同回读与副本诊断

v02 采集 exit1 无完整 proof，请求数 unknown；v03 采集 exit1 记录 76/76 GET 完成、HTTP200（68 code0、8 code403），12 条身份认证正文只在内存处理，未保存或哈希。两次真实失败保留，完整 C01 与 DOC/MCP 当前交付仍未验，未作第三轮完整采集。

随后仅对两个原 API 四次 GET 双读完整 DTO，重复稳定；与媒体修订前完整 DTO 比较，各只有 canonical contentType、新描述丢连字符、lastUpdateTime、publishTime 四叶变化。完整执行图、请求参数、fakeData、schemaProps 和编辑器快照均保持。canonical 响应200及实际离线 MCP 转换器有效响应声明 application/json；raw 编辑器快照仍无 contentType 且保留原描述。源码合同只修改 canonical top，活动读取器以其覆盖快照，所以原采集器的影子副本同步断言属于额外 grader 门，不是已证明的平台保存 bug。

实际作者把 canonical requestNo.description 中 AI_TEST_6FB2- 改成 AI_TEST_6FB2 仍是未授权描述漂移，严格仅媒体修订失败不放宽。历史 native 保存/发布成功保持；媒体后 fake、DOC/MCP 全交付、正常业务和整体 API 通过均未验。4 GET 属 I107 独立读取，不加原生模型/工具成本，成本56冻结 I104 不补写；15/12/41/20/7/4 分母和整体通过数不变。本审计不发 HTTP/SQL/native 或公共/源写入。

ROOT 封存：详见 [c01-after-media-canonical-readonly-review.json](c01-after-media-canonical-readonly-review.json)。当前 I107=107（Codex99/人工8），cost56 仍冻结 I104，不回填。下一段真正 ShenBi 仅恢复两 API 的 requestNo.description 连字符，并保留 application/json；每 API 一次保存、一次新鲜预览/确认。随后才处理普通文档 gatewayUrl 缺 applicationId 的通用代码修复及定向测试/部署。C03 前置仍不满足，不生成或消耗流程实例。上一段 1ca073dd0 推送 SSH22 超时/exit128，继续按段提交与一次推送。
