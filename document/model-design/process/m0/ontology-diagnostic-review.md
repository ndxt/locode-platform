# 454 条语义诊断处理清单

日期：2026-09-10。应用 `P5r46zx8`，模块 `P5r46zx8_7jFPWQVQThagZUqYdhB9Sg`。

## 基线与本轮状态

此前真实 HTTP 校验的 454 条 warning 来自 227 个对象：`ONT-SEM-102`（未被动作/投影引用）227 条，`ONT-SEM-103`（逆向导入后尚未确认）227 条。来源快照 revision=2，state=published；这不代表通过了新增发布门禁。

本轮已保存三个有工件依据的 API 投影，见 [增量补丁](approval-draft-projections.patch.json)。补丁只追加映射，不修改对象、属性、权限、动作、来源确认状态或发布版本。`command` 只描述实际写入行为，不提供动作执行授权。当前状态为 **已写入 revision 3，后端重启后读回一致，真实 HTTP 复验通过**。

真实 HTTP 复验：102 从 227 降至 224，103 保持 227，总计 451；没有新增诊断或 error。移除的恰为 optBaseInfo、optApplyInfo、vOptApplyInfo 的三条 102。227 个对象及 provenance 均与备份一致，草稿 state=draft、baseVersion=2、number=3，未发布。其余 451 条仍待处理，不能算作已消除。

## 已应用并复验的来源映射

| 对象 | 工件 | 依据 |
|---|---|---|
| vOptApplyInfo | 02c88339 / query | 行政审批登记查询读取 V_OPT_APPLY_INFO；仅表示实现来源，不确认其为独立业务实体。 |
| optBaseInfo | c318262e2fc1 / command | 行政审批登记保存 SQL 写入 OPT_BASE_INFO；API TASK_TYPE=G 不代表只读。 |
| optApplyInfo | c318262e2fc1 / command | 同一保存 API 同时写入 OPT_APPLY_INFO；此映射不承诺一对一基数或幂等性。 |

保存前必须重新登录、获取原始默认组及组版本并备份，确认没有新增命名组，使用 PUT 的 baseVersion 乐观锁追加补丁；如遇版本冲突，重新读取并人工核对差异，不能覆盖。保存超时应先读取核验，不能盲目重试；只验证草稿，不调用发布。

## 全量分组与后续处理

表名前缀只用于排审阅顺序；不能据此自动删除平台表或把视图强制归并。API 线索来自已抓取 SQL 文本中的表名，过滤到设计内真实表名，但仍可能有动态 SQL、CTE 别名等漏检或误匹配，不能直接批量生成动作。没有线索不代表没有业务用途。

- 其他业务候选：147 个。
- 平台/流程候选：41 个。
- 审批试点：3 个。
- 视图候选：36 个。

审批试点优先确认：OPT_BASE_INFO/OPT_APPLY_INFO 的业务边界、DJ_ID 关系基数、查询视图是否仅为读模型；写入契约、权限、动态流程选择仍按 [业务映射确认单](approval-business-mapping.md) 审阅。只有经业务确认的元素才可变更为 verified，并记录确认人和时间。

以下每个对象均保留 102、103 两条原始诊断；三个审批对象的 102 已经服务端复验消除，其余诊断仍保留。完整机器可读记录见 [审阅JSON](ontology-diagnostic-review.json)。

| 对象 | 来源表 | 审阅分组 | API线索 | 处理事项 |
|---|---|---|---|---|
| blankCert | BLANK_CERT | 其他业务候选 | 9b3d7e14 空白证使用保存<br>ad12ef34 空白证申请审核<br>ca1e6002 空白证作废保存<br>d69a496a 空白证入库保存<br>e4ae77b2 空白证类型选项_带额度<br>f0a1b2c3 空白证申请超期撤回 | 按API线索核实对象边界、读写行为与页面映射 |
| blankCertApplication | BLANK_CERT_APPLICATION | 其他业务候选 | ad12ef34 空白证申请审核<br>b0e1c2d3 空白证申请出库<br>c5f0b8ec 空白证申请保存<br>c8d4e2a1 空白证申请撤销<br>f0a1b2c3 空白证申请超期撤回 | 按API线索核实对象边界、读写行为与页面映射 |
| blankCertApplicationDetail | BLANK_CERT_APPLICATION_DETAIL | 其他业务候选 | a5b7c9d0 空白证申请查询<br>ad12ef34 空白证申请审核<br>c5f0b8ec 空白证申请保存<br>c8d4e2a1 空白证申请撤销<br>e0d1c2b3 空白证申请导出数据<br>e6d7c8b1 空白证超期申请记录查询<br>f0a1b2c3 空白证申请超期撤回 | 按API线索核实对象边界、读写行为与页面映射 |
| blankCertCancel | BLANK_CERT_CANCEL | 其他业务候选 | f0a1b2c3 空白证申请超期撤回 | 按API线索核实对象边界、读写行为与页面映射 |
| blankCertInstock | BLANK_CERT_INSTOCK | 其他业务候选 | 7c97fab4 空白证入库查询<br>d69a496a 空白证入库保存 | 按API线索核实对象边界、读写行为与页面映射 |
| applyUserinfo | APPLY_USERINFO | 其他业务候选 | 24b03bcd2516 企业密码重置<br>8260f771 企业注册审核查询<br>9f130bf2 企业密码修改查询<br>a9bd2f067d59 企业注册审核保存 | 按API线索核实对象边界、读写行为与页面映射 |
| appsms | APPSMS | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| appsmsservice | APPSMSSERVICE | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| bnInfApply | BN_INF_APPLY | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| bnInfApplyProcess | BN_INF_APPLY_PROCESS | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| bnInfApplyResult | BN_INF_APPLY_RESULT | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| dataenterprise | B_DATAENTERPRISE | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| dataindividual | B_DATAINDIVIDUAL | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| power | B_POWER | 其他业务候选 | 07416a05 权力发布查询 | 按API线索核实对象边界、读写行为与页面映射 |
| powerchglog | B_POWERCHGLOG | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| powerchgprocess | B_POWERCHGPROCESS | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| powerstatechglog | B_POWERSTATECHGLOG | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| suppower | B_SUPPOWER | 其他业务候选 | 279e18b3 行政审批业务统计查询<br>4eb2aff0 权力大项维护查询<br>5af6a8de 市行政审批业务统计查询<br>a9f27f1d 权力大项发布查询<br>c8f31a1e 行政审批业务统计导出<br>c8f31a1f 市行政审批业务统计导出<br>f6c9a1d2b3e4 权力大项维护状态变更 | 按API线索核实对象边界、读写行为与页面映射 |
| generalModuleParam | C_GENERAL_MODULE_PARAM | 其他业务候选 | b93cf98f 通用运行模块配置查询 | 按API线索核实对象边界、读写行为与页面映射 |
| powerOptInfo | C_POWER_OPT_INFO | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| powerOrgInfo | C_POWER_ORG_INFO | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| dataExchangeLog | DATA_EXCHANGE_LOG | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| departmentattribute | DEPARTMENTATTRIBUTE | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| document | DOCUMENT | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| documentFile | DOCUMENT_FILE | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| accessLog | F_ACCESS_LOG | 平台/流程候选 | 尚无线索 | 核实是否应纳入业务本体；保留为来源或独立技术本体的方案待确认 |
| addressBook | F_ADDRESS_BOOK | 平台/流程候选 | 尚无线索 | 核实是否应纳入业务本体；保留为来源或独立技术本体的方案待确认 |
| datacatalog | F_DATACATALOG | 平台/流程候选 | 16908e04 数据字典管理查询 | 核实是否应纳入业务本体；保留为来源或独立技术本体的方案待确认 |
| datadictionary | F_DATADICTIONARY | 平台/流程候选 | 16908e04 数据字典管理查询<br>63597be5 系统业务查询<br>af55e6ec 信访办理统计查询<br>bcdae391 模版管理查询<br>c8f31a21 信访办理统计导出 | 核实是否应纳入业务本体；保留为来源或独立技术本体的方案待确认 |
| evaluation | F_EVALUATION | 平台/流程候选 | 尚无线索 | 核实是否应纳入业务本体；保留为来源或独立技术本体的方案待确认 |
| optdef | F_OPTDEF | 平台/流程候选 | 尚无线索 | 核实是否应纳入业务本体；保留为来源或独立技术本体的方案待确认 |
| optflownoinfo | F_OPTFLOWNOINFO | 平台/流程候选 | 尚无线索 | 核实是否应纳入业务本体；保留为来源或独立技术本体的方案待确认 |
| optflownopool | F_OPTFLOWNOPOOL | 平台/流程候选 | 尚无线索 | 核实是否应纳入业务本体；保留为来源或独立技术本体的方案待确认 |
| optinfo | F_OPTINFO | 平台/流程候选 | 5999b6c7 系统日志查询 | 核实是否应纳入业务本体；保留为来源或独立技术本体的方案待确认 |
| optLog | F_OPT_LOG | 平台/流程候选 | 尚无线索 | 核实是否应纳入业务本体；保留为来源或独立技术本体的方案待确认 |
| optRunRec | F_OPT_RUN_REC | 平台/流程候选 | 尚无线索 | 核实是否应纳入业务本体；保留为来源或独立技术本体的方案待确认 |
| optVariable | F_OPT_VARIABLE | 平台/流程候选 | 尚无线索 | 核实是否应纳入业务本体；保留为来源或独立技术本体的方案待确认 |
| queued | F_QUEUED | 平台/流程候选 | 尚无线索 | 核实是否应纳入业务本体；保留为来源或独立技术本体的方案待确认 |
| roleinfo | F_ROLEINFO | 平台/流程候选 | ef5f779c 角色定义查询 | 核实是否应纳入业务本体；保留为来源或独立技术本体的方案待确认 |
| rolepower | F_ROLEPOWER | 平台/流程候选 | 尚无线索 | 核实是否应纳入业务本体；保留为来源或独立技术本体的方案待确认 |
| unitinfo | F_UNITINFO | 平台/流程候选 | 07416a05 权力发布查询<br>0a8126e8 部门用户管理查询<br>27416c49 下属部门管理查询<br>59604a93 机构管理查询<br>8260f771 企业注册审核查询<br>c7968737 用户管理查询<br>edce99e0 权力库管理查询 | 核实是否应纳入业务本体；保留为来源或独立技术本体的方案待确认 |
| userinfo | F_USERINFO | 平台/流程候选 | 05573b5a 用户拓展信息查询<br>0a8126e8 部门用户管理查询<br>5999b6c7 系统日志查询<br>c7968737 用户管理查询<br>c8f31a09 用户拓展信息详情 | 核实是否应纳入业务本体；保留为来源或独立技术本体的方案待确认 |
| userrole | F_USERROLE | 平台/流程候选 | 尚无线索 | 核实是否应纳入业务本体；保留为来源或独立技术本体的方案待确认 |
| usersetting | F_USERSETTING | 平台/流程候选 | 尚无线索 | 核实是否应纳入业务本体；保留为来源或独立技术本体的方案待确认 |
| userunit | F_USERUNIT | 平台/流程候选 | 05573b5a 用户拓展信息查询<br>0a8126e8 部门用户管理查询<br>c7968737 用户管理查询<br>c8f31a09 用户拓展信息详情 | 核实是否应纳入业务本体；保留为来源或独立技术本体的方案待确认 |
| userBindzww | F_USER_BINDZWW | 平台/流程候选 | 尚无线索 | 核实是否应纳入业务本体；保留为来源或独立技术本体的方案待确认 |
| window | F_WINDOW | 平台/流程候选 | 尚无线索 | 核实是否应纳入业务本体；保留为来源或独立技术本体的方案待确认 |
| winUser | F_WIN_USER | 平台/流程候选 | 尚无线索 | 核实是否应纳入业务本体；保留为来源或独立技术本体的方案待确认 |
| monitorSupervise | MONITOR_SUPERVISE | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| monitorSuperviseReply | MONITOR_SUPERVISE_REPLY | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| monitorSuperviseResult | MONITOR_SUPERVISE_RESULT | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| addressbooks | M_ADDRESSBOOKS | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| applicant | M_APPLICANT | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| apply | M_APPLY | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| applydoc | M_APPLYDOC | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| applylog | M_APPLYLOG | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| applyprocess | M_APPLYPROCESS | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| applyresult | M_APPLYRESULT | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| applyresultlog | M_APPLYRESULTLOG | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| certificatefileneed | M_CERTIFICATEFILENEED | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| collarrecord | M_COLLARRECORD | 其他业务候选 | ebb15883 领用记录查询 | 按API线索核实对象边界、读写行为与页面映射 |
| collarrecordFile | M_COLLARRECORD_FILE | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| outway | M_OUTWAY | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| outwaycalc | M_OUTWAYCALC | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| outwayparam | M_OUTWAYPARAM | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| supervisebasic | M_SUPERVISEBASIC | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| superviselog | M_SUPERVISELOG | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| supervisereply | M_SUPERVISEREPLY | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| superviseresult | M_SUPERVISERESULT | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| tracklog | M_TRACKLOG | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| oaWorkingTime | OA_WORKING_TIME | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| oaWorkDay | OA_WORK_DAY | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| optAcceptanceInfo | OPT_ACCEPTANCE_INFO | 其他业务候选 | 79712bf8 受理预警查询 | 按API线索核实对象边界、读写行为与页面映射 |
| optApplyInfo | OPT_APPLY_INFO | 审批试点 | 3d5aac15afa6 行政审批登记删除<br>79712bf8 受理预警查询<br>9b0a823b 补正预警查询<br>af55e6ec 信访办理统计查询<br>c318262e2fc1 行政审批登记保存<br>c8f31a21 信访办理统计导出<br>fe988f83 收件预警查询 | 投影已保存、102已消除；103仍待确认 |
| optApplyInfoAssess | OPT_APPLY_INFO_ASSESS | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| optApplyInfoNet | OPT_APPLY_INFO_NET | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| optApplyInfoNetStation | OPT_APPLY_INFO_NET_STATION | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| optArrived | OPT_ARRIVED | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| optAuctionCancel | OPT_AUCTION_CANCEL | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| optBaseInfo | OPT_BASE_INFO | 审批试点 | 032fae383093 行政审批流程发起<br>3d5aac15afa6 行政审批登记删除<br>af55e6ec 信访办理统计查询<br>c318262e2fc1 行政审批登记保存<br>c8f31a21 信访办理统计导出<br>e21d3a58 电子钥匙删除 | 投影已保存、102已消除；103仍待确认 |
| optBaseInfoNet | OPT_BASE_INFO_NET | 其他业务候选 | c2b63fdd 电子钥匙预受理查询<br>c8f31a13 电子钥匙预受理详情<br>e21d3a58 电子钥匙删除 | 按API线索核实对象边界、读写行为与页面映射 |
| optCheckresultRecord | OPT_CHECKRESULT_RECORD | 其他业务候选 | 79712bf8 受理预警查询<br>9b0a823b 补正预警查询<br>fe988f83 收件预警查询 | 按API线索核实对象边界、读写行为与页面映射 |
| optCitymaterialSeal | OPT_CITYMATERIAL_SEAL | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| optCityAcceptance | OPT_CITY_ACCEPTANCE | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| optCityExamine | OPT_CITY_EXAMINE | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| optCityPrint | OPT_CITY_PRINT | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| optCommissionPrint | OPT_COMMISSION_PRINT | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| optCommonProblem | OPT_COMMON_PROBLEM | 其他业务候选 | c8f31a03 常见问题详情<br>c8f31a04 常见问题回复保存<br>c8f31a05 常见问题删除<br>f13e8efa 常见问题查询 | 按API线索核实对象边界、读写行为与页面映射 |
| optConfirmReceipt | OPT_CONFIRM_RECEIPT | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| optCorrection | OPT_CORRECTION | 其他业务候选 | fe988f83 收件预警查询 | 按API线索核实对象边界、读写行为与页面映射 |
| optDigitialCheck | OPT_DIGITIAL_CHECK | 其他业务候选 | e21d3a58 电子钥匙删除 | 按API线索核实对象边界、读写行为与页面映射 |
| optDigitialKey | OPT_DIGITIAL_KEY | 其他业务候选 | 36a09522 电子钥匙统计查询<br>3e0d0a58 电子钥匙删除查询<br>c8f31a15 电子钥匙受理详情<br>c8f31a17 电子钥匙受理新增保存<br>c8f31a22 电子钥匙统计导出<br>c8f31a34 电子钥匙查询统计导出<br>d47af09d 电子钥匙查询统计查询<br>de28cd0b 电子钥匙受理查询<br>e21d3a58 电子钥匙删除 | 按API线索核实对象边界、读写行为与页面映射 |
| optDigitialKeyMaterial | OPT_DIGITIAL_KEY_MATERIAL | 其他业务候选 | e21d3a58 电子钥匙删除 | 按API线索核实对象边界、读写行为与页面映射 |
| optDigitialKeyNet | OPT_DIGITIAL_KEY_NET | 其他业务候选 | c8f31a13 电子钥匙预受理详情<br>c8f31a19 电子钥匙预受理审查保存<br>e21d3a58 电子钥匙删除 | 按API线索核实对象边界、读写行为与页面映射 |
| optDigitialKeyRecord | OPT_DIGITIAL_KEY_RECORD | 其他业务候选 | c8f31a33 电子钥匙导入<br>cb7ab18d 电子钥匙导入查询查询 | 按API线索核实对象边界、读写行为与页面映射 |
| optDiplomaChange | OPT_DIPLOMA_CHANGE | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| optDispatchCert | OPT_DISPATCH_CERT | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| optDissentHandle | OPT_DISSENT_HANDLE | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| optDobasicMessage | OPT_DOBASIC_MESSAGE | 其他业务候选 | e21d3a58 电子钥匙删除 | 按API线索核实对象边界、读写行为与页面映射 |
| optDocMaking | OPT_DOC_MAKING | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| optDoubleItems | OPT_DOUBLE_ITEMS | 其他业务候选 | 249b7e3e 两用物项受理查询<br>c8f31a26 两用物项受理详情<br>c8f31a27 两用物项受理保存<br>c8f31a28 两用物项受理删除<br>c8f31a29 两用物项受理导出 | 按API线索核实对象边界、读写行为与页面映射 |
| optDoPermission | OPT_DO_PERMISSION | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| optDribblewareNotice | OPT_DRIBBLEWARE_NOTICE | 其他业务候选 | 9b0a823b 补正预警查询 | 按API线索核实对象边界、读写行为与页面映射 |
| optDribblewareRecord | OPT_DRIBBLEWARE_RECORD | 其他业务候选 | 9b0a823b 补正预警查询 | 按API线索核实对象边界、读写行为与页面映射 |
| optEnterpriseFile | OPT_ENTERPRISE_FILE | 其他业务候选 | 3fdc89c4 企业信息审核查询<br>b4e6c2a98173 企业信息审核保存 | 按API线索核实对象边界、读写行为与页面映射 |
| optEnterpriseKu | OPT_ENTERPRISE_KU | 其他业务候选 | 8260f771 企业注册审核查询 | 按API线索核实对象边界、读写行为与页面映射 |
| optEnterpriseKuTemporary | OPT_ENTERPRISE_KU_TEMPORARY | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| optExamineSituation | OPT_EXAMINE_SITUATION | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| optExpertReview | OPT_EXPERT_REVIEW | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| optExpressMessage | OPT_EXPRESS_MESSAGE | 其他业务候选 | e21d3a58 电子钥匙删除 | 按API线索核实对象边界、读写行为与页面映射 |
| optFiled | OPT_FILED | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| optFiledCatalog | OPT_FILED_CATALOG | 其他业务候选 | 440f2f24 归档目录查询查询<br>c8f31a23 归档目录查询导出 | 按API线索核实对象边界、读写行为与页面映射 |
| optFileinfoFs | OPT_FILEINFO_FS | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| optFinalUsers | OPT_FINAL_USERS | 其他业务候选 | bf20ba1e 最终用户和用途证明受理查询 | 按API线索核实对象边界、读写行为与页面映射 |
| optIdeaInfo | OPT_IDEA_INFO | 其他业务候选 | e21d3a58 电子钥匙删除 | 按API线索核实对象边界、读写行为与页面映射 |
| optIsanyDissent | OPT_ISANY_DISSENT | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| optJointReview | OPT_JOINT_REVIEW | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| optMaterialConfig | OPT_MATERIAL_CONFIG | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| optMaterialSeal | OPT_MATERIAL_SEAL | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| optMaterialShare | OPT_MATERIAL_SHARE | 其他业务候选 | e9796db0 人员材料共享查询 | 按API线索核实对象边界、读写行为与页面映射 |
| optMessageCode | OPT_MESSAGE_CODE | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| optMidCode | OPT_MID_CODE | 其他业务候选 | 77a365cf MID码生成菜单查询<br>c8f31a2e MID码详情<br>c8f31a2f MID码保存<br>c8f31a30 MID码删除<br>c8f31a31 MID码导出 | 按API线索核实对象边界、读写行为与页面映射 |
| optMidCodeRecord | OPT_MID_CODE_RECORD | 其他业务候选 | c8f31a2b MID码导入<br>fef8fa31 MID码导入查询查询 | 按API线索核实对象边界、读写行为与页面映射 |
| optNewlyIdea | OPT_NEWLY_IDEA | 其他业务候选 | e21d3a58 电子钥匙删除 | 按API线索核实对象边界、读写行为与页面映射 |
| optPickupMessage | OPT_PICKUP_MESSAGE | 其他业务候选 | 697a4bd4 收件人信息查询 | 按API线索核实对象边界、读写行为与页面映射 |
| optPointProvince | OPT_POINT_PROVINCE | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| optPrintProvince | OPT_PRINT_PROVINCE | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| optProcAttention | OPT_PROC_ATTENTION | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| optProcInfo | OPT_PROC_INFO | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| optProject | OPT_PROJECT | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| optProvinceFeedback | OPT_PROVINCE_FEEDBACK | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| optProvinceTakeno | OPT_PROVINCE_TAKENO | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| optReleasePublicity | OPT_RELEASE_PUBLICITY | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| optReportProvincial | OPT_REPORT_PROVINCIAL | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| optRiskInfo | OPT_RISK_INFO | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| optSendMessage | OPT_SEND_MESSAGE | 其他业务候选 | b563dd03 发件人信息查询 | 按API线索核实对象边界、读写行为与页面映射 |
| optStuffInfo | OPT_STUFF_INFO | 其他业务候选 | e21d3a58 电子钥匙删除<br>e9796db0 人员材料共享查询 | 按API线索核实对象边界、读写行为与页面映射 |
| optStuffInfoNet | OPT_STUFF_INFO_NET | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| optStuffInfoCopy1 | OPT_STUFF_INFO_copy1 | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| optTelegraphProvince | OPT_TELEGRAPH_PROVINCE | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| optWindowBack | OPT_WINDOW_BACK | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| optWritdef | OPT_WRITDEF | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| optWrittenNotice | OPT_WRITTEN_NOTICE | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| optZwh | OPT_ZWH | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| optZwhReserved | OPT_ZWH_RESERVED | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| fileinfoFs | P_FILEINFO_FS | 其他业务候选 | 27a638e322b2 企业服务表格删除<br>bd2f53a0 企业服务表格管理查询 | 按API线索核实对象边界、读写行为与页面映射 |
| qlInfInter | QL_INF_INTER | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| querycolumn | Q_QUERYCOLUMN | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| querycondition | Q_QUERYCONDITION | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| querymodel | Q_QUERYMODEL | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| suppowerstuffgroup | SUPPOWERSTUFFGROUP | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| suppowerstuffinfo | SUPPOWERSTUFFINFO | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| targettable | TARGETTABLE | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| templateFile | TEMPLATE_FILE | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| tongtimData | TONGTIM_DATA | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| tongtimMsg | TONGTIM_MSG | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| tongtimMsgservice | TONGTIM_MSGSERVICE | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| tongtimMsgtype | TONGTIM_MSGTYPE | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| tongtimMsgBak | TONGTIM_MSG_BAK | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| tongtimTrigger | TONGTIM_TRIGGER | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| transInfo | TRANS_INFO | 其他业务候选 | 57156c4f 消息接收列表查询<br>c8f31a0b 消息详情<br>dec57701 消息发送列表查询 | 按API线索核实对象边界、读写行为与页面映射 |
| transInfoFile | TRANS_INFO_FILE | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| transInfoReply | TRANS_INFO_REPLY | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| transInfoUser | TRANS_INFO_USER | 其他业务候选 | 57156c4f 消息接收列表查询 | 按API线索核实对象边界、读写行为与页面映射 |
| ywblAttachment | T_YWBL_ATTACHMENT | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| userBusinessscope | USER_BUSINESSSCOPE | 其他业务候选 | 05573b5a 用户拓展信息查询<br>c8f31a09 用户拓展信息详情 | 按API线索核实对象边界、读写行为与页面映射 |
| wfActionLog | WF_ACTION_LOG | 平台/流程候选 | 尚无线索 | 核实是否应纳入业务本体；保留为来源或独立技术本体的方案待确认 |
| wfActionTask | WF_ACTION_TASK | 平台/流程候选 | 尚无线索 | 核实是否应纳入业务本体；保留为来源或独立技术本体的方案待确认 |
| wfFlowDefine | WF_FLOW_DEFINE | 平台/流程候选 | 尚无线索 | 核实是否应纳入业务本体；保留为来源或独立技术本体的方案待确认 |
| wfFlowInstance | WF_FLOW_INSTANCE | 平台/流程候选 | 7a44e384 流程实例管理查询<br>8bd1cc2e 任务管理查询<br>9821ef5e 暂缓列表查询 | 核实是否应纳入业务本体；保留为来源或独立技术本体的方案待确认 |
| wfFlowStage | WF_FLOW_STAGE | 平台/流程候选 | 尚无线索 | 核实是否应纳入业务本体；保留为来源或独立技术本体的方案待确认 |
| wfFlowVariable | WF_FLOW_VARIABLE | 平台/流程候选 | 尚无线索 | 核实是否应纳入业务本体；保留为来源或独立技术本体的方案待确认 |
| wfManageAction | WF_MANAGE_ACTION | 平台/流程候选 | 尚无线索 | 核实是否应纳入业务本体；保留为来源或独立技术本体的方案待确认 |
| wfNode | WF_NODE | 平台/流程候选 | 8bd1cc2e 任务管理查询<br>9821ef5e 暂缓列表查询 | 核实是否应纳入业务本体；保留为来源或独立技术本体的方案待确认 |
| wfNodeInstance | WF_NODE_INSTANCE | 平台/流程候选 | 8bd1cc2e 任务管理查询<br>9821ef5e 暂缓列表查询 | 核实是否应纳入业务本体；保留为来源或独立技术本体的方案待确认 |
| wfOrganize | WF_ORGANIZE | 平台/流程候选 | 尚无线索 | 核实是否应纳入业务本体；保留为来源或独立技术本体的方案待确认 |
| wfRoleRelegate | WF_ROLE_RELEGATE | 平台/流程候选 | fa53ce80 任务委托查询 | 核实是否应纳入业务本体；保留为来源或独立技术本体的方案待确认 |
| wfStageInstance | WF_STAGE_INSTANCE | 平台/流程候选 | 尚无线索 | 核实是否应纳入业务本体；保留为来源或独立技术本体的方案待确认 |
| wfTeam | WF_TEAM | 平台/流程候选 | 尚无线索 | 核实是否应纳入业务本体；保留为来源或独立技术本体的方案待确认 |
| wfTransition | WF_TRANSITION | 平台/流程候选 | 尚无线索 | 核实是否应纳入业务本体；保留为来源或独立技术本体的方案待确认 |
| windowStaffmemo | WINDOW_STAFFMEMO | 其他业务候选 | 8e744638 人员备忘录查询<br>c8f31a0d 人员备忘录详情 | 按API线索核实对象边界、读写行为与页面映射 |
| workDay | WORK_DAY | 其他业务候选 | 24712e48 节假日设定保存<br>24712e49 节假日设定删除<br>4ccfe613 节假日设定查询<br>79712bf8 受理预警查询<br>fe988f83 收件预警查询 | 按API线索核实对象边界、读写行为与页面映射 |
| vPowerchange | B_V_POWERCHANGE | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| vPowerinusing | B_V_POWERINUSING | 其他业务候选 | 7102bd46 权力部门关联查询 | 按API线索核实对象边界、读写行为与页面映射 |
| vPowerwithoutlob | B_V_POWERWITHOUTLOB | 其他业务候选 | 9c34fd97 行政审批事项查看查询<br>edce99e0 权力库管理查询 | 按API线索核实对象边界、读写行为与页面映射 |
| vLastvertionflow | F_V_LASTVERTIONFLOW | 平台/流程候选 | a9e0e855ac70 旧流程定义迁移查询<br>c843743b 工作流程定义查询 | 核实是否应纳入业务本体；保留为来源或独立技术本体的方案待确认 |
| vUseroptlist | F_V_USEROPTLIST | 平台/流程候选 | 尚无线索 | 核实是否应纳入业务本体；保留为来源或独立技术本体的方案待确认 |
| vUseroptmoudlelist | F_V_USEROPTMOUDLELIST | 平台/流程候选 | 尚无线索 | 核实是否应纳入业务本体；保留为来源或独立技术本体的方案待确认 |
| vUserroles | F_V_USERROLES | 平台/流程候选 | 尚无线索 | 核实是否应纳入业务本体；保留为来源或独立技术本体的方案待确认 |
| vTracklog | M_V_TRACKLOG | 其他业务候选 | 尚无线索 | 补查动态SQL、跨API调用及页面DATA_STRUCTURE，不能认定为无用对象 |
| vApply | V_APPLY | 视图候选 | 尚无线索 | 核实视图类型、主体对象和稳定主键，评估改为查询投影 |
| vEnterpriseKuData | V_ENTERPRISE_KU_DATA | 视图候选 | 尚无线索 | 核实视图类型、主体对象和稳定主键，评估改为查询投影 |
| vExpressApply | V_EXPRESS_APPLY | 视图候选 | 54c72e2d 快递信息查询<br>651ce56e 快递信息确认单查询<br>c8f31a07 快递信息详情<br>cd711810 快递信息统计查询 | 核实视图类型、主体对象和稳定主键，评估改为查询投影 |
| vHiOptinfo | V_HI_OPTINFO | 视图候选 | 尚无线索 | 核实视图类型、主体对象和稳定主键，评估改为查询投影 |
| vHiUnitinfo | V_HI_UNITINFO | 视图候选 | 尚无线索 | 核实视图类型、主体对象和稳定主键，评估改为查询投影 |
| vInnerUserTaskList | V_INNER_USER_TASK_LIST | 视图候选 | 尚无线索 | 核实视图类型、主体对象和稳定主键，评估改为查询投影 |
| vMonitorsupervise | V_MONITORSUPERVISE | 视图候选 | 尚无线索 | 核实视图类型、主体对象和稳定主键，评估改为查询投影 |
| vNodeInstdetail | V_NODE_INSTDETAIL | 视图候选 | 尚无线索 | 核实视图类型、主体对象和稳定主键，评估改为查询投影 |
| vOptdef | V_OPTDEF | 视图候选 | 尚无线索 | 核实视图类型、主体对象和稳定主键，评估改为查询投影 |
| vOptAcceptanceInfo | V_OPT_ACCEPTANCE_INFO | 视图候选 | 尚无线索 | 核实视图类型、主体对象和稳定主键，评估改为查询投影 |
| vOptApplyInfo | V_OPT_APPLY_INFO | 审批试点 | 02c88339 行政审批登记查询<br>525d3b3e7ab0 行政审批任务详情<br>737e49fa 行政审批综合查询<br>c30f8c32 双公示信息查询<br>c8f31a11 审批办件详情查询<br>c8f31a1a 行政审批查询导出<br>c8f31a1b 双公示信息导出 | 投影已保存、102已消除；103仍待确认 |
| vOptApplyInfoNet | V_OPT_APPLY_INFO_NET | 视图候选 | 532a8377 许可证书寄送查询 | 核实视图类型、主体对象和稳定主键，评估改为查询投影 |
| vOptApplyInfoSearch | V_OPT_APPLY_INFO_SEARCH | 视图候选 | 12e8598f 加油站日常监督统计查询<br>279e18b3 行政审批业务统计查询<br>2bf123b9 成品油审批项目统计查询<br>3ad0c2ea 对外展会审批项目统计查询<br>5af6a8de 市行政审批业务统计查询<br>78d0155c 拍卖审批项目统计查询<br>8c821aa3 行政审批办件查询查询<br>c8f31a1c 成品油审批项目统计导出<br>c8f31a1d 审批项目统计通用导出<br>c8f31a1e 行政审批业务统计导出<br>c8f31a1f 市行政审批业务统计导出<br>c8f31a20 加油站日常监督统计导出<br>cbf4bc70 外资审批审批项目统计查询<br>d8fdec79 典当审批项目统计查询<br>f0d08d0a 境外投资备案审批项目统计查询<br>f151456b 对外承包工程审批项目统计查询 | 核实视图类型、主体对象和稳定主键，评估改为查询投影 |
| vOptApplyTaskList | V_OPT_APPLY_TASK_LIST | 视图候选 | 79712bf8 受理预警查询<br>9b0a823b 补正预警查询<br>fe988f83 收件预警查询 | 核实视图类型、主体对象和稳定主键，评估改为查询投影 |
| vOptDigitialTaskList | V_OPT_DIGITIAL_TASK_LIST | 视图候选 | a35861b4 电子钥匙待办查询 | 核实视图类型、主体对象和稳定主键，评估改为查询投影 |
| vOptDribblenwareNotice | V_OPT_DRIBBLENWARE_NOTICE | 视图候选 | 尚无线索 | 核实视图类型、主体对象和稳定主键，评估改为查询投影 |
| vOptEnterpriseKu | V_OPT_ENTERPRISE_KU | 视图候选 | 3fdc89c4 企业信息审核查询<br>c8f31a0f 企业信息详情<br>d17218cd 企业信息库查询 | 核实视图类型、主体对象和稳定主键，评估改为查询投影 |
| vOptStuffInfo | V_OPT_STUFF_INFO | 视图候选 | 尚无线索 | 核实视图类型、主体对象和稳定主键，评估改为查询投影 |
| vOrgsuppower | V_ORGSUPPOWER | 视图候选 | 12e8598f 加油站日常监督统计查询<br>2bf123b9 成品油审批项目统计查询<br>3ad0c2ea 对外展会审批项目统计查询<br>43ddfc8d90e5 行政审批流程映射查询<br>78d0155c 拍卖审批项目统计查询<br>c8f31a1c 成品油审批项目统计导出<br>c8f31a1d 审批项目统计通用导出<br>c8f31a20 加油站日常监督统计导出<br>cbf4bc70 外资审批审批项目统计查询<br>d8fdec79 典当审批项目统计查询<br>f0d08d0a 境外投资备案审批项目统计查询<br>f151456b 对外承包工程审批项目统计查询 | 核实视图类型、主体对象和稳定主键，评估改为查询投影 |
| vPowerOptInfo | V_POWER_OPT_INFO | 视图候选 | 尚无线索 | 核实视图类型、主体对象和稳定主键，评估改为查询投影 |
| vPowerOrgInfo | V_POWER_ORG_INFO | 视图候选 | 尚无线索 | 核实视图类型、主体对象和稳定主键，评估改为查询投影 |
| vProcAttention | V_PROC_ATTENTION | 视图候选 | 尚无线索 | 核实视图类型、主体对象和稳定主键，评估改为查询投影 |
| vProcTransUsers | V_PROC_TRANS_USERS | 视图候选 | 尚无线索 | 核实视图类型、主体对象和稳定主键，评估改为查询投影 |
| vQueued | V_QUEUED | 视图候选 | 尚无线索 | 核实视图类型、主体对象和稳定主键，评估改为查询投影 |
| vSrApplyUser | V_SR_APPLY_USER | 视图候选 | 尚无线索 | 核实视图类型、主体对象和稳定主键，评估改为查询投影 |
| vSupervisebasic | V_SUPERVISEBASIC | 视图候选 | 尚无线索 | 核实视图类型、主体对象和稳定主键，评估改为查询投影 |
| vSuperviseBizCommon | V_SUPERVISE_BIZ_COMMON | 视图候选 | 尚无线索 | 核实视图类型、主体对象和稳定主键，评估改为查询投影 |
| vSuperviseOnwork | V_SUPERVISE_ONWORK | 视图候选 | 尚无线索 | 核实视图类型、主体对象和稳定主键，评估改为查询投影 |
| vSuppowerwithoutlob | V_SUPPOWERWITHOUTLOB | 视图候选 | 尚无线索 | 核实视图类型、主体对象和稳定主键，评估改为查询投影 |
| vSuppowerwithoutopt | V_SUPPOWERWITHOUTOPT | 视图候选 | 尚无线索 | 核实视图类型、主体对象和稳定主键，评估改为查询投影 |
| vUserTaskList | V_USER_TASK_LIST | 视图候选 | 尚无线索 | 核实视图类型、主体对象和稳定主键，评估改为查询投影 |
| vUserTaskListAll | V_USER_TASK_LIST_ALL | 视图候选 | 尚无线索 | 核实视图类型、主体对象和稳定主键，评估改为查询投影 |
| vUserTaskListCommon | V_USER_TASK_LIST_COMMON | 视图候选 | 尚无线索 | 核实视图类型、主体对象和稳定主键，评估改为查询投影 |
| vUserTaskListSupervise | V_USER_TASK_LIST_SUPERVISE | 视图候选 | 尚无线索 | 核实视图类型、主体对象和稳定主键，评估改为查询投影 |
| vUserTaskListSuperviseOld | V_USER_TASK_LIST_SUPERVISE_OLD | 视图候选 | 尚无线索 | 核实视图类型、主体对象和稳定主键，评估改为查询投影 |
| vUserTransaffair | V_USER_TRANSAFFAIR | 视图候选 | 尚无线索 | 核实视图类型、主体对象和稳定主键，评估改为查询投影 |
| vUserUnits | V_USER_UNITS | 视图候选 | 尚无线索 | 核实视图类型、主体对象和稳定主键，评估改为查询投影 |

## 实测与回溯

- `OntologyPilotSourceTest,OntologyCloseoutTest`：8 tests，0 failures/errors/skipped。
- 原始草稿、保存响应与前后完整诊断备份位于 `locode-platform-core/target/ontology-triage-1789047233990/`；target 会被 clean 删除，长期留存时需自行归档。审阅 JSON 记录备份 SHA-256。
- 全量 454 条原始诊断均已按 code/path 与清单对账；这表示完成审阅分流，不代表全部解决。
- VPN 中断曾阻塞 Redis 会话保存；恢复后旧 MySQL 连接仍慢，确认 revision 3 保存成功后重启测试后端，再完成读回和校验。启动与测试命令见 [测试环境信息](../../../platform/Description/测试环境信息.md)。

最终复用脚本完整实跑通过：真实登录 HTTP 200/code=0、匿名访问 HTTP 401、草稿 revision=3、校验 451 条；MCP 初始化及工具列表成功，ontology_validate / ontology_summary 均 isError=false，脚本 passed=true、退出码 0。现有已发布版本仍为 2。
