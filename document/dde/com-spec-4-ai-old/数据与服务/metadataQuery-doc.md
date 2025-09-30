## 功能描述 这个元数据查询类似于hibernate中的对象查询，支持单个对象查询和列表查询，其中单个对象查询支持接连查询，接连查询需要维护表格元数据的关联关系。 元数据查询有个一隐含的条件过滤器，是根据属性名来过滤的。属性名格式如下： [(预处理，预处理，......)][g+分组号 _] **属性名** [__过滤方式] 1,属性名是必须的，并且必须与主表中的某一个具体属性匹配。 2,默认的过滤方式是相等，如果参数是列表合作集合，默认的方式是 in。 3,过滤方法是属性名的后缀，长度为3，包括下划线。 | 后缀 | 过滤方式                        |
|
| _gt  | 大于  >                         |
| _ge  | 大于等于 >=                     |
| _lt  | 小于                        |
| _nv  | 空 is null                      |
| _nn  | 非空 is not null                |
| _in  | 属于 in                         |
| _ni  | 不属于 not in                   |
| _lk  | 匹配 like                       |
| _nk  | 不匹配 not like                 |
| _ft  | 全文检索只限于mysql数据库 match |
| _eq  | 等于                            | 4,分组，意思是对条件进行分组，同一组内的条件用 or 练级，不同组间的条件用 and 链接，没有分组前缀的单独为一组用and链接。分组前缀必须由_g + 一个数字或者字母。 5,预处理，预处理需要用括号（）括起来放在属性名的前面，如果有多个预处理用逗号隔开。 | 预处理标签   | 预处理说明                                                                     |
|
| like         | 将参数前后和中间的空格替换为%                                                  |
| startWith    | 在参数后面添加%                                                                |
| endWith      | 在参数前面添加%，不常用                                                        |
| date         | 转换为日期类型                                                                 |
| dateTime     | 转换为带时间的日期类型                                                         |
| nextDay      | 将日期转换为第二天的零点                                                       |
| nextMonth    | 将日期转换为下个月1日的零点                                                    |
| nextYear     | 将日期转换为第二年1月1日的零点                                                 |
| nextWeek     | 将日期转换为下周一的零点                                                       |
| truncDay     | 将日期转换为当日的零点                                                         |
| truncMonth   | 将日期转换为当月1日的零点                                                      |
| truncYear    | 将日期转换为当年1月1日的零点                                                   |
| truncWeek    | 将日期转换为本周一的零点                                                       |
| dateStr      | 将日期转为字符串                                                               |
| datetimeStr  | 将日期转为带时间字符串                                                         |
| digit        | 过滤掉所有的非数字字符                                                         |
| upperCase    | 将字符转换为大写                                                               |
| lowerCase    | 将字符转换为小写                                                               |
| number       | 将参数转换为数字                                                               |
| integer      | 将参数转换为整型                                                               |
| long         | 将参数转换为长整型                                                             |
| float        | 将参数转换为浮点数                                                             |
| string       | 将参数转换为字符串                                                             |
| quotaStr     | 将字符串转换为带引号的参数                                                     |
| columnToName | 将字符串转换为小驼峰格式                                                       |
| nameToColumn | 将小驼峰转换为_下划线链接的字段名格式                                          |
| splitForIn   | 将逗号链接的字符串转化为数组                                                   |
| loop         | 对语句进行循环，不常用                                                         |
| loopWithOr   | 对语句进行循环并用or连接，可以认为是in的升级版本，用于不是简单的相等操作的循环 |
| inplace      | 替换参数，用于不支持参数的order by语句中                                       |
| escapeHtml   | 过滤参数中的html标签                                                           | ## 使用示例 | 查询内容                              | 查询写法                                                          | 转换后SQL表达式                                                                                                                                                          |
|
| 名称不为空                            | name_nn                                                           | name is not null                                                                                                                                                         |
| 名称为空                              | name_nv                                                           | name is null                                                                                                                                                             |
| 名称在几个值范围内,值是逗号分隔       | (splitforin)name_in                                               | name in ('值1','值2')                                                                                                                                                    |
| 名称或登录名不为空且符合某个条件      | (like)g0_name_lk&g0_name_nn&(like)g1_loginName_lk&g1_loginName_nn | (name like '%值%' or name is not null)**and** (loginName like '%值%' **or** loginName is not null) -- g0/g1为分组，同组之间用 or链接，并且用括号分隔不同的组 |
| 名称的模糊查询                        | (like)name_lk                                                     | name like '%值%'                                                                                                                                                         |
| 录入日期大于某个时间                  | (datetime)recordDate_gt                                           | recordDate>'日期'                                                                                                                                                        |
| 录入日期小于某个时间，日期要加1的情况 | (nextday)recordDate_lt                                            | recordDate<'日期'+1                                                                                                                                                      |