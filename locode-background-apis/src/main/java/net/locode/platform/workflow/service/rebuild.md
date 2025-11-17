# 接口重构计划

1. 将所有管理接口 统一已到 flowManager中 flowInstManager

2. 将 FlowScriptRunTime 接口重构为 util 类，并且只依赖于 flowInstManager

3. 在DDE中添加一个工作流脚本运行组件，该组件依赖 FlowScriptRunTime 

4. 重构任务管理服务 FlowTaskManager 用于查看 待办、管理待办、任务转移、任务委托

5. 新建一个flow查询与统计接口，
