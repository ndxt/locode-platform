# System 组件增强与补充方案

日期：2026-11-02。状态：第一、第二阶段已实施。方案源码基线：`8488d2b88`；实施源码基线：`d6bfe9a04`。

本方案面向研发人员，重点补齐组件执行结果与操作含义不一致的地方，复用现有 Manager、事务和缓存，不为维护组件增加一套控制体系。

第一阶段只修复现有组件的数据正确性问题：`userManager` 更新时不写入未提交字段的默认值，`unitManager` 调整父机构时维护路径，`userRoleM` 保留创建信息并正确处理重复撤销；`userUnitM` 保留现有能力。第二阶段只新增一个 `DictManager` 组件，通过 `optObject + optType` 维护字典条目或目录，`optObject` 默认 `item`。不再规划 RoleManager。

原 migration 模块已按 [删除方案](migration-removal-plan.md) 移除，本方案不恢复其中的业务规则、映射存储或执行器。所有内容使用现有表，不新增表或 DDL。

## 设计取舍

- 接口认证授权和组件是否对外暴露，由开发人员通过现有 API 机制配置；组件沿用当前执行上下文和底层已有规则，不新增管理员专属、开发者专属、审批或授权矩阵。
- 不在这次改造中增加脱敏职责，按需要在接口流程中组合已有脱敏组件。已有密码动作及其处理方式不改。
- 保留四个现有组件的参数和返回形式，不新增统一操作回执、字段变化清单或通用补丁框架。
- 保证必要的数据正确性：按明确主键操作，机构层级和路径一致，重复保存不损坏创建信息，单条维护不误删其他数据。
- 沿用领域 Manager 的事务和缓存路径。Operation 继续只解析参数、调用 Manager、写出数据集，不直接操作 DAO 或拼 SQL。

## 第一阶段 四个现有维护组件的必要改造

### 核对结论

| 组件 | 当前事实 | 本阶段结论 |
| --- | --- | --- |
| `userManager` | 创建、状态和密码操作已具备；普通更新经过实体 getter 取值，userOrder 缺省时 getter 返回 1000 | 仅避免未提交字段的默认值参与更新，其余能力保留 |
| `unitManager` | 已有 CRUD，但 update 修改父机构时，没有同步重算自身和后代的路径 | 必须补齐父机构与路径的一致性 |
| `userUnitM` | 已有关系 CRUD，Manager 已检查最后一条用户机构关系不可删除 | 保留现状，不新增唯一主部门、关系唯一性或锁框架 |
| `userRoleM` | create 使用 merge，可能覆盖已有关系的创建信息；删除不存在关系时会解引用 null | 修复创建信息覆盖和重复撤销报错 |

当前 ORM 通常跳过 null，并不会普遍把未提供字段清空；但取值经过 getter，例如 `UserInfo.getUserOrder()` 在字段为空时返回 1000，不能保证所有未提交字段都不会被写入。针对这种已知情况按实际提交字段更新即可，不重写四个组件。已有普通更新的 null 跳过语义保留；确需清空的具体字段，使用现成的显式字段更新重载处理。

### UserManager 仅修复默认值参与更新的问题

普通更新不应因只修改姓名，就把原有排序号改为 getter 返回的默认 1000。最小改法是将原始 `userInfo` JSON 中实际提供的非 null 业务字段交给现成的显式字段更新重载；由组件原有流程填写的更新人等字段仍正常保存。不新增 changes 参数或通用补丁协议，也不改变普通 null 的跳过语义。

继续使用现有 `userInfo`、`userUnit` 和 `optType`，保持以下能力：

- 创建账号时同时保存一条明确的初始机构关系，任一失败由现有事务回滚。
- 普通更新、状态变更、重置密码和修改密码分别走已有 Manager 方法。
- 保持当前输入和输出形式，不新增共享账号分类、身份识别、候选绑定、字段保护列表或脱敏逻辑。

验收：只修改姓名不改变原有 userOrder；明确提供 userOrder 时才更新排序；创建账号与首条关系、状态和密码操作保持原有行为。用户加入其他机构或租户继续使用现有成员和关系能力，不扩展为账号自动识别组件。

### UnitManager 在现有 update 中维护机构路径

继续使用 `unitInfo` 和现有 `create/update/delete`，不新增 `move` 操作。

当 update 明确提供并改变 `parentUnit` 时，在 `OrganizeManager` 中同时完成：

1. 按 `unitCode` 读取原机构和原路径；新父机构非空时，确认其存在且属于同一租户，禁止设为自身或后代。
2. 计算机构的新 `unitPath`，并替换所有后代路径中的原前缀。
3. 将当前机构的 `parentUnit`、`unitPath` 和后代的 `unitPath` 在同一事务中写入，沿用已有缓存刷新；不修改新父机构记录本身。

未提供 `parentUnit` 时不调整层级。明确传入 `parentUnit=null` 表示调整为顶层，这一处需要传递“字段已提供”的信息并使用显式字段更新，避免 ORM 忽略 null。只更新名称等普通属性时仍走现有逻辑。

不增加移动预览、确认凭据、版本比较、全租户锁或树治理框架。

验收：修改父机构后，自身和全部后代路径正确；普通属性更新不改变层级；父机构不存在、设为自己或后代时失败；中途失败整次层级调整回滚；调整为顶层能实际清空父编码。

### UserUnitM 保留现有关系维护

继续使用 `userUnit`、`userUnitId` 和现有 `create/update/delete`，不新增操作类型或输入协议。

`OrganizeManagerImpl.deleteUserUnit` 已有“最后一条用户机构关系不可删除”的检查，直接保留，不重复建设。当前 `relType` 表达从属、工作等关系，不据此新增“全租户唯一主部门”、`setPrimary` 或自动切换其他关系。

不新增自然键唯一规则、重复数据自动合并或并发锁方案。只有组件与底层实际行为发生明确不一致时，再做针对性修复。

当前 update 未传 `topUnit` 时，缓存实现会清理该类缓存，并非没有刷新；补读租户来缩小缓存范围只是优化，不列为必须改造。

验收以现有增改删、最后一条关系保护和未传字段保持原值的回归为准，不为新业务规则编写测试。

### UserRoleM 修复保存和撤销的现有问题

保留现有 `userRole` 和 `create/delete`，不新增 update 动作，也不改变当前 create/merge 可以更新 `changeDesc` 的用法。

| 问题 | 最小改法 |
| --- | --- |
| 对同一 `userCode + roleCode` 重复保存时，Operation 设置的 creator 和 Manager 新填的 createTime 会覆盖原创建信息 | 保存前读取已有关系；已有记录保留原 creator、createTime，仅新关系填写创建信息；备注仍按原有保存语义处理 |
| 重复撤销或关系本来不存在时，Manager 继续访问 null 关系的属性，导致空指针 | `deleteUserRole` 查询为空直接返回；有记录才删除并调用原有缓存清理 |

改动放在现有 `RolePowerManager` 的对应方法中，REST 和 DDE 复用，不增加角色定义维护、有效期、授权审批或额外结果对象。

验收：重复保存不改变原创建者和创建时间；更新备注仍可用；重复撤销不报错；其他角色关系不受影响。

## 第二阶段 新增 DictManager

新增一个字典维护组件，展示名称为 `DictManager`，后端注册类型为 `dictManager`、Gateway kind 为 `dict-manager`。它调用现有 `resource.service.DictionaryManager`，不拆成目录、条目两个 DDE 组件。

原 `dictionary` 组件继续负责查询，新组件只负责维护。

### 参数

| 参数 | 取值或类型 | 说明 |
| --- | --- | --- |
| `optObject` | `item` 或 `catalog` | 默认 `item`；分别表示字典条目和字典目录 |
| `optType` | `create`、`update`、`delete` | 必填，明确操作类型 |
| `catalogCode` | 字符串 | item 操作及 catalog 的 update/delete 必填；catalog 的 create 可指定编码，或沿用平台生成能力并返回实际编码 |
| `dataCode` | 字符串 | item 操作必填；catalog 操作不用 |
| `data` | 对象 | create/update 的属性；delete 不需要 |

组件从已有执行上下文取得当前租户，沿用现有字典维护规则。目录与条目的区别是操作目标的不同，不是再增加一套权限角色。

字典条目是更常见的接口能力，因此默认 `item`。开发人员维护目录时显式选择 `catalog`；面向用户的接口可以固定为 `item`，不必把 `optObject` 暴露为 HTTP 请求参数。不增加 `developerOnly`、目录操作确认开关等配置。

### 操作组合

| optObject | optType | 行为 |
| --- | --- | --- |
| `item` | `create` | 在指定目录下新增一个条目；同目录已有相同 dataCode 时按重复主键报错 |
| `item` | `update` | 按 catalogCode + dataCode 修改明确提供的条目属性；不存在则报错 |
| `item` | `delete` | 只删除指定条目，保留目录和其他条目 |
| `catalog` | `create` | 新增目录元数据，不同时新增条目集合 |
| `catalog` | `update` | 只修改目录元数据，不修改或替换条目集合 |
| `catalog` | `delete` | 沿用已有删除目录及其全部条目的行为，不额外宣称会清理应用资源关联 |

create 和 update 保持上述存在性语义，不直接把两种操作都变成无差别 upsert；复用已有目录、条目锁，在同一事务中判断和写入即可，不另建幂等协议。

### 需要补齐的最小实现

1. **增加 DDE 适配层。** 按 `optObject + optType` 分派到现有字典 Manager。目录操作只传目录属性，不向 `saveNewDataCatalog/updateDataCatalog` 传入嵌套 `dataDictionaries`。
2. **补单条删除入口。** 当前 `deleteDataDictionary(String)` 实际是删目录及其全部条目，不能用于 `item/delete`。为单条删除补一个按 `catalogCode + dataCode` 定位的小型 Manager 方法，复用 DAO 的复合主键能力。
3. **保证增量更新。** item 的 create/update 使用单条写入路径，不能使用会删除遗漏条目的 `mergeDictionaries`。catalog 的 update 也不通过该方法替换条目。
4. **明确新组件的更新字段。** 新组件按 `data` 中明确提供的字段更新，未提供字段保持；可空字段显式 null 表示清空，例如 `parentCode=null` 改为根节点。使用已有显式字段更新重载，无需通用 patch 框架，也不统一改变四个旧组件的 null 语义。
5. **复用事务和缓存。** 沿用已有单条 upsert 的锁和缓存处理；补充的单条删除也刷新对应目录缓存。目录及其条目的删除同事务完成，不新增状态表或执行器。

目录删除沿用现有入口的规则，不扩大成新的保护类型或角色矩阵。目录关联应用仍由现有资源配置能力处理，字典组件不自动做应用资源分配。

返回沿用现有节点的数据集和 ResponseData 方式：create/update 返回回读的实际目录或条目对象；item/delete 返回 0 或 1；catalog/delete 成功返回 1，按目录计数，不包含删除的条目数。不设计统一回执、变化字段列表或附加脱敏逻辑。

### 调用示例

默认操作 item，新增一个条目：

```json
{
  "optType": "create",
  "catalogCode": "app-status",
  "dataCode": "OPEN",
  "data": { "dataValue": "启用", "dataStatus": "T" }
}
```

开发人员显式选择 catalog，修改目录名称：

```json
{
  "optObject": "catalog",
  "optType": "update",
  "catalogCode": "app-status",
  "data": { "catalogName": "状态" }
}
```

这两段仅表示节点调用参数，不是已发布接口。

### 最小验收

- 省略 optObject 时确实操作 item；六种组合均调用正确的目标和方法。
- 修改单个条目不删除兄弟项；修改目录不改条目集合；删除 item 不会误删目录。
- 删除 catalog 时只执行已声明的目录与条目删除，不额外操作其他业务数据。
- create 不覆盖已有条目，update 不隐式新增；显式 null 能清空可空字段，省略字段仍保持原值。
- 成功写入后字典读取能反映变化；失败事务不留下部分目录或条目写入。

## 本轮范围和交付顺序

第一阶段修复用户更新中的默认值、机构层级更新和用户角色保存、撤销问题，其他已有能力执行回归即可。第二阶段补一个 DictManager 组件及六种操作组合。

本轮不增加 RoleManager，不增加其他查询节点、统一更新框架、并发版本协议、三方比较、批量维护、任务暂停、有效期授权、审计或脱敏能力。这些也不作为本方案实施的前置条件。

实施时按实际改动同步后端注册、Gateway 合同、执行夹具、展示资源和生成 AI 参考；维护组件已有输入输出尽量保持。验证只针对上述实际变更及复用能力，不将原规划中的控制项重新加入验收范围。

## 实施记录（2026-11-02）

第一阶段已在原有 Operation 和领域 Manager 中完成：用户更新传递原始 JSON 的非 null 字段，DAO 只接受持久化属性并排除主键；机构 update 在同一事务中更新父机构、自身路径和后代路径，支持显式 null 改为顶层；用户角色保存保留创建信息，撤销不存在关系直接返回。`userUnitM` 生产代码保持原样，补充现有行为回归。

第二阶段已增加 `DictionaryManagerOperation` 及注册，复用资源领域 `DictionaryManager` 实现六种操作。目录与条目独立维护，目录操作忽略嵌套条目；条目删除按复合主键定位；显式字段更新支持 null 清空。目录删除沿用框架固有目录保护及级联规则。新入口在成功提交后刷新目录缓存。

Gateway 合同、系统面板拖拽入口、条件属性、双语展示、执行夹具、后端 codec 和生成的 AI 参考已同步。`catalogCode` 的条件必填由后端校验，属性面板持续显示该字段并说明适用条件，未扩展通用属性协议。节点用法见 [系统功能节点](../../dde/Description/system-nodes.md)。本轮没有新增生产表、DDL、RoleManager、统一回执或额外控制框架。

### 首次实施验证结果

后端使用 JDK 17，测试均显式设置 `-DskipTests=false`。新用例中的表仅为隔离内存 H2 测试夹具，没有操作现有业务数据库。

| 范围 | 实际结果 |
| --- | --- |
| 新增后端测试 | `SystemMaintenanceH2Test` 10 项、`DictionaryManagerOperationTest` 3 项、`DictionaryManagerOperationH2Test` 3 项，全部通过 |
| core 定向回归 | 清理后编译及测试：48 项，47 通过、1 项既有失败，错误与跳过均为 0；包括上述 16 项新用例、注册、用户、机构、角色、字典与 DAO 回归 |
| API | `BackgroundApisContextLoadTest` 2 项通过，打包通过 |
| API 额外回归 | `BackgroundApisDynamicJdbcScopeTest` 5 项启动错误；在实施前独立源码副本中复现相同结果 |
| 任务代理 | ContextLoad、RedisSessionConfiguration、JobExecutorDagBarrier、RunTaskJobDdeScope、RunTaskJob 共 8 项通过，打包通过 |
| Schema 定向测试 | Gateway 合同、展示资源和校验共 6 文件、70 项通过 |
| Gateway 新组件 | `dict-manager-contract.test.ts` 7 项通过，覆盖系统面板拖拽身份及六种操作往返转换 |
| Gateway 完整测试 | 240 项通过、4 项既有失败，未将该组记为全通过 |
| 类型及合同 | Schema 与 Gateway 类型检查、`dde:operators:check`、`skills:check-contracts` 和 portable validation 均通过 |
| 格式与静态检查 | 受影响 TypeScript 的 Prettier、ESLint 通过；格式调整后 Schema 新组件测试 8 项和 Gateway 新组件测试 7 项复验通过；`git diff --check` 通过 |
| 制品 | core 安装、API 与代理打包通过；两个制品内嵌 core 哈希与本次 core 一致，包含新组件，不含原 migration 包及 BasicDataMigrationOperation |

core 的唯一失败是 `RolePowerManagerImplTest.lockedRoleMustStillMatchTheApplicationCatalogIncludingActualBuiltInShape:92`，期望抛出异常但未抛出。已将实施前 `d6bfe9a04` 导出为独立源码副本，以相同 JDK、离线 Maven 运行该测试类，12 项中 11 通过、同一项失败；未修改本次无关的角色 API 权限同步逻辑。

API 额外回归的 5 项错误源于测试关闭 SQL 初始化后，现有版本操作记录表/项目身份启动检查失败，未进入用例。已用独立导出的 `d6bfe9a04` API 源码及基线 core/adaptor 类运行，核验测试运行 classpath 不含本轮安装的 core/adaptor JAR，复现 5 项同根因错误。该测试库配置问题未在本轮扩修，API 上下文测试通过与这 5 项错误分别记录。

Gateway 的四项失败来自 `backend-flow` 的 Windows URL 路径、现有后端 codec 五项端口差异和 SQL 节点展示断言，均为已经复现的既有失败。本轮 codec 只新增字典维护节点，未顺带改写原端口差异。`skills:check` 仍报告改前已存在的 ontology runtime drift；API 参考专项合同检查通过。

core 的安装命令使用 `-DskipTests`，仅作为构建证据，不计入测试通过数量。API 与代理的打包包含上述显式启用的测试。本轮没有启动或重启服务、发布接口、修改既有接口实例或执行生产数据库验收。

### 组件命名统一

组件统一使用注册名 `dictManager`、Gateway kind `dict-manager`、组件类型 `Gateway.DictManager`、展示名 `DictManager`。Java 注册为 `bizOptFlow.registerOperation("dictManager", dictionaryManagerOperation)`；实现类与领域服务仍为 `DictionaryManagerOperation` 和 `resource.service.DictionaryManager`。对应前端源码、夹具文件名、展示资源、后端 codec、生成的 AI 参考和文档均已同步，不保留旧组件标识的别名。

更名后复验：后端注册与字典组件三类测试共 8 项通过，Schema 定向 70 项、Gateway 定向 7 项通过；两包类型检查、算子与 Skill 合同检查、受影响 TypeScript 格式及 ESLint、diff 检查通过。上述制品打包属于首次实施记录，本次更名验证使用当前源码编译与定向测试。
