# 功能描述 ES读取和写入操作，包括两部分，一、平台内在的ES数据库，二、用户在资源管理中加入的租户私有的ES数据库。 #### 平台内置ES库 平台内置的ES库开放了两个通用索引File和Object。 **文件库files的模式** | 字段        | 检索类型 | 说明                                                   |
|
| osId        | keyword  | 所属系统                                               |
| optId       | keyword  | 所属业务                                               |
| optTag      | keyword  | 关联业务主键，如果是复合主键用键值对形式               |
| optMethod   | keyword  | 关联方法、业务子模块、业务节点等                       |
| optUrl      | text     | 文档反向关联到业务url                                  |
| userCode    | keyword  | 所属人员                                               |
| unitCode    | keyword  | 所属机构                                               |
| fileName    | text     | 文件名                                                 |
| fileSummary | text     | 文件摘要                                               |
| fileId      | keyword  | 文档id，用于关联文件服务器上的文件                     |
| fileMd5     | keyword  | 文档md5校验码                                          |
| content     | text     | 文档的文本内容，并非文档本身，是从文档中抽取的文本内容 |
| createTime  | date     | 创建时间                                               |
| keywords    | text     | 关键字数组                                             | **通用对象库objects的模式** | 字段       | 检索类型 | 说明                                               |
|
| osId       | keyword  | 所属系统                                           |
| optId      | keyword  | 所属业务                                           |
| optTag     | keyword  | 关联业务主键，如果是复合主键用键值对形式           |
| optMethod  | keyword  | 关联方法、业务子模块、业务节点等                   |
| optUrl     | text     | 文档反向关联到业务url                              |
| userCode   | keyword  | 所属人员                                           |
| unitCode   | keyword  | 所属机构                                           |
| title      | text     | 对象标题                                           |
| content    | text     | 对象文本内容，并对象本身，是从对象中抽取的文本内容 |
| createTime | date     | 创建时间                                           | **读取操作** 索引中keyword类型的为精确匹配，text类型的为索引检索， 返回索引中的所有关键字（keyword类型）和高亮摘要（非文件的摘要）。 #### 自定义ES库 系统资源管理中只支持 定义ES库的资源（链接信息），暂不支持模式定义。 ## 参数说明 1，查询关键字，这是全文检索的内容，会被分词检索。 2，分页查询参数，页码和页大小，这个和关系数据库查询一致。 3，高级参数，分词器，这个必须设置ES中已安装的分词器，需要和维护人员确认。 4，高级参数，最小匹配度。 5，过滤条件。内置的文件索引、对象索引有固定的过滤条件，自定义ES可以添加keyword类型的过滤条件。 6，自定义ES资源的查询参数除了上述的内容还有 返回结果列表。 ## 返回结果 文件files和对象objects返回上面表格中定义的keyword字段和Es生成的高亮摘要内容。 私有ES返回的内容为见面上设置的内容。
