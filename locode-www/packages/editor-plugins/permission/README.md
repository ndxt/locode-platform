# 权限编辑器

业务模块组织菜单、接口和数据范围定义；workspace 目录不参与授权分组。

角色页在“功能与接口权限”中分别选择菜单可见性与接口授权。菜单写入 `POWER_TYPE=M`，`OPT_API_ID` 存模块 ID，范围为空；接口写入 `POWER_TYPE=A`，范围沿用既有数据范围契约。统一保存带应用授权快照 fingerprint、managedApiIds 和 managedModuleIds，后端原子校验和更新。

接口清单来自 `/dde/info/application/{applicationId}/permissions`，覆盖未归类接口和仅有发布版本的接口。加载不完整时禁止保存。插件通过 PluginContext backend 与宿主命令访问服务，不依赖 shell 私有模块。

菜单编辑与 Agent 菜单操作不再创建占位接口。删除菜单仅删除业务模块，后端检查接口、流程上下文、数据范围定义和子模块依赖；不级联回收页面或接口。

菜单新增、修改、删除、排序或 Agent 同步成功后，重新加载共享菜单资源，让授权管理和角色管理立即显示最新菜单。刷新保留角色和接口授权的编辑状态，并忽略旧请求及已切换应用、租户的返回结果。
