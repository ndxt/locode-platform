# 概述 乐扣平台的数据范围权限是通过参数驱动SQL和元数据组件实现的，可以动态配置，这样就能做到在系统开发完成后不改变业务逻辑和实现方式的情况下设置范围权限。 ## 数据范围权限表达式 数据范围动态配置是通过 中的动态条件来实现的。作为参数驱动sql语句的外置条件插入。这表达式为一段sql语句片段。所以下面的语句是合法的： ```sql
a.column1 = '01' (column2 = 2 or column2 = 3) ``` 这样有一个问题，就是被插入的 sql语句中要有 a 这个别名或者 column2 在SQL语句中不冲突（仅属于from部分的某一个表）。 为了解决这个问题我们引入了字段标识符并用方括号[]引用起来。示例如下： ```sql
[table_label.colum1] = '01' ([table_label.colum2]= 2 or [table_label.colum2]= 3) ``` 这个字段标识符中的table_label会根据sql语句中的 插入锚点标签改变， 通常为表名，但不限定于表名。 如果是在元数据查询和更新中使用就必须为表名。 在我们想配置的权限和当前用户的身份关联时就需要引入session数据，为了解决这个问题添加了session数据标识符，并使用{}来引用。 ```sql
[table_label.user_code] = {currentUser.userCode}' ([table_label.unit_code]= {currentUnit.unitCode} or [table_label.colum2]= 3) ``` 也可以在一个表达式中引用多个字段标识符，比如： ```sql
[table1_label.column1] = [table2_label.column2] [table1_label.unit_code] = {currentUnit.unitCode} and [table2_label.column2] = 'x01' ([table1_label.unit_code] = {currentUnit.unitCode} or [table2_label.column2] = 'x01') 
``` 表达式中如果是 or连接的多个逻辑表达式，最好用（）引用起来，避免逻辑漏洞。session中的数据参见。 ## 查询数据范围控制 查询数据范围是通过这两个组件实现的，前者执行一个。在这个sql语句中需要有对应的插入锚点。锚点的格式为：{required label1 t1, lable2 t2}， 其中required是可选的，并且必须放在开头。下面是一个合法的实例： ```sql
select a.user_name, a.age, a.address
from t_customer a
where 1 = 1 {tlabel a, tlabel2 a} select a.user_name, a.age, a.address
from t_customer a
where 1 = 1 {required tlabel a} {tlabel2 a} ``` 实例中的tlabe, tlabel2为动态语句的字段标签前缀，它可以和表同名也可以是任意合法的标识符。系统会根据这个标识符去匹配用户所有的数据权限表达式，同一个锚点中的多个表达式会用 or 连接取并集多个锚点之间用and连接取交集。 没有表达式匹配时，有required关键字的会拼接 0=1 没有的会忽略。 因为元数据查询中没有动态sql语句，所有范围权限的table_label必须为表名。 ## 更新数据范围控制 插入、更新和删除数据的范围控制只能通过元数据更新组件控制，并且数据范围权限表达式中的table_label必须为表名。目前还没有更好的办法来做更通用的控制，如果需要复杂的控制只能使用api中的逻辑关系手动实现。 ## 数据范围权限配置 ### 配置范围表达式  ### 将范围表达式和权限关联  这里的数据范围权是关联到对应的角色在这个接口上的范围，不同的接口可以有不同的数据范围。 ### 第三方服务接口 系统可以通过第三方接口提供对应的角色和数据范围表达式的关联关系，以实现数据范围权限的控制。