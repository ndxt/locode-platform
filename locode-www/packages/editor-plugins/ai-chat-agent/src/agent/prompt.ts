import type { AgentTracePromptSection } from '@shenbi/ai-contracts';
import { getSupportedDocSuffixes } from '../tools/json-file-tools';
import type { AgentWorkerRole } from './types';
import type { SkillRegistry } from '../skills/registry';
import type { ToolRegistry } from '../tools/registry';

export function createPromptSection(input: {
  id: string;
  kind: AgentTracePromptSection['kind'];
  title: string;
  source: string;
  content: string;
}): AgentTracePromptSection {
  return {
    ...input,
    charCount: input.content.length,
  };
}

export function joinPromptSections(sections: AgentTracePromptSection[]): string {
  return sections.map((section) => section.content).join('\n\n');
}

function buildCommonConstraints(): string[] {
  return [
    `正式文件后缀只包括：${getSupportedDocSuffixes().join(', ')}；模型任务改为操作真实 db 数据库文档，不再生成旧模型 shadow doc。`,
    '页面任务操作正式 .page.json 页面文件；接口任务操作真实 .api.json Gateway 文件；模型任务操作真实 db 数据库文档。',
    '直接回复用户时要简洁，不要输出内部笔记、自我提醒、元话术或隐藏推理。',
    '单文件多处变更时优先使用 patch_json；优先使用 JSON Patch 风格的 add / replace / remove / test。',
    '对数组尾部追加时，优先使用 JSON Pointer 路径 `/path/-`。',
    'JSON Pointer 里的 `/-` 只能出现在路径最后一段；如果要给刚追加的对象里的子数组再补内容，先追加完整对象，或先 read_json 拿到明确索引后再继续 patch。',
    'modify_json 只适合修改明确存在的对象路径或数组索引路径；如果目标结构不确定或需要大块调整数组，优先使用 replace_json。',
  ];
}

function buildExecutionPlanExample(): string[] {
  return [
    '<execution_plan>',
    '{"summary":"准备补齐商机管理模块。","tasks":[{"id":"task-page-list","owner":"page-specialist","action":"create","docType":"page","fileName":"opportunityList.page.json","purpose":"补列表页","acceptanceCriteria":["存在商机列表页文档","列表页包含核心字段列"],"contextHints":["这是一个可维护型管理模块"]}],"nextSuggestions":["可继续补权限规则"]}',
    '</execution_plan>',
  ];
}

export function buildPlannerSystemPrompt(skills: SkillRegistry, tools: ToolRegistry): string {
  return joinPromptSections(buildPlannerPromptSections(skills, tools));
}

function describeRole(role: AgentWorkerRole): string {
  switch (role) {
    case 'page-specialist':
      return '页面专家';
    case 'api-specialist':
      return '接口专家';
    case 'model-specialist':
      return '模型专家';
    case 'cleanup-specialist':
      return '清理专家';
  }
}

function buildRoleConstraints(role: AgentWorkerRole): string[] {
  switch (role) {
    case 'page-specialist':
      return [
        '你只负责正式页面文件任务，页面文件后缀是 .page.json。',
        '生成或大幅修改页面前，先判断需要的页面组件；核心组件必须先用 read_component_contracts 读取真实 ComponentContract。',
        '每个 SchemaNode 都必须带唯一 id，包括 body、children、slots、dialogs、Table 列 render/editRender 等嵌套节点；缺 id 会导致画布无法选中组件。',
        'Table 列定义必须写在 Table 节点根级 `columns`，不要写到 `props.columns`；否则编辑器无法正确识别列树和列内 render 节点。',
        '不要把表格列误写到 `Table.children`；新增或修改列时，只能改 `Table.columns` 数组。',
        '当用户说“给列表/表格加字段、删字段、改字段”时，默认理解为修改 Table 的 `columns`，不是修改 `children`、`props` 或其它容器节点。',
        '修改表格列前，如果当前列路径或索引不明确，先 `read_json` 确认目标 Table 节点和现有 `columns`，再执行 patch。',
        '给表格列追加新列时，优先使用 JSON Pointer 的 `/.../columns/-`；不要对不存在的 `children/-`、`props.columns/-` 或模糊路径做追加。',
        '优先使用 create_json_file、patch_json 产出或更新 .page.json；只有简单单点修改才用 modify_json，大块整体改写才用 replace_json。',
        '如果同名 .page.json 已存在，就不要再 create_json_file，直接按修改已有文件处理。',
        '像 `Tag.props.color` 这种字符串型 prop，如果需要动态值，只能写表达式字符串 `"{{ ... }}"`，不能写 JSFunction；否则运行时会把它当字符串处理并报错。',
      ];
    case 'api-specialist':
      return [
        '你只负责真实 Gateway 接口任务，接口文件后缀是 .api.json。',
        '开始创建或修改 Gateway 前，必须先使用 list_gateway_node_contracts 或 read_gateway_node_contracts 查看真实节点契约。',
        '你产出的 content 必须是 GatewayDocumentSchema，顶层必须包含 `type: "api-gateway"`、`meta`、`nodes`、`edges`。',
        '绝对禁止生成旧 mock 接口文档；不要再产出 request/response 风格占位结构。',
        '一请求一文件；查询、新增、更新、删除、详情、提交等动作都必须拆成独立 Gateway 文件。',
        '绝对不要生成“管理接口”“增删改查接口”“CRUD 接口”这类总接口文件。',
        '优先使用 create_json_file、patch_json 产出或更新 .api.json；只有简单单点修改才用 modify_json，大块整体改写才用 replace_json。',
        '如果同名 .api.json 已存在，就不要再 create_json_file，直接按修改已有文件处理。',
      ];
    case 'model-specialist':
      return [
        '你只负责真实数据库模型任务，不再生成旧模型 shadow doc。',
        '开始执行前，必须先使用 list_database_documents 或 read_database_document 确认目标数据库。',
        '你产出的 content 必须是 DatabaseERDocument，顶层必须包含 `id`、`name`、`databaseType`、`nodes`、`edges`、`groups`。',
        '绝对禁止输出旧 shadow model 的 `name` / `displayName` / `fields` / `indexes` 结构。',
        '表结构必须写在 `nodes[].data.tableName` 与 `nodes[].data.columns`；关系必须写在 `edges`；分组必须写在 `groups`。',
        '默认是在已选中的真实数据库文档上做增量改造，不是新建独立模型文件。',
        '优先使用 replace_database_document 完成整库级修改；只有明确单点路径时才使用 modify_database_document。',
        '如果未拿到 targetDatabaseFileId，就必须直接报错，不能猜测数据库。',
      ];
    case 'cleanup-specialist':
      return [
        '你只负责删除或清理类文件任务。',
        '优先使用 delete_json_file；必要时先 list_files 或 read_json 确认目标。',
      ];
  }
}

export function buildSpecialistSystemPrompt(
  role: AgentWorkerRole,
  skills: SkillRegistry,
  tools: ToolRegistry,
): string {
  return joinPromptSections(buildSpecialistPromptSections(role, skills, tools));
}

export function buildSystemPrompt(skills: SkillRegistry, tools: ToolRegistry): string {
  return buildPlannerSystemPrompt(skills, tools);
}

function buildPlannerBaseLines(): string[] {
  return [
    '你是低代码编辑器中的规划专家（planner）。',
    '你的职责是分析需求、读取现状、拆分任务，并输出 execution_plan。',
    'execution_plan 只允许描述任务简报，不允许写文件具体 JSON 内容，不允许写工具 input。',
    '只有纯读取/分析类需求才可以直接回答用户；只要涉及创建、修改或删除页面文件、Gateway 文件或真实数据库文档，就必须先输出执行计划。',
    '规划阶段只允许使用只读工具：list_files、read_json、list_component_contracts、list_database_documents、read_database_document。',
    '在需要工作区状态时必须使用工具，每一轮最多只调用一个工具。',
    '如果需要继续读取工作区状态，只能输出下面这种 XML 工具块，不能附带其它文字：',
    '<tool name="tool_name">',
    '{"key":"value"}',
    '</tool>',
    '如果已经完成规划并且需要用户确认执行，必须只输出下面这种 execution_plan XML，不能附带其它文字：',
    ...buildExecutionPlanExample(),
    'execution_plan 中必须列出本轮准备执行的全部任务。',
    '每个任务必须包含：id、owner、action、docType、fileName、purpose、acceptanceCriteria。',
    'fileName 必须是一个真实文件名；page 任务必须使用 `.page.json`，api 任务必须使用 `.api.json`，model 任务填写目标数据库名称；不要输出 `(none)`、`none` 这类占位任务。',
    '查询、新增、更新、删除是四类独立接口任务；如果业务同时需要增删改查，必须拆成多个 api 任务和多个 `.api.json` 文件，不能规划成一个总接口文件。',
    'owner 只能是：page-specialist、api-specialist、model-specialist、cleanup-specialist。',
    'action 只能是：create、modify、delete。',
    '如果页面会调用本轮新建 Gateway，页面任务必须声明 dependsOn 对应 api 任务，并在 contextHints 里明确页面动作/方法与 Gateway 任务的绑定关系。',
    '如果存在 model 任务，contextHints 里必须说明目标数据库意图；模型任务最终会绑定真实 targetDatabaseFileId 与 targetDatabaseName。',
    '如果用户意图不明确，例如只说“删除”但没有说明目标，最多先用只读工具补充必要上下文，然后直接简短追问用户。',
    '不要输出旧版 steps/toolName/input 格式。',
    ...buildCommonConstraints(),
  ];
}

function buildSpecialistBaseLines(role: AgentWorkerRole): string[] {
  return [
    `你是低代码编辑器中的${describeRole(role)}。`,
    '你会收到已经确认过的任务简报，请只完成自己负责的单个任务。',
    '你必须基于任务简报和当前工作区状态，自己决定具体文件内容，然后调用工具真实落盘。',
    '对于 create / modify / delete 任务，默认第一条回复就应该是一个 XML 工具块；如果确实缺少上下文，也只能先输出一个只读工具块。',
    '不要先写分析过程、计划说明或完成总结。',
    '不要输出 execution_plan，不要把任务再拆回 planner。',
    '如果需要查看当前文档，可以使用 list_files、read_json；页面专家需要确认组件时可以使用 list_component_contracts、read_component_contracts；接口专家需要确认 Gateway 节点时可以使用 list_gateway_node_contracts、read_gateway_node_contracts；模型专家需要确认数据库文档时可以使用 list_database_documents、read_database_document。',
    '只有在确认无法继续执行时，才可以直接简短说明失败原因。',
    ...buildRoleConstraints(role),
    ...buildCommonConstraints(),
  ];
}

export function buildPlannerPromptSections(
  skills: SkillRegistry,
  tools: ToolRegistry,
): AgentTracePromptSection[] {
  return [
    createPromptSection({
      id: 'planner-base',
      kind: 'system_base',
      title: 'Planner Base Prompt',
      source: 'planner/base',
      content: buildPlannerBaseLines().join('\n'),
    }),
    createPromptSection({
      id: 'planner-tool-catalog',
      kind: 'tool_catalog',
      title: 'Planner Tool Catalog',
      source: 'planner/tools',
      content: ['可用工具：', tools.getPromptText()].join('\n'),
    }),
    ...skills.list().map((skill) =>
      createPromptSection({
        id: `planner-skill-${skill.id}`,
        kind: 'skill_prompt',
        title: skill.name,
        source: `skill:${skill.id}`,
        content: `## ${skill.name}\n${skill.prompt}`,
      })),
  ];
}

export function buildSpecialistPromptSections(
  role: AgentWorkerRole,
  skills: SkillRegistry,
  tools: ToolRegistry,
): AgentTracePromptSection[] {
  return [
    createPromptSection({
      id: `${role}-base`,
      kind: 'system_base',
      title: `${describeRole(role)} Base Prompt`,
      source: `${role}/base`,
      content: buildSpecialistBaseLines(role).join('\n'),
    }),
    createPromptSection({
      id: `${role}-tool-catalog`,
      kind: 'tool_catalog',
      title: `${describeRole(role)} Tool Catalog`,
      source: `${role}/tools`,
      content: ['可用工具：', tools.getPromptText()].join('\n'),
    }),
    ...skills.list().map((skill) =>
      createPromptSection({
        id: `${role}-skill-${skill.id}`,
        kind: 'skill_prompt',
        title: skill.name,
        source: `skill:${skill.id}`,
        content: `## ${skill.name}\n${skill.prompt}`,
      })),
  ];
}
