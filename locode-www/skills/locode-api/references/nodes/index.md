# Gateway Node Index

Read this index first. After deciding which Gateway nodes an API needs, read only the listed node contract files for those node kinds.

Generated from `packages/schema/contracts/gateway`. Total node contracts: 99.

## gateway-data

- `es-query` -> `gateway-data/es-query.md` - 执行 Elasticsearch 查询; ports: params:in:object, result:out:array
- `es-write` -> `gateway-data/es-write.md` - 写入数据到 Elasticsearch; ports: data:in:object, result:out:object
- `redis-read` -> `gateway-data/redis-read.md` - 从 Redis 读取数据; ports: key:in:string, value:out:any
- `redis-write` -> `gateway-data/redis-write.md` - 写入数据到 Redis; ports: data:in:object, result:out:object

## gateway-data-proc

- `append` -> `gateway-data-proc/append.md` - 在指定的数据集中添加新的属性或修改属性; ports: input:in:array, output:out:array
- `assignment` -> `gateway-data-proc/assignment.md` - 给一个已存在的数据集进行赋值; ports: input:in:any, output:out:any
- `check` -> `gateway-data-proc/check.md` - 对数据集中的数据按照规则进行校验，返回校验不通过的数据和错误信息; ports: input:in:array, output:out:array
- `compare` -> `gateway-data-proc/compare.md` - 比较两个数据集之间的变化; ports: old:in:array, new:in:array, output:out:object
- `cross-table` -> `gateway-data-proc/cross-table.md` - 交叉制表，主要功能是行转列; ports: input:in:array, output:out:array
- `decipher` -> `gateway-data-proc/decipher.md` - 对数据进行解密; ports: input:in:any, output:out:any
- `define-data` -> `gateway-data-proc/define-data.md` - 根据描述语言生成一个新的数据集; ports: output:out:object
- `desensitize` -> `gateway-data-proc/desensitize.md` - 对数据中的敏感数据进行脱敏操作; ports: input:in:array, output:out:array
- `encrypt` -> `gateway-data-proc/encrypt.md` - 对数据进行对称加密; ports: input:in:any, output:out:any
- `filter` -> `gateway-data-proc/filter.md` - 通过对指定数据集的数据筛选，生成新的数据集; ports: input:in:array, output:out:array
- `htmlParse` -> `gateway-data-proc/htmlparse.md` - 按CSS/XPath选择器从HTML文本中抽取结构化数据; ports: html:in:string, rows:out:array
- `inter-line` -> `gateway-data-proc/inter-line.md` - 类似 Oracle lag/lead 函数，在同一分组中按排序进行跨行操作; ports: input:in:array, output:out:array
- `intersect` -> `gateway-data-proc/intersect.md` - 求出两个集合的交集数据，按主键比较; ports: left:in:array, right:in:array, output:out:array
- `join` -> `gateway-data-proc/join.md` - 类似数据库 JOIN 操作，对两个数据集进行左右连接; ports: left:in:array, right:in:array, output:out:array
- `map` -> `gateway-data-proc/map.md` - 将数据集中的内容通过表达式映射生成新的数据集; ports: input:in:array, output:out:array
- `minus` -> `gateway-data-proc/minus.md` - 求两个集合的差集数据，筛选主数据中主键不在从数据集中的记录; ports: main:in:array, sub:in:array, output:out:array
- `script` -> `gateway-data-proc/script.md` - 利用 Nashorn（Java 嵌入式 JavaScript 引擎）通过 JS 脚本进行处理; ports: input:in:any, output:out:any
- `signature` -> `gateway-data-proc/signature.md` - 对文件或数据进行数字签名与验签，支持 SM2_WITH_SM3 算法; ports: input:in:any, output:out:any
- `sort` -> `gateway-data-proc/sort.md` - 将指定的数据根据排序字段进行排序; ports: input:in:array, output:out:array
- `sort-as-tree` -> `gateway-data-proc/sort-as-tree.md` - 按照父子关系进行树形排序，生成深度优先遍历的列表; ports: input:in:array, output:out:array
- `stat` -> `gateway-data-proc/stat.md` - 对列表数据集进行分组统计，类似 SQL 的 GROUP BY; ports: input:in:array, output:out:array
- `to-tree` -> `gateway-data-proc/to-tree.md` - 将列表数据转换为树形结构的数据集; ports: input:in:array, output:out:array
- `union` -> `gateway-data-proc/union.md` - 把两个数据集合并成一个新的数据集; ports: left:in:array, right:in:array, output:out:array

## gateway-database

- `commit` -> `gateway-database/commit.md` - 手动事务操作，支持提交或回滚数据库操作; ports: input:in:any, output:out:any
- `query` -> `gateway-database/query.md` - 根据元数据对象查询，支持单个对象查询和列表查询; ports: params:in:object, result:out:any
- `sql-query` -> `gateway-database/sql-query.md` - 执行 SQL 查询语句; ports: params:in:object, rows:out:array
- `sql-run` -> `gateway-database/sql-run.md` - 执行 update、insert、delete 或存储过程调用; ports: params:in:object, result:out:object
- `sql-write` -> `gateway-database/sql-write.md` - 将指定的数据写入到关系型数据库的特定表中; ports: data:in:array, result:out:object
- `update` -> `gateway-database/update.md` - 根据元数据中的表结构自动更新数据库，支持级联更新; ports: data:in:object, result:out:object

## gateway-endpoints

- `end` -> `gateway-endpoints/end.md` - API 出口节点，返回执行结果; ports: result:in:any
- `start` -> `gateway-endpoints/start.md` - API 入口节点，接收请求参数; ports: request:out:object

## gateway-file

- `chart-image` -> `gateway-file/chart-image.md` - 生成图表图片; ports: data:in:array, image:out:any
- `csv-read` -> `gateway-file/csv-read.md` - 读取 CSV 文件; ports: file:in:any, data:out:array
- `csv-write` -> `gateway-file/csv-write.md` - 写入 CSV 文件; ports: data:in:array, file:out:any
- `excel-in` -> `gateway-file/excel-in.md` - 读取 Excel 文件; ports: file:in:any, data:out:array
- `excel-out` -> `gateway-file/excel-out.md` - 写入 Excel 文件; ports: data:in:array, file:out:any
- `file-auth` -> `gateway-file/file-auth.md` - 文件权限鉴权; ports: file:in:any, user:in:object, result:out:object
- `file-check` -> `gateway-file/file-check.md` - 检查文件; ports: file:in:any, result:out:object
- `file-delete` -> `gateway-file/file-delete.md` - 删除文件; ports: file:in:any, result:out:object
- `file-load` -> `gateway-file/file-load.md` - 加载文件内容; ports: file:in:any, content:out:any
- `file-merge` -> `gateway-file/file-merge.md` - 合并多个文件; ports: files:in:array, file:out:any
- `file-save` -> `gateway-file/file-save.md` - 保存文件; ports: file:in:any, content:in:any, result:out:object
- `ftp-download` -> `gateway-file/ftp-download.md` - 从 FTP 下载文件; ports: path:in:string, file:out:any
- `ftp-upload` -> `gateway-file/ftp-upload.md` - 上传文件到 FTP; ports: file:in:any, result:out:object
- `mark-shade` -> `gateway-file/mark-shade.md` - 标记数据区域; ports: input:in:array, output:out:array
- `obj-read` -> `gateway-file/obj-read.md` - 读取序列化对象; ports: file:in:any, object:out:object
- `obj-write` -> `gateway-file/obj-write.md` - 写入序列化对象; ports: object:in:object, file:out:any
- `qr-code` -> `gateway-file/qr-code.md` - 生成二维码; ports: data:in:string, image:out:any
- `report` -> `gateway-file/report.md` - 生成报表文件; ports: data:in:object, file:out:any
- `sqlite-in` -> `gateway-file/sqlite-in.md` - 从 SQLite 读取; ports: params:in:object, data:out:array
- `sqlite-out` -> `gateway-file/sqlite-out.md` - 输出到 SQLite; ports: data:in:array, result:out:object
- `to-pdf` -> `gateway-file/to-pdf.md` - 转换为 PDF 文件; ports: file:in:any, pdf:out:any
- `zip` -> `gateway-file/zip.md` - 压缩或解压文件; ports: input:in:any, output:out:any

## gateway-flow

- `branch` -> `gateway-flow/branch.md` - 根据条件走不同路径; ports: condition:in:any, true:out:any, false:out:any
- `loop-break` -> `gateway-flow/loop-break.md` - 提前结束循环并跳到循环外继续执行; ports: input:in:any, output:out:any
- `loop-continue` -> `gateway-flow/loop-continue.md` - 跳过当前剩余步骤，直接进入下一次循环; ports: input:in:any, output:out:any
- `loop-end` -> `gateway-flow/loop-end.md` - 结束当前循环体并输出汇总结果; ports: input:in:any, output:out:any
- `loop-start` -> `gateway-flow/loop-start.md` - 开始遍历数组或集合，并把当前项送入循环体; ports: items:in:array, item:out:any

## gateway-data-hub

- `record-match` -> `gateway-data-hub/record-match.md` - 可解释的相似记录候选匹配，输出加权总分与字段分；不写表、不生成黄金记录; ports: left:in:array, right:in:array, matched:out:object
- `schema-inspect` -> `gateway-data-hub/schema-inspect.md` - 探查数据源的表/视图、列、主键、外键、索引结构；只读，不依赖元数据表; ports: params:in:object, result:out:object
- `sql-analyze` -> `gateway-data-hub/sql-analyze.md` - 对 SQL 文本做纯计算的语义/引用分析，支持参数驱动 SQL 增强语法；不执行 SQL; ports: params:in:object, result:out:object
- `job-context` -> `gateway-data-hub/job-context.md` - 读写作业运行上下文（businessDate/runId/watermark/progress/variables）；仅在作业运行中可用; ports: params:in:object, value:out:any

## gateway-http

- `call-module` -> `gateway-http/call-module.md` - 调用指定子 API 并返回结果数据集; ports: params:in:object, result:out:any
- `http` -> `gateway-http/http.md` - 调用第三方 HTTP(S) REST 服务; ports: request:in:object, response:out:object

## gateway-system

- `basic-data-migration` -> `gateway-system/basic-data-migration.md` - 按对象、目录及筛选范围预览和异步迁移，自动补齐前置；scope + planDigest 绑定预检，展示预测与实际快照；rulesPreview/rulesSave 支持 presets + decisions，返回目录/明细模拟统计及数据版本绑定 receipt，保存后统一预检；pause/resume/stop 使用 runId + controlVersion + commandId；configure: rootPlacements[源根]={mode:ROOT} 表示无父机构迁入，{mode:PARENT,parentUnit:目标编码} 表示迁入已有机构下；roots 为原有显式绑定，preserveRootAttributes=true 保留绑定目标资料；仅目标租户管理员可用; ports: params:in:object, result:out:object
- `dictionary` -> `gateway-system/dictionary.md` - 数据字典操作; ports: params:in:object, data:out:array
- `log-query` -> `gateway-system/log-query.md` - 查询日志; ports: params:in:object, logs:out:array
- `log-write` -> `gateway-system/log-write.md` - 写入日志; ports: log:in:object, result:out:object
- `notice` -> `gateway-system/notice.md` - 发送通知; ports: notice:in:object, result:out:object
- `serial-number` -> `gateway-system/serial-number.md` - 生成流水号; ports: params:in:object, serialNo:out:string
- `session-data` -> `gateway-system/session-data.md` - 会话数据操作; ports: data:in:object, result:out:object
- `unit-filter` -> `gateway-system/unit-filter.md` - 按单位筛选; ports: params:in:object, units:out:array
- `unit-manager` -> `gateway-system/unit-manager.md` - 管理单位; ports: unit:in:object, result:out:object
- `user-filter` -> `gateway-system/user-filter.md` - 按用户筛选; ports: params:in:object, users:out:array
- `user-manager` -> `gateway-system/user-manager.md` - 管理用户; ports: user:in:object, result:out:object
- `user-role-m` -> `gateway-system/user-role-m.md` - 管理用户角色; ports: data:in:object, result:out:object
- `user-role-q` -> `gateway-system/user-role-q.md` - 查询用户角色; ports: params:in:object, roles:out:array
- `user-unit-m` -> `gateway-system/user-unit-m.md` - 管理用户单位; ports: data:in:object, result:out:object
- `user-unit-q` -> `gateway-system/user-unit-q.md` - 查询用户单位; ports: params:in:object, units:out:array
- `work-calendar` -> `gateway-system/work-calendar.md` - 工作日历操作; ports: params:in:object, calendar:out:object

## gateway-workflow

- `create-flow` -> `gateway-workflow/create-flow.md` - 创建新流程实例; ports: params:in:object, flowId:out:string
- `flow-dispatch` -> `gateway-workflow/flow-dispatch.md` - 流程分发; ports: flowId:in:string, result:out:object
- `flow-runtime` -> `gateway-workflow/flow-runtime.md` - 流程运行时操作; ports: flowId:in:string, result:out:object
- `flow-script` -> `gateway-workflow/flow-script.md` - 流程脚本运行，支持在流程中执行自定义脚本; ports: input:in:object, output:out:object
- `flow-status` -> `gateway-workflow/flow-status.md` - 获取流程状态; ports: flowId:in:string, status:out:object
- `submit-flow` -> `gateway-workflow/submit-flow.md` - 提交流程实例; ports: flowId:in:string, result:out:object
- `task-list` -> `gateway-workflow/task-list.md` - 获取任务列表; ports: params:in:object, tasks:out:array
- `task-manager` -> `gateway-workflow/task-manager.md` - 管理任务; ports: task:in:object, result:out:object

## gateway-data

- `es-query` -> `gateway-data/es-query.md` - 执行 Elasticsearch 查询; ports: params:in:object, result:out:array
- `es-write` -> `gateway-data/es-write.md` - 写入数据到 Elasticsearch; ports: data:in:object, result:out:object
- `redis-read` -> `gateway-data/redis-read.md` - 从 Redis 读取数据; ports: key:in:string, value:out:any
- `redis-write` -> `gateway-data/redis-write.md` - 写入数据到 Redis; ports: data:in:object, result:out:object

## gateway-data-proc

- `append` -> `gateway-data-proc/append.md` - 在指定的数据集中添加新的属性或修改属性; ports: input:in:array, output:out:array
- `assignment` -> `gateway-data-proc/assignment.md` - 给一个已存在的数据集进行赋值; ports: input:in:any, output:out:any
- `check` -> `gateway-data-proc/check.md` - 对数据集中的数据按照规则进行校验，返回校验不通过的数据和错误信息; ports: input:in:array, output:out:array
- `compare` -> `gateway-data-proc/compare.md` - 比较两个数据集之间的变化; ports: old:in:array, new:in:array, output:out:object
- `cross-table` -> `gateway-data-proc/cross-table.md` - 交叉制表，主要功能是行转列; ports: input:in:array, output:out:array
- `decipher` -> `gateway-data-proc/decipher.md` - 对数据进行解密; ports: input:in:any, output:out:any
- `define-data` -> `gateway-data-proc/define-data.md` - 根据描述语言生成一个新的数据集; ports: output:out:object
- `desensitize` -> `gateway-data-proc/desensitize.md` - 对数据中的敏感数据进行脱敏操作; ports: input:in:array, output:out:array
- `encrypt` -> `gateway-data-proc/encrypt.md` - 对数据进行对称加密; ports: input:in:any, output:out:any
- `filter` -> `gateway-data-proc/filter.md` - 通过对指定数据集的数据筛选，生成新的数据集; ports: input:in:array, output:out:array
- `inter-line` -> `gateway-data-proc/inter-line.md` - 类似 Oracle lag/lead 函数，在同一分组中按排序进行跨行操作; ports: input:in:array, output:out:array
- `intersect` -> `gateway-data-proc/intersect.md` - 求出两个集合的交集数据，按主键比较; ports: left:in:array, right:in:array, output:out:array
- `join` -> `gateway-data-proc/join.md` - 类似数据库 JOIN 操作，对两个数据集进行左右连接; ports: left:in:array, right:in:array, output:out:array
- `map` -> `gateway-data-proc/map.md` - 将数据集中的内容通过表达式映射生成新的数据集; ports: input:in:array, output:out:array
- `minus` -> `gateway-data-proc/minus.md` - 求两个集合的差集数据，筛选主数据中主键不在从数据集中的记录; ports: main:in:array, sub:in:array, output:out:array
- `script` -> `gateway-data-proc/script.md` - 利用 Nashorn（Java 嵌入式 JavaScript 引擎）通过 JS 脚本进行处理; ports: input:in:any, output:out:any
- `signature` -> `gateway-data-proc/signature.md` - 对文件或数据进行数字签名与验签，支持 SM2_WITH_SM3 算法; ports: input:in:any, output:out:any
- `sort` -> `gateway-data-proc/sort.md` - 将指定的数据根据排序字段进行排序; ports: input:in:array, output:out:array
- `sort-as-tree` -> `gateway-data-proc/sort-as-tree.md` - 按照父子关系进行树形排序，生成深度优先遍历的列表; ports: input:in:array, output:out:array
- `stat` -> `gateway-data-proc/stat.md` - 对列表数据集进行分组统计，类似 SQL 的 GROUP BY; ports: input:in:array, output:out:array
- `to-tree` -> `gateway-data-proc/to-tree.md` - 将列表数据转换为树形结构的数据集; ports: input:in:array, output:out:array
- `union` -> `gateway-data-proc/union.md` - 把两个数据集合并成一个新的数据集; ports: left:in:array, right:in:array, output:out:array

## gateway-database

- `commit` -> `gateway-database/commit.md` - 手动事务操作，支持提交或回滚数据库操作; ports: input:in:any, output:out:any
- `query` -> `gateway-database/query.md` - 根据元数据对象查询，支持单个对象查询和列表查询; ports: params:in:object, result:out:any
- `sql-query` -> `gateway-database/sql-query.md` - 执行 SQL 查询语句; ports: params:in:object, rows:out:array
- `sql-run` -> `gateway-database/sql-run.md` - 执行 update、insert、delete 或存储过程调用; ports: params:in:object, result:out:object
- `sql-write` -> `gateway-database/sql-write.md` - 将指定的数据写入到关系型数据库的特定表中; ports: data:in:array, result:out:object
- `update` -> `gateway-database/update.md` - 根据元数据中的表结构自动更新数据库，支持级联更新; ports: data:in:object, result:out:object

## gateway-endpoints

- `end` -> `gateway-endpoints/end.md` - API 出口节点，返回执行结果; ports: result:in:any
- `start` -> `gateway-endpoints/start.md` - API 入口节点，接收请求参数; ports: request:out:object

## gateway-file

- `chart-image` -> `gateway-file/chart-image.md` - 生成图表图片; ports: data:in:array, image:out:any
- `csv-read` -> `gateway-file/csv-read.md` - 读取 CSV 文件; ports: file:in:any, data:out:array
- `csv-write` -> `gateway-file/csv-write.md` - 写入 CSV 文件; ports: data:in:array, file:out:any
- `excel-in` -> `gateway-file/excel-in.md` - 读取 Excel 文件; ports: file:in:any, data:out:array
- `excel-out` -> `gateway-file/excel-out.md` - 写入 Excel 文件; ports: data:in:array, file:out:any
- `file-auth` -> `gateway-file/file-auth.md` - 文件权限鉴权; ports: file:in:any, user:in:object, result:out:object
- `file-check` -> `gateway-file/file-check.md` - 检查文件; ports: file:in:any, result:out:object
- `file-delete` -> `gateway-file/file-delete.md` - 删除文件; ports: file:in:any, result:out:object
- `file-load` -> `gateway-file/file-load.md` - 加载文件内容; ports: file:in:any, content:out:any
- `file-merge` -> `gateway-file/file-merge.md` - 合并多个文件; ports: files:in:array, file:out:any
- `file-save` -> `gateway-file/file-save.md` - 保存文件; ports: file:in:any, content:in:any, result:out:object
- `ftp-download` -> `gateway-file/ftp-download.md` - 从 FTP 下载文件; ports: path:in:string, file:out:any
- `ftp-upload` -> `gateway-file/ftp-upload.md` - 上传文件到 FTP; ports: file:in:any, result:out:object
- `mark-shade` -> `gateway-file/mark-shade.md` - 标记数据区域; ports: input:in:array, output:out:array
- `obj-read` -> `gateway-file/obj-read.md` - 读取序列化对象; ports: file:in:any, object:out:object
- `obj-write` -> `gateway-file/obj-write.md` - 写入序列化对象; ports: object:in:object, file:out:any
- `qr-code` -> `gateway-file/qr-code.md` - 生成二维码; ports: data:in:string, image:out:any
- `report` -> `gateway-file/report.md` - 生成报表文件; ports: data:in:object, file:out:any
- `sqlite-in` -> `gateway-file/sqlite-in.md` - 从 SQLite 读取; ports: params:in:object, data:out:array
- `sqlite-out` -> `gateway-file/sqlite-out.md` - 输出到 SQLite; ports: data:in:array, result:out:object
- `to-pdf` -> `gateway-file/to-pdf.md` - 转换为 PDF 文件; ports: file:in:any, pdf:out:any
- `zip` -> `gateway-file/zip.md` - 压缩或解压文件; ports: input:in:any, output:out:any

## gateway-flow

- `branch` -> `gateway-flow/branch.md` - 根据条件走不同路径，条件写在 `config.conditions[]`，出边 `sourceHandle` 引用条件 id 或 `else`; ports: condition:in:any, dynamic:out:any
- `loop-break` -> `gateway-flow/loop-break.md` - 提前结束循环并跳到循环外继续执行; ports: input:in:any, output:out:any
- `loop-continue` -> `gateway-flow/loop-continue.md` - 跳过当前剩余步骤，直接进入下一次循环; ports: input:in:any, output:out:any
- `loop-end` -> `gateway-flow/loop-end.md` - 结束当前循环体并输出汇总结果; ports: input:in:any, output:out:any
- `loop-start` -> `gateway-flow/loop-start.md` - 开始遍历数组或集合，并把当前项送入循环体; ports: items:in:array, item:out:any

## gateway-data-hub

- `record-match` -> `gateway-data-hub/record-match.md` - 可解释的相似记录候选匹配，输出加权总分与字段分；不写表、不生成黄金记录; ports: left:in:array, right:in:array, matched:out:object
- `schema-inspect` -> `gateway-data-hub/schema-inspect.md` - 探查数据源的表/视图、列、主键、外键、索引结构；只读，不依赖元数据表; ports: params:in:object, result:out:object
- `sql-analyze` -> `gateway-data-hub/sql-analyze.md` - 对 SQL 文本做纯计算的语义/引用分析，支持参数驱动 SQL 增强语法；不执行 SQL; ports: params:in:object, result:out:object
- `job-context` -> `gateway-data-hub/job-context.md` - 读写作业运行上下文（businessDate/runId/watermark/progress/variables）；仅在作业运行中可用; ports: params:in:object, value:out:any

## gateway-http

- `call-module` -> `gateway-http/call-module.md` - 调用指定子 API 并返回结果数据集; ports: params:in:object, result:out:any
- `http` -> `gateway-http/http.md` - 调用第三方 HTTP(S) REST 服务; ports: request:in:object, response:out:object

## gateway-system

- `dictionary` -> `gateway-system/dictionary.md` - 数据字典操作; ports: params:in:object, data:out:array
- `log-query` -> `gateway-system/log-query.md` - 查询日志; ports: params:in:object, logs:out:array
- `log-write` -> `gateway-system/log-write.md` - 写入日志; ports: log:in:object, result:out:object
- `notice` -> `gateway-system/notice.md` - 发送通知; ports: notice:in:object, result:out:object
- `serial-number` -> `gateway-system/serial-number.md` - 生成流水号; ports: params:in:object, serialNo:out:string
- `session-data` -> `gateway-system/session-data.md` - 会话数据操作; ports: data:in:object, result:out:object
- `unit-filter` -> `gateway-system/unit-filter.md` - 按单位筛选; ports: params:in:object, units:out:array
- `unit-manager` -> `gateway-system/unit-manager.md` - 管理单位; ports: unit:in:object, result:out:object
- `user-filter` -> `gateway-system/user-filter.md` - 按用户筛选; ports: params:in:object, users:out:array
- `user-manager` -> `gateway-system/user-manager.md` - 管理用户; ports: user:in:object, result:out:object
- `user-role-m` -> `gateway-system/user-role-m.md` - 管理用户角色; ports: data:in:object, result:out:object
- `user-role-q` -> `gateway-system/user-role-q.md` - 查询用户角色; ports: params:in:object, roles:out:array
- `user-unit-m` -> `gateway-system/user-unit-m.md` - 管理用户单位; ports: data:in:object, result:out:object
- `user-unit-q` -> `gateway-system/user-unit-q.md` - 查询用户单位; ports: params:in:object, units:out:array
- `work-calendar` -> `gateway-system/work-calendar.md` - 工作日历操作; ports: params:in:object, calendar:out:object

## gateway-workflow

- `create-flow` -> `gateway-workflow/create-flow.md` - 创建新流程实例; ports: params:in:object, flowId:out:string
- `flow-dispatch` -> `gateway-workflow/flow-dispatch.md` - 流程分发; ports: flowId:in:string, result:out:object
- `flow-runtime` -> `gateway-workflow/flow-runtime.md` - 流程运行时操作; ports: flowId:in:string, result:out:object
- `flow-script` -> `gateway-workflow/flow-script.md` - 流程脚本运行，支持在流程中执行自定义脚本; ports: input:in:object, output:out:object
- `flow-status` -> `gateway-workflow/flow-status.md` - 获取流程状态; ports: flowId:in:string, status:out:object
- `submit-flow` -> `gateway-workflow/submit-flow.md` - 提交流程实例; ports: flowId:in:string, result:out:object
- `task-list` -> `gateway-workflow/task-list.md` - 获取任务列表; ports: params:in:object, tasks:out:array
- `task-manager` -> `gateway-workflow/task-manager.md` - 管理任务; ports: task:in:object, result:out:object
