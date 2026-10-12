# F02 Word/PDF 材料读取证据（2026-10-13）

已通过实际 3100 的 `POST /api/agent/attachments/extract-text` 读取仓库指定 Word 与 PDF，并用现有生产 `NodeResearchSourceService` 在独立内存 scope 中完成来源回执、哈希和分页回读。两个文件的分页拼接结果均与 HTTP 提取文本逐字一致。本证据只覆盖材料提取层；没有进行需求生成、规范/竞品检索、Browser 附件绑定或 UserD 宿主会话验证，F02 整体仍未通过。

观测时间为北京时间 2026-10-13 01:36:15～01:36:17，源码基线 `e646bd1357746929974a38cfe419875881bf340d`。3100 当前 PID 22736，入口为本仓库 `src/server.ts`/tsx，进程启动于 2026-10-12 11:49:54，早于本轮同步。该进程的确切已载入模块哈希无法由进程信息恢复，因此没有声称 3100 已部署当前全部代码。记录当前源码与 built 包文件 SHA，实际 HTTP 文本与当前生产提取/分页代码结果一致；完整范围见 [observations.json](observations.json)。未重启服务、未读取认证或模型凭据、未写业务记录。

| 材料 | 输入字节 | HTTP 结果 | 提取字符（UTF-16） | 内存分页回读 | 可定位范围 |
| --- | ---: | --- | ---: | --- | --- |
| `document/model-design/test-case-doc/oil-warehouse-mag.docx` | 18,042 | 200 / extracted=true | 3,269 | 1 个分片，全文一致 | 47 个按空行划分的提取文本块；无 Word 物理页、OOXML 段落 ID |
| `document/frontpage/Description/低代码引擎技术白皮书.pdf` | 11,370,302 | 200 / extracted=true | 102,534 | 26 个分片，每片≤4,000 字符，全文一致 | 提取器输出页标记 1～220，顺序及总页数一致；页 1～3 无提取文字 |

PDF 页标记是生产 `pdf-parse` 2.4.5 自身 `getText()` 输出，位置文件按它在每页文字后追加标记的现有代码记录正文区间；没有使用第二个提取器或 OCR。页 1～3 只有标记，不能据此认为这些页的图像内容已经读取。HTTP 接口只返回 `text/extracted/error`，不返回结构化页或段落对象。Word 的“文本块”只是提取结果的空行边界，不代表原始文档段落 ID。实际区间与摘录见两个 `*.positions.json`；例如 Word 文本块 3 的范围 `[25,173)` 为系统概述，PDF 页 5 的范围 `[125,433)` 包含目录文字与提取器分隔符。

来源哈希使用生产服务算法：提取文本先将 CRLF 转为 LF，再以 UTF-8 编码计算 SHA-256，前缀 `sha256:`。文件 SHA 是原始字节 SHA；HTTP 响应 SHA 是原始 JSON 响应字节 SHA；HTTP 文本 SHA 是未调整的 `result.text` 的 UTF-8 SHA。本次两份文本无需 CRLF 调整，因此 HTTP 文本 SHA 与来源 SHA 的摘要相同。分页 offset 为 JavaScript UTF-16 字符位置，右端不包含；请求 limit 为 20,000，实际受可信 host budget 4,000 限制。完整回执、游标、分片 SHA 和拼接 SHA 均保存在 observations。

| 材料 | 输入 SHA-256 | 来源 contentHash |
| --- | --- | --- |
| Word | `1e87bd3f9bd36184b7b0735f296a60cd1b93929e99689153af9489df4f1b0406` | `sha256:54ca56d76f893c60829ed67a8462aee3641a1c227d725f7e8014cc3f42dc318b` |
| PDF | `15e2e9da04b165e952ab9eaec8f431d684d1ecfe8133be187812bb4fa18a5990` | `sha256:3696a5fd560faa26a8c46e28ce83d29540d771df1136602cc4e82060046a9770` |

失败边界也已观察：坏 PDF 与坏 DOCX 在真实 HTTP 端点返回 200、`extracted=false` 和错误信息；源服务拒绝导入，错误码 `RESEARCH_EXTRACTION_FAILED`。空 txt 在 HTTP 层返回 200、`extracted=true`、空文本，而源服务进一步拒绝导入，错误码 `RESEARCH_EXTRACTION_EMPTY`，因此不能只依据 HTTP 200 或 extracted 字段认定材料可用。缺少 name 的真实请求返回 400。两份真实材料分别用本地生产分页代码验证旧 hash、损坏 cursor、超范围 cursor，全部明确拒绝；这些错误结果属于独立内存 scope 的代码级验证，不代表已完成宿主会话边界验收。

可复跑脚本 [observe.mjs](observe.mjs) 只把指定文件字节发送到实际纯提取端点，再导入生产 `researchSources.ts`；没有实现新的文档提取器。脚本默认不提供 storage，所产生的 research sourceId/receipt 只在独立进程内存中有效，不能供浏览器会话继续读取。复跑命令：

```powershell
cd D:\projects\centit\locode-platform\locode-www\vendor\claude-lib
pnpm exec node --import tsx D:/projects/centit/locode-platform/document/shenbi/process/agent-improve/field/f02-material-read-20261013/observe.mjs
pnpm exec vitest run test/locode-research-sources.test.ts
```

现有专项测试实际执行 33/33 通过，结果见 [verification.json](verification.json)。`*.http-response.json` 保存未经改写的 HTTP 响应；`*.http-text.txt` 保存原始文本；`*.paginated.txt` 保存生产分页拼接文本；`*.positions.json` 保存定位与空页覆盖，以上均为可复核证据文件。
