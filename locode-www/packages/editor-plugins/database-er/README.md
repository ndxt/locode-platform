字段详情使用公共 `@shenbi/editor-ui/editor-drawer` 框架，与本体论共用标题、标签、关闭与调高操作。`TableManager` 继续独立维护字段草稿、元数据配置及保存/发布逻辑；`resolveTableManagerHeight` 保留原导出并委托公共高度函数。抽屉实体背景使用现有 ER 主题变量，避免画布网格透入标签区。
