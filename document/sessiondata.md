## session data

### session数据结构

session中的数据只用来缓存用户权限信息，用于权限过滤，并且在多个服务器中共享（如果有多个服务器的话）

* userInfo ： 用户信息
* tenantId ：租户信息
* ----groupList ：用户组信息
* ----roleList ：角色信息
* appid ：应用中信息
* ----groupList ：用户组信息
* ----unitInfo ：当前身份信息

### 重构用户设置信息
将用户设置信息作为大字段保存在一个单独的表中

### 重构用户登录 和 权限管理

1. 去除spring security 组件，只保留spring session组件
2. 重构用户登陆接口
3. 重构用户信息获取接口
4. 添加用户权限获取接口，可以按租户、应用获取
5. 重构权限过滤器

