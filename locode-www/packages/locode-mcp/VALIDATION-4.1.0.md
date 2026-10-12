# Locode MCP 4.1.0 / Skills 4.1.0 发布包验收

同事已将 `@locode2/mcp@4.1.0` 与 `@locode2/skills@4.1.0` 发布到 npm。2026-10-12
回读官方 registry 确认两个包的 `latest` 与 `next` 均为 `4.1.0`。本记录覆盖本地候选与
实际发布 tarball 的对比、隔离安装及发布包本身的回归；发布状态只表示 npm 包完成验收，
不表示宿主客户端已升级或 B10 已完成。

## 本地候选证据

Skills tarball 与 MCP tarball 在仓库内忽略目录 `tmp/locode-release-4.1.0/pnpm-pack/`，由
标准 `pnpm pack` 生成。最初的 registry 连接错误已恢复，标准打包、离线安装和候选验收均已完成。

| Tarball                    |  字节数 | SHA-1                                      | SHA-256                                                            | npm integrity                                                                                     |
| -------------------------- | ------: | ------------------------------------------ | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| `locode2-skills-4.1.0.tgz` |  585568 | `3c7baf125f95272aac32a0ecbbbef6217b8ff205` | `515eafc85b430851afb9ecbf1eeded03a74fae1b3e3beb81b1cc8bc2c231be00` | `sha512-0H6FkrZ2hiLE7NBWunAhhTFi7kPdvdoU+XroLfZyKFFiaTjQOiNCF0CtRD19y7VvpfS9gQG3Zvrcb9cY3GTKYA==` |
| `locode2-mcp-4.1.0.tgz`    | 3456793 | `a519ac14bc46ed72c34ab05fada07ee596b928ba` | `6205035a18003e07f645fb77c85c6f25ddbbfb6265678d38f4e805492229ed2d` | `sha512-75qUG9sO0GFne20wyizCv8ZiWqrwmN6Tv/F+9CsAUu6WZXQ0lB8q/hLvBzAEhssf+gg9LB3424CDnl6q4uAkzQ==` |

两份本地 tarball 在仓库外新建空目录中离线安装。安装后的 MCP package.json 使用精确依赖
`@locode2/skills: 4.1.0`，不含 `workspace:`。综合候选验收通过：MCP/Skills 均为 4.1.0；
11 个规范 Skill 的内容摘要与原生安装摘要一致；160 KB API 工件的真实 stdio Validate、
Diff、Stage、Commit 等 Workspace V2 场景通过；自动发布请求数为 0。安装后的 CLI built
stdio 回归也通过。

## 检查结果

| 检查                          | 结果                                                       |
| ----------------------------- | ---------------------------------------------------------- |
| Skills 内容校验               | 11 个 Skill，bundle 4.1.0，通过                            |
| Skills 测试                   | 79/79 通过                                                 |
| MCP 类型检查                  | 通过                                                       |
| MCP package 测试              | 14/14 通过                                                 |
| MCP built stdio               | 2/2 通过                                                   |
| 仓库外安装 tarball 综合验收   | 1/1 通过，MCP/Skills 均为 4.1.0                            |
| 仓库外安装 CLI built stdio    | 2/2 通过                                                   |
| Preview MCP 配置向导          | 35/35 通过；覆盖 candidate 禁用与 published 4.1.0 版本门禁 |
| Prettier / `git diff --check` | 通过                                                       |
| 共享 MCP 完整套件             | 833 项；832 通过、1 项因 Windows 符号链接权限跳过、0 失败  |

## 官方 registry 发布包验证

通过官方 registry 下载 tarball，随后在仓库外空目录以本地 tarball 精确安装；验证期间
不执行 `npm publish`、不改 dist-tag，也不读取或输出认证令牌。

| 包                      | tarball 字节数 | npm shasum                                 | npm integrity                                                                                     |
| ----------------------- | -------------: | ------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| `@locode2/mcp@4.1.0`    |        3456891 | `7a3548c1dddadbd5c6f78f42d3140c5b0e8278b7` | `sha512-PGzY3S9GOuhfnT0xh7Tusd9vckFweBPonXzvb7l4BjwhRdsYYE20PEEICuyCgumW8rUf2lR7WugU4pPB1NOYLA==` |
| `@locode2/skills@4.1.0` |         585574 | `c4a709c27aad819662877d6c1205d72c95ac922b` | `sha512-fBQPBHxHe5FXOa3qDICkZ+81h6OTVOAB8mvUDCXgtb30IO+CaB+pDB/oUMJqHBlD143K8Bn+Zcmz++C8UgyyMw==` |

MCP 包含 9 个文件，Skills 包含 729 个文件。官方 MCP CLI 构建文件与本地 `pnpm pack`
候选逐字节相同；Skills 的 11 个规范 Skill 摘要与仓库源一致。其余少量包文件差异是
换行规范化、`package.json` 开发依赖键顺序及许可证文件换行差异，不改变运行依赖或发布
代码；官方 MCP 精确依赖 Skills `4.1.0`。

实际发布 tarball 在外部安装目录通过候选综合测试 1/1，内置 CLI stdio 回归 2/2。综合
测试覆盖 11 个规范 Skills 与原生安装摘要、大文件 Workspace V2 Validate/Diff/Stage/
Commit、显式发布预览和提交回读，并确认自动发布请求为 0、没有 Bubble persona。

## 公司环境与 Browser/stdio 实际配对

Codex 本机 MCP 配置现指向 `npx --yes @locode2/mcp@4.1.0 serve`，其既有认证环境未变且
没有新签发令牌。使用官方 registry 的 4.1.0 CLI 和现有授权环境运行
`doctor --application-id TestOnt01`：Node、Skills bundle、认证、租户及 Workspace V2 检查
通过，应用 revision 1104。随后运行官方 `@locode2/skills@4.1.0` 的 Codex 安装与 doctor：11 项原生 Skills
均已安装且标记为 current，没有缺失或过期项。

Browser Runtime 与发布版 stdio 此前分别只读回读同一服务端计划
`B15_20261010_UserD_plan`，均指向 `fileId/docId=280ebef092a84b48ba6b95e05e46ff0f`，
`docType=plan`、更新时间 `2026-10-12 11:41:46`、标题和 `freshAcceptanceVerified`
字段状态一致；计划自身元数据未返回 `contentRevision`。stdio 正文 2592 字符，SHA-256
`e7fbd91ec5fe2ab7878d7d64c36b745439b92ab05f56fcf288924f55b7cbea68`。计划进度回读得到
generation 1、node/content revision 1103、digest
`5899f58a667132d7c3cc5c26b43b4974025f0bc8b2df57d847b5dada65c48d73`；响应未包含
`selectionRequired` 或 `total`。

随后发布版 stdio 在同一 TestOnt01 上为新的唯一路径
`/B10_20261012_MCP_4_1_0_配对验收.md` 生成 ID
`430d5d2d0ce1188a6d85bdc8c9142ab4`，确认路径及 ID 均不存在，执行
`artifact_validate`（无问题）→ `artifact_stage` → `artifact_commit`，回执为
`status=completed`、revision 1105、projectRevision 57、`published=false`、operation
`create`。新文件为 `docType=requirement`，没有业务行、DDL、权限或 runtime 发布变更。
提交后 file tree 与 `file_read` 独立回读均返回相同 fileId/path/docType；完整 source
477 字符，SHA-256
`b00a111d996d76afb192764dce237e26901bc5624a94593b7b871af0d01d9859`。

Browser Runtime 随后以同一 UserD/TestOnt01 上下文只读读取相同 fileId，返回相同 path、
docType 与完整 source。浏览器中 source 文本带一个展示用末尾换行：去掉后为 477 字符，
SHA-256 与 stdio 完全相同。助手另行声称 source 长度为 528，与可见 source 不符；该数值
不作为验收证据，内容摘要仍匹配。逐项检查显示此前未同步的 `tableDesign` 编辑草稿未触碰。
当时只证明“stdio 写、Browser 读”；后续双向读写结果见下节。

### Browser Runtime 写入与双向 stdio 回读

2026-10-12 17:39（UserD / TestOnt01）：Browser Runtime 使用发布包同源的嵌入式工具合同，先以
`paths:[{path,fileId,docType}]` 对 `/workspace/B10_20261012_BrowserWrite_4_1_0.md` 执行
`artifact_validate`（`ok=true`、issues 为空）和 `artifact_diff`，再 stage 为 `create` 并
commit。VFS 将临时输入 ID 替换为其新建 Markdown 文件的真实 ID
`35283c2bb5224d248a18b49477587db5`。同一 stage 的重复 commit 返回 `replayed:true`；最终
远端只有一个精确路径节点。没有调用 `publish`、IDE `pushLocal` 或项目级 outbox flush。

Browser Runtime 的 `file_tree_list` 精确路径查询返回 `matched=1`，nodeId 和 remoteId 一致，
Workspace V2 revision 为 1106；应用 projectRevision 为 58。随后 Browser Runtime 与官方
`@locode2/mcp@4.1.0` stdio 分别按实际 fileId 执行只读 `file_read`，都返回
`docType=requirement` 和相同完整 source。source 长度为 128 个 JavaScript 字符，UTF-8
SHA-256 为
`746ad18ac14d678b8c04b6b1fb02a4d5ae557bffce32c684a70a313b142a0633`。读取响应没有文档级
revision 或 `published` 字段，因此不把这两个字段伪报为回读实测值；本操作只提交草稿且未调用发布工具。

这与前述 stdio 写、Browser 读共同证明了实际跨入口双向工件保存与正文回读一致。`tableDesign`
仍显示本地等待同步，本轮针对 B10 的工件提交没有同步它。计划进度、错误应用和过期 CAS 结果
见下节；不同有效用户权限矩阵仍缺，B10 不能标为完成。checkpoint 语义在后续
补充记录中已由实现和专项测试确认。

### 2026-10-12 计划进度跨入口、CAS 与应用范围验收

TestOnt01 的独立 B10 计划为 `fileId/docId=94a52276375a4f4e823013f271823e64`，
`docType=plan`，路径 `/B10_20261012_MCP_双向配对进度计划.md`。Browser Runtime 与官方
`@locode2/mcp@4.1.0` stdio 分别只读 `progress_read` 与同一计划 `file_read`。最终 stdio 回读的
progress identity 为 generation `1`、node/content revision `1112`，digest
`b917937a4b79914dfbadd875d5796fd933cd675016982bfc487e9d466cc65546`；scope 为
`b10-mcp-4-1-0-bidirectional-pairing`。两个目标均为 `in_progress`，`saved/structural/criteria/
published/runtime` 均 `unverified`，evidence 为空。18:25 的 Browser Runtime 最终只读复核确认 current
identity、digest、目标状态与内嵌 checkpoint 和 stdio 相同；Browser Runtime 没有计算 source 哈希，
以下哈希来自 stdio 对同一正文的完整回读。

计划正文最后一次完整 source 长 4,883 字符，UTF-8 SHA-256 为
`57b9f2de95c1628580bd4411ed816231163265f3d717800382979ab6f186f4f2`，docType 为 `plan`。
当时内嵌 `locode-progress` checkpoint 为 node/content revision `1111`，比 `progress_read` 当前
identity 落后一版；Browser Runtime 与 stdio 最终读取均观察到相同关系。初次观察时先保留为待澄清；
后续通过本地实现检查、专项回归测试和 revision 1114 Browser Runtime 复读，确认这是读取基线语义，
详见本节末尾的补充记录。

在已提交的进度更新后，以 generation `1`、revision `1107` 和旧 digest
`e54b7d141ad7eb313f5868281bdeb70ba452dd3ffe1680f3c24a89ddade33f59` 调用 `progress_stage`，
服务端返回 `Plan changed after the read...` 并在 stage 前拒绝。使用不存在的应用 ID
`B10-NO-SUCH-APP-20261012` 对该计划发起 `file_read`，服务端拒绝并说明该应用不在当前认证用户
参与应用列表中；未返回计划内容。两项均未产生提交。

进度更新先以新鲜 CAS 基线 revision `1110` / digest
`82fb530cae8cc337ef814ac224dc95f548ba3419c45f5c6e1f70ea77dc388124` stage/commit，stage
`locode-stage-mv53nf8j-6ccb5e29e46848` 成功，随后读到 revision `1111`。计划正文写回期间，
一次以旧 revision `1110` 暂存的操作被原生 `WORKSPACE_STAGE_STALE` 拒绝；按回执重新读取、
比较并以最新 revision `1111` 重暂存后提交成功，最终计划 revision `1112`、projectRevision
`64`、`published=false`。未重放过期 stage，也未调用 publish 或项目级 flush。

Browser Runtime 对已提交文件 stage 重复 commit 返回 `replayed=true`，精确路径仍只有一个远端
节点。该结果证明已提交操作的幂等回执和唯一性，不覆盖未知 commit 回执的 read-before-retry。
截至该次 observation，不同有效用户/身份授权矩阵、checkpoint revision 语义及未知回执恢复尚未
验证；checkpoint 语义已在下方补充确认、未知回执恢复已由后续隔离测试通过，但授权矩阵仍未完成，
所以 B10 继续进行，
且计划目标状态与证据层保持原样。

### 读取基线语义与 Browser Runtime 最新复读

检查 `businessProgressService.ts` 确认：内嵌进度必须与原生快照的 application/document/generation
相同，且不能包含 future revision；内嵌 JSON 保留 stage 前读取基线，读取响应绑定独立取得的最新
原生 identity。新增专项测试用 checkpoint `10/8` 和原生 snapshot `11/11` 验证该行为；
`businessProgressService.test.ts` 15/15 通过。

2026-10-12 18:38，5173 Browser Runtime 以 UserD/TestOnt01 只读调用 `progress_read` 与
`file_read`。最新 progress identity 为 generation `1`、node/content revision `1114/1114`，digest
`a24b8b8441405901f2bf5ec029ad383410cfd904c45365da219095366261d625`；scope 为
`b10-mcp-4-1-0-bidirectional-pairing`，两个目标均为 `in_progress`，所有验收层均为 `unverified`、
evidence 为空。`file_read` 返回同一计划的 `docType=plan`，内嵌 checkpoint 为 generation `1`、
revision `1113/1113`，scope、objective 和目标状态一致。因此 revision 差一版是已确认的读取基线
合同，不是同步缺陷。Browser Runtime 没有本地哈希能力，本次不记录正文 hash 或精确字符数。

### 未知 commit 回执恢复现场测试

使用官方 `@locode2/mcp@4.1.0` stdio 与 UserD/TestOnt01，对隔离 Markdown 草稿
`/B10_20261012_UnknownCommitReceipt_Test.md` 注入一次受控响应丢失。代理确认首次上游 commit
返回 `status=committed` 后丢弃响应；stdio 客户端收到未知结果。stage 为
`locode-stage-mv54pjyw-fa1019600b59d8`。

`artifact_resolve_uncertain` 对该 Markdown stage 返回 `WORKSPACE_RESOLUTION_UNSUPPORTED`，且未发出
resolver POST。随后用原 stageId 再调用 `artifact_commit`：服务端只 GET 原 operation receipt，未再次
POST commit；回执显示完成、revision `1115`。恢复阶段计数为 receipt GET `1`、第二次 commit POST `0`、
resolver POST `0`；故端到端共发出一次原生 commit POST，没有重放写入。

独立 stdio 文件目录搜索和 `file_read` 确认 fileId `9f7559f9e5c14a3482319e09bcab8d8a`、
`docType=requirement`、完整正文长度 `188` 字符和 SHA-256
`19d6c7139e08e55d71f115899900f788ff30ae4b75caf1b57eb047183c0987be`。随后 5173 Browser Runtime
只读 `file_read` 同一 fileId，确认 ID、路径、docType 与正文相同；其约 `187` 字符长度是 UI 估算，
未计算哈希。测试只保存草稿，未发布、未修改业务数据。Browser Runtime 进度计划仍将两个目标和
全部验收层标为 `in_progress/unverified`；不同有效用户授权矩阵仍待实测，故 B10 未完成。

### 进度 concern 更新与最新复读

在 fresh CAS baseline generation `1`、revision `1114/1114`、digest
`a24b8b8441405901f2bf5ec029ad383410cfd904c45365da219095366261d625` 上，仅更新两条目标的 concern，
不改 status、checks、dependencies、evidence 或 scope。stage
`locode-stage-mv551pja-61ad11fd07aea` commit 成功、未发布，计划文档 revision 到 `1116`。

Browser Runtime 随后再次只读 `progress_read` / `file_read`，得到 generation `1`、node/content
revision `1116/1116`，完整 digest
`51aa3574244bf9149485436116bdaed2a3825541ea46cfd2552a23bbea1b5768`，内嵌 checkpoint revision
`1114/1114`。这是更新 stage 前的 read baseline。两个目标仍 `in_progress`，五层验收全部
`unverified`，evidence 为空，concern 保留跨入口、读取基线、无效 app/stale CAS、未知提交回执只读
恢复和无重发信息；不同有效用户授权矩阵仍待实测。
