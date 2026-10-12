# Locode MCP 4.1.0 / Skills 4.1.0 发布验收

## 2026-10-12 官方 npm 发布

用户授权发布后，基于 `34e1dec36` 重新构建依赖和两个公开包，以标准 pnpm pack
生成最终 tarball。下表为实际发布产物；后面的候选摘要仅保留为历史记录。

| 包                      |  字节数 | SHA-1                                      | npm integrity                                                                                     |
| ----------------------- | ------: | ------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| `@locode2/skills@4.1.0` |  585574 | `c4a709c27aad819662877d6c1205d72c95ac922b` | `sha512-fBQPBHxHe5FXOa3qDICkZ+81h6OTVOAB8mvUDCXgtb30IO+CaB+pDB/oUMJqHBlD143K8Bn+Zcmz++C8UgyyMw==` |
| `@locode2/mcp@4.1.0`    | 3456891 | `7a3548c1dddadbd5c6f78f42d3140c5b0e8278b7` | `sha512-PGzY3S9GOuhfnT0xh7Tusd9vckFweBPonXzvb7l4BjwhRdsYYE20PEEICuyCgumW8rUf2lR7WugU4pPB1NOYLA==` |

- Skills 先发布到 next，官方 registry 摘要匹配后再发布 MCP 到 next。
- MCP 官方元数据的 Skills 依赖精确为 `4.1.0`，两个包的 registry integrity 与本地 tarball 一致。
- 两个本地 tarball 在仓库外安装验收通过；随后在另一个空目录仅从官方 registry 安装精确版本，重复综合验收与 built stdio 测试全部通过。
- 综合验收包含 doctor offline、11 个 Skills 真源及原生安装摘要、160 KB 工件、Workspace V2 原子提交、布局保护、显式发布与未知结果处理；自动发布请求数为 0。
- Skills 79/79、公开 MCP 14/14、共享 MCP 832 通过 / 1 跳过 / 0 失败、Preview 配置向导 35/35；公开包类型检查、依赖构建通过。
- registry 安装验收后将 `release.json` 切为 `published`。此记录不代表后端、Cloud 前端部署或本机客户端配置已更新。
- 两个包的 `latest` 与 `next` 均已提升并从官方 registry 回读确认为 `4.1.0`。

## 历史候选验收（发布前）

候选源码：`1561d8b69`（MCP 与 Skills 的版本/文档/向导合同）。两个 npm 包尚未发布，
`release.json` 保持 `candidate`；官方 registry 安装和 `next` dist-tag 尚未验收。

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

| 检查                          | 结果                                                      |
| ----------------------------- | --------------------------------------------------------- |
| Skills 内容校验               | 11 个 Skill，bundle 4.1.0，通过                           |
| Skills 测试                   | 79/79 通过                                                |
| MCP 类型检查                  | 通过                                                      |
| MCP package 测试              | 14/14 通过                                                |
| MCP built stdio               | 2/2 通过                                                  |
| 仓库外安装 tarball 综合验收   | 1/1 通过，MCP/Skills 均为 4.1.0                           |
| 仓库外安装 CLI built stdio    | 2/2 通过                                                  |
| Preview MCP 配置向导          | 35/35 通过；候选门禁继续关闭令牌创建与配置复制            |
| Prettier / `git diff --check` | 通过                                                      |
| 共享 MCP 完整套件             | 833 项；832 通过、1 项因 Windows 符号链接权限跳过、0 失败 |

官方 registry 上的 4.1.0 精确版本、发布后 tarball integrity、安装后验收及 `next` 标签尚未验证。依照发布
清单，在用户明确授权发布两个包之前，不得执行 npm publish 或修改 dist-tag；门禁不能改成
`published`。因此 5173 配置向导暂不签发替代 PAT，也不复制安装配置。
