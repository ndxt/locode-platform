# Locode 领域知识库

本仓库保存已发行的公开知识、来源卡、标签和清单。访问 Locode 门户 `/specialty` 可以按关键词、行业、业务、来源地区和客户类型检索知识。通过领域中心或获具名委托的 Locode MCP 维护知识。服务按数据库已确认的发行序提供内容和撤回状态。

## 仓库结构

| 路径 | 内容 |
| --- | --- |
| `entries/<hh>/<hh>/<entryId>.md` | 每条已发布知识一个当前正文。条目 ID 决定文件名，同一条目后续修订始终更新这个文件。撤回时从当前树移除此文件。 |
| `sources-public/<hh>/<hh>/<sourceId>/<version>.json` | 公开来源卡按来源与版本各存一份。引用同一版本的条目共享这张卡，各自记录所用锚点。 |
| `catalog/tags/<hh>/<hh>/<tagKey>.json` | 当前行业、业务标签定义，含维度、稳定 ID、名称和别名。 |
| `release.json` | 最近一次发行的增量清单。每次发布或撤回都更新同一文件，列出本批条目的顺序、动作、版本引用和内容摘要。目录整理后，首次业务发行时写入此文件。 |

每段 `<hh>` 是两位小写十六进制数。条目和来源分别取其稳定 ID 的 UTF-8 SHA-256 前四位分两级存放。标签键是紧凑 JSON 数组 `[dimension,tagId]` 的 SHA-256，取键本身的前四位分桶。

门户和 MCP 按条目 ID 使用最新已发布知识。在 GitLab 打开条目的 Markdown 文件，选择 **History** 查看提交，选择提交可比较差异。命令行可用 `git log --follow -p -- entries/<hh>/<hh>/<entryId>.md`。转换为固定文件名以前，各版曾使用不同文件。查看那一时期某个条目的全部修改，可用 `git log --all -- ":(glob)entries/**/<entryId>/*.md"`。

每批业务发行在主分支生成一个提交。核对某批变更时，在 GitLab 打开操作回执中的 `commit` 查看差异，或执行 `git show <commit>:release.json` 读取当批增量清单。较早的发行使用累计清单，可执行 `git show <commit>:manifests/<releaseId>.json` 读取原件。已知发行号时，维护人员可在 MySQL 的 `F_SPECIALTY_RELEASE` 中查该批的提交、清单路径与摘要。

## 知识条目

一条知识回答一个可以独立引用的业务问题。例如 `water.meter-replacement-acceptance` 是稳定条目 ID。两行 `---` 之间是单行 JSON 元数据，其后为正文。修订时在元数据中递增业务版本。Git 元数据 `_publication` 保存发行批号与批内位置，供定序和对账。

| 字段 | 含义 |
| --- | --- |
| `schemaVersion`、`entryId`、`version` | 知识结构版本、稳定条目 ID 和内容版本。 |
| `kind`、`title`、`summary` | 知识类型、标题和摘要。文件在元数据结束行之后直接存放 Markdown 正文，对应接口字段 `bodyMarkdown`。 |
| `aliases[]`、`tags` | 别名及行业、业务标签。检索时同维度取并集、跨维度取交集。 |
| `sourceRegion`、`customerContext` | 来源地区取自项目或资料，可到省或市。案例可记录客户的组织类型、企业所有制和企业规模。 |
| `applicability` | `conditions[]`、`exceptions[]` 描述使用前提和例外。`validity` 记录时间范围或参考状态。具体规则的辖区以依据和适用条件为准。 |
| `details` | 随知识类型变化的结构化内容。 |
| `generationTargets[]`、`generationGuidance` | 需求（`requirement`）、本体（`ontology`）、表设计（`table-design`）等目标及采用说明。 |
| `sourceRefs[]` | 固定来源引用 `sourceId@version`、锚点 `anchor` 和来源摘要。每处引用以 `claim` 写明结论，以 `supports[]` 定位所支持的条目字段，以 `subjects[]` 和 `validity` 记对象与适用期。用途 `role` 为 `primary`（直接依据）、`transition`（换版或延期）或 `context`（背景）。 |
| `relations[]`、`openQuestions[]` | 条目间关系及项目采用前待确认的问题。按关联条目的稳定 ID 打开其当前版本。 |

| 知识类型 | 结构化内容 |
| --- | --- |
| `term` 术语 | `definition` 与 `distinctions[]`。 |
| `business-rule` 业务规则 | `when` 与 `consequence`。 |
| `business-pattern` 业务模式 | `steps[]` 逐步记录 `role`、`action` 和 `result`。 |
| `ontology-fragment` 参考本体 | `elements[]` 定义对象，`links[]` 表达关系和基数。 |
| `table-pattern` 逻辑表模式 | `entities[]` 记录实体、列和约束，`relationships[]` 记录关联。 |
| `acceptance-method` 验收方法 | `cases[]` 以 `given` 和 `expect` 描述场景与期望。 |

业务有效期 `validity.mode=period` 使用当地业务日期，起日 `from` 包含，可选止日 `until` 不包含。经验参考可记为 `reference`，依据日期待核实可记为 `unknown`。

## 来源、摘要与撤回

来源卡提供来源 ID、版本、类别、标题及 `anchors[]`。锚点以 `id` 和 `locator` 定位条文、章节或页段，可附获准公开的摘要。法规、政策、标准按依据填写机构、文号、公布日期和官方链接。法规或政策的正式原件未编文号时，填 `documentNumberStatus:"unnumbered"` 并省略文号，仍须具有正式发布身份和锚点。私有证据、候选、审核决定、操作人及回执受平台维护权限控制。

`contentHash` 校验结构化条目或来源卡。条目摘要包含固定来源版本、来源摘要和锚点。Git 对象 ID 可核验原文件。撤回通过新发行记录确认，门户、MCP 和 ES 停止供应该条知识，原发行提交保留变更依据。
