// Discovery metadata for the existing developer catalog. It does not register
// names, expand execution policy, or introduce business-persona tools.
const familyTerms: Readonly<Record<string, readonly string[]>> = {
  application: ['应用', '应用列表'],
  project_version: ['Git', '版本', '项目保存', '版本发布', '原操作', '结果查询'],
  file_version: ['Git', '单文件版本', '创建版本', '恢复选择版本', '版本历史'],
  context: ['应用上下文', '模块', '页面', '接口', '流程', '需求文档'],
  module: ['模块', '创建模块', '业务模块'],
  artifact: ['页面', '接口', '流程', '需求文档', '草稿'],
  file: ['文件', '页面', '接口', '流程', '需求文档', '定义'],
  file_tree: ['文件树', '目录'],
  file_operation: ['文件操作', '移动文件', '删除文件', '重命名'],
  db: ['数据库', '数据表', '表结构', '字段', '库表'],
  dictionary: ['字典', '数据字典', '枚举'],
  api: ['接口', '入参', '响应', '接口合同', '参数'],
  flow: ['流程', '审批', '工作流'],
  research: ['需求', '领域', '资料', '来源', '正文', '规范'],
  ontology: ['本体', '领域模型', '业务模型', '对象', '动作'],
  menu: ['菜单', '入口', '导航'],
  permission: ['权限', '角色', '授权', '菜单权限', '接口权限'],
  test: ['测试', '验收', '用例'],
  gateway: ['接口执行', '运行接口', '调用接口'],
  id: ['标识', '生成编号'],
};

const operationTerms: Readonly<Record<string, readonly string[]>> = {
  file__read: ['读取计划', '计划正文', '读取', '读取页面', '读取定义', '页面定义', '需求正文'],
  file__search: ['查找文件', '搜索文件', '查找页面', '搜索页面', '查找接口'],
  artifact__validate: ['校验', '验证', '结构检查', '检查页面', '检查接口'],
  artifact__diff: ['差异', '比较', '对比', '变更'],
  artifact__stage: [
    '生成页面',
    '生成接口',
    '生成流程',
    '准备保存',
    '预览',
    '更新ER',
    '已有表设计文档',
    '已有表结构文件',
  ],
  artifact__commit: ['确认保存', '提交草稿'],
  artifact__publish: ['发布', '上线'],
  artifact__resolve_uncertain: ['未知回执', '保存恢复'],
  db__list_resources: ['数据源', '数据库连接', '连接资源', '选择数据库'],
  db__stage_design_document: ['创建ER文档', '新建数据库设计文档', '空白ER'],
  db__read_context: ['表结构', '读取表', '查询表', '数据库文档', '表关系'],
  db__read_table_data: ['表数据', '查询数据', '读取数据'],
  db__create_draft_table: ['建表', '创建表', '生成表结构'],
  db__save_draft_table_columns: ['保存字段', '保存列', '保存表结构'],
  db__update_metadata_columns: ['修改字段', '更新列', '元数据'],
  db__save_metadata_relation: ['关联关系', '外键', '表关系'],
  db__sync_metadata: ['同步表', '同步元数据'],
  db__preview_publish_table_sql: ['建表语句', '预览SQL'],
  db__publish_table: ['发布表', '执行DDL'],
  api__read_contract_context: ['读取接口', '查看合同', '入参响应', '接口元数据'],
  api__save_contract_metadata: ['保存合同', '保存接口元数据'],
  gateway__run: ['执行API', '执行接口', '运行API', '测试接口'],
  flow__read_module_context: ['流程模块', '模块上下文', '公共模块', '办件角色', '流程阶段'],
  flow__update_module_context: ['设置流程模块', '模块变量', '维护办件角色', '模块机构'],
  flow__read_assignment_context: ['流程分配', '审批人', '行政职务', '岗位', '机构', '任职'],
  flow__update_organization_dictionary: ['维护行政职务', '维护岗位', 'RT', 'ST'],
  flow__list_instances: ['实例', '流程实例', '查询审批', '查询流程'],
  flow__get_instance_graph: ['实例', '流程图', '实例图', '节点进度'],
  flow__list_logs: ['流程日志', '操作日志'],
  flow__layout: ['布局', '流程布局'],
  flow__build_approval_fragment: [
    '审批宏',
    '生成审批片段',
    '审批环节',
    'approval macro',
    'approval fragment',
  ],
  flow__verify_approval: ['审批验收', '核验审批', '终态'],
  research__extract: ['附件', '提取', '需求附件', 'Word', 'PDF', '文本'],
  research__search: ['互联网', '检索', '竞品', '领域标准'],
  research__fetch: ['网页', '链接', '抓取'],
  research__read: ['读取来源', '来源分页'],
  ontology__validate: ['校验', '本体校验', '校验模型'],
  ontology__drift: ['模型漂移', '模型差异'],
};

export function locodeToolSearchTerms(name: string): readonly string[] {
  const match = /^mcp__locode_([a-z_]+)__([a-z_]+)$/.exec(name);
  if (!match || !familyTerms[match[1]!]) return [];
  return [
    ...new Set([
      // Skills use readable operation labels such as ontology_schema. These are
      // discovery keywords for the registered tool, never executable aliases.
      `${match[1]}_${match[2]}`,
      ...familyTerms[match[1]!]!,
      ...(operationTerms[`${match[1]}__${match[2]}`] ?? []),
    ]),
  ];
}
