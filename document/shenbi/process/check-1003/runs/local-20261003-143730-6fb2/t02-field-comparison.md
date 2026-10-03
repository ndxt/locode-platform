# T02 逐字段独立比较

来源：t02-readback-1791020612023-22601ad2.json、c01-database-probe-20261003-1754.json；字节 SHA 与指针见同目录 t02-semantic-review.json。此表只解释既有证据，没有发起 HTTP/SQL。

D/M/P 分别为草稿、元数据、JDBC 物理回读；I 为独立探针 information_schema 回读。maxLength 不统一当 numeric precision；各层原始 scale/default 保留。

| 逻辑字段 → 列 | D 类型/长度/scale | M 类型/长度/scale | P 类型/JDBC长度/scale | I 字符长度/precision/scale | nullable D/M/P | default D/M/P | 判定与边界 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| id → ID | identity/0/0 | identity:BIGINT/19/0 | BIGINT/19/null | null/19/0 | false/false/false | 空配置/null/absent | 已比较；主键+自增；本体string→数值ID/API映射未验 |
| requestNo → REQUEST_NO | string/64/0 | string:VARCHAR/64/0 | VARCHAR/64/null | 64/null/null | false/false/false | 空配置/null/absent | 已比较；有界VARCHAR长度一致 |
| itemName → ITEM_NAME | string/128/0 | string:VARCHAR/128/0 | VARCHAR/128/null | 128/null/null | false/false/false | 空配置/null/absent | 已比较；有界VARCHAR长度一致 |
| quantity → QUANTITY | integer/0/0 | integer:INT/10/0 | INT/10/null | null/10/0 | false/false/false | 空配置/null/absent | 已比较；I precision10/scale0，JDBCscale=null；正整数API未验 |
| purpose → PURPOSE | text/1024/0 | text:LONGTEXT/2147483647/0 | LONGTEXT/2147483647/null | 4294967295/null/null | false/false/false | 空配置/null/absent | 已比较；LONGTEXT不强制1024；两原生容量分别记录 |
| applicantId → APPLICANT_ID | string/64/0 | string:VARCHAR/64/0 | VARCHAR/64/null | 64/null/null | false/false/false | 空配置/null/absent | 已比较；有界VARCHAR长度一致 |
| createdAt → CREATED_AT | datetime/0/0 | datetime:DATETIME/19/0 | DATETIME/19/null | null/null/null | false/false/false | 空配置/null/absent | 已比较；JDBC19为原生尺寸；服务端时间/初始null另验 |
| status → STATUS | enum/16/0 | string:VARCHAR/64/0 | VARCHAR/64/null | 64/null/null | false/false/false | 空配置/null/absent | 已比较；enum固定VARCHAR64；16及枚举值域不由物理层强制 |
| flowInstId → FLOW_INST_ID | string/64/0 | string:VARCHAR/64/0 | VARCHAR/64/null | 64/null/null | true/true/true | 空配置/null/absent | 已比较；有界VARCHAR长度一致 |
| decision → DECISION | enum/16/0 | string:VARCHAR/64/0 | VARCHAR/64/null | 64/null/null | true/true/true | 空配置/null/absent | 已比较；enum固定VARCHAR64；16及枚举值域不由物理层强制 |
| reviewedAt → REVIEWED_AT | datetime/0/0 | datetime:DATETIME/19/0 | DATETIME/19/null | null/null/null | true/true/true | 空配置/null/absent | 已比较；JDBC19为原生尺寸；服务端时间/初始null另验 |

11 个中文字段标签与草稿一致；11 个详细字段说明已缩成短标签，表标签变为原表名、表说明为 null。逻辑 enum 在元数据变成 string；物理映射可解释其存储类型，不能证明逻辑与来源意图已保留。

R03-01、R03-02（逐项比较及明确映射边界）、R03-03（声明的物理探针范围）通过；R03-04 未验证。43 个用例/45 次 DML 原收据保留，finally 回滚后新连接行数与摘要恢复基线0；AUTO_INCREMENT 1→11 未恢复且已披露。未将 LONGTEXT1024、枚举合法值、正整数、非空白或 API 默认值计入物理通过。显式重复ID的PK拒绝不在43个探针中，PK结构另有R03-01证据。

原生发布回执仍 failed，草稿 publishStatus=W。T02 必需发布未通过，C01 的 API 契约/fake/真实守卫仍未验证；本表不关闭 T02、R03 全域或 C01。
