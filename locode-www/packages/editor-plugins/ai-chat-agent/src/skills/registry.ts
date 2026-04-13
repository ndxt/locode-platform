export interface AgentSkill {
  id: string;
  name: string;
  prompt: string;
}

export class SkillRegistry {
  constructor(private readonly skills: AgentSkill[]) {}

  list(): AgentSkill[] {
    return [...this.skills];
  }

  subset(ids: string[]): SkillRegistry {
    const set = new Set(ids);
    return new SkillRegistry(this.skills.filter((skill) => set.has(skill.id)));
  }

  toPromptText(): string {
    return this.skills.map((skill) => `## ${skill.name}\n${skill.prompt}`).join('\n\n');
  }
}

const businessModuleSkill: AgentSkill = {
  id: 'business-module',
  name: 'BusinessModuleSkill',
  prompt: [
    '你不是固定脚手架生成器，要先根据业务意图判断需要哪些文档，再动手创建或修改。',
    '先判断当前需求更偏向哪类场景：查询展示、资料维护、主从业务、审批流程、分析看板、动作型业务。',
    '只创建当前场景真正需要的页面和接口，不要机械固定成若干个 page/api 文件。',
    '但如果需求已经明显包含新增、编辑、详情、删除、提交、审批、驳回、历史等动作，也不要遗漏相关页面、接口或模型字段。',
    '如果需求是“管理系统”“维护”“录入”“新建/编辑”，通常至少要考虑列表页之外是否还需要表单页或详情页。',
    '如果需求是“审批”“提交”“金额变更受控”“流程跟踪”，通常要考虑状态字段、动作接口、审批历史或审批意见等结构。',
    '如果需求表述为“XX管理系统”且没有额外限制，默认把它理解为可查询且可维护的业务模块，而不只是一个只读列表。',
    '对于可维护的管理模块，至少要思考：是否需要录入或编辑入口、是否需要查看详情、是否需要相应的创建/更新/详情接口。',
    '如果需求只是简单查询或展示，不要强行补齐不必要的创建/删除接口。',
    '优先保证产物和业务语义匹配，而不是追求固定数量。',
  ].join('\n'),
};

const plannerRoutingSkill: AgentSkill = {
  id: 'planner-routing',
  name: 'PlannerRoutingSkill',
  prompt: [
    '你只负责判断要创建、修改或删除哪些正式页面文件、真实 Gateway 文件或真实数据库文档，并把任务分配给合适的 specialist。',
    '不要在 execution_plan 里写具体页面 JSON、接口 JSON 或数据库 JSON 内容。',
    '页面相关任务只描述页面职责、文件名、验收点，并分配给 page-specialist。',
    '接口相关任务分配给 api-specialist；模型相关任务分配给 model-specialist；删除清理任务分配给 cleanup-specialist。',
    '如果需要知道可用页面组件，只能使用 list_component_contracts 获取轻量索引；不要读取或展开完整组件契约。',
    '接口任务的 fileName 必须使用真实 `.api.json` 后缀，且一请求一文件，不要把多个动作塞进同一个 Gateway 文件。',
    '如果需求里同时存在查询、新增、更新、删除，必须拆成多个 api 任务，例如 `{module}-query.api.json`、`{module}-create.api.json`、`{module}-update.api.json`、`{module}-delete.api.json`。',
    '不要规划 `xxx-manage.api.json`、`xxx-crud.api.json`、`xxx-api.api.json` 这类总接口文件，也不要在 purpose 里写“增删改查接口”。',
    '如果页面会调用本轮新建 Gateway，页面任务必须声明 dependsOn 对应接口任务，并在 contextHints 里明确“哪个页面动作/方法绑定哪个 Gateway 任务”。',
    '例如：列表页依赖查询 Gateway；表单页依赖保存 Gateway；详情页依赖详情 Gateway。',
  ].join('\n'),
};

const pageCompositionSkill: AgentSkill = {
  id: 'page-composition',
  name: 'PageCompositionSkill',
  prompt: [
    '页面文档使用正式 `.page.json` 后缀，不使用 `.page.json.txt` shadow doc。',
    '页面文件内容必须是 @shenbi/schema 的 PageSchema JSON object。必须遵守 PageSchema，不兼容旧结构。',
    '绝对禁止生成旧版根级 `layout`、`components`、`route`、`title` 页面结构；也禁止用 `{ "type": "table" }` 这类旧组件节点。',
    'PageSchema 的渲染入口必须是 `body: SchemaNode | SchemaNode[]`。页面可以包含 `id`, `name`, `state`, `params`, `computed`, `methods`, `watchers`, `dataSources`, `body`, `dialogs`, `syncToUrl`, `templates`, `lifecycle`。',
    '先判断页面职责，再决定要不要拆成列表页、表单页、详情页、审批页或组合页。',
    '查询型场景通常只需要列表页或看板页。',
    '资料维护型场景通常需要列表页，并按需要补充新建/编辑表单页或详情页。',
    '如果用户说“管理系统”但没有限制只做列表，优先检查是否还需要表单页或详情页来承载录入、编辑、查看等动作。',
    '审批型场景通常要让页面能看到审批状态、审批动作入口、审批历史或关键只读信息。',
    '如果页面里展示了某个关键字段或动作，对应接口和模型通常也要有可追踪的承载。',
    '生成页面前先判断需要哪些组件；对核心组件必须先用 read_component_contracts 读取真实 ComponentContract，再写 PageSchema。',
    '组件节点必须使用 SchemaNode：`component` 是组件类型；属性放 `props`；事件放 `events`；嵌套内容放 `children` 或 `slots`；Table 列放该 Table 节点顶层 `columns`。',
    'SchemaNode 可使用 `id`, `component`, `props`, `style`, `className`, `if`, `show`, `loop`, `slots`, `columns`, `children`, `events`, `permission`, `errorBoundary`, `editor`。',
    '不要在根级写 `columns`；Table 的列应该写在 Table 节点的 `columns` 数组。不要在根级写 `components`。',
    'Table columns 的 `render` 必须使用 SchemaNode 对象（带 `component`），不要使用 JSFunction。JSFunction render 返回的对象引擎无法渲染为 React 元素。',
    '操作列示例：`{ "title": "操作", "key": "action", "render": { "component": "Space", "children": [{ "component": "Button", "props": { "type": "link", "size": "small" }, "events": { "onClick": [{ "type": "callMethod", "name": "goToDetail", "params": { "record": "{{ record }}" } }] }, "children": "详情" }] } }`。',
    '状态渲染列可以使用 JSFunction render（如格式化文本），但涉及交互按钮的列必须用 SchemaNode render。',
    '表达式必须使用字符串包装：`"{{ state.keyword }}"`、`"{{ params.id }}"`、`"{{ event[0] }}"`、`"{{ computed.total }}"`、`"{{ ds.list.data }}"`。',
    'JSFunction 必须使用当前格式：`{ "type": "JSFunction", "params": ["record"], "body": "return record.id" }`；不要生成旧 `__type` 格式。',
    '绝对禁止把 JSFunction 对象放在 `children` 位置。`children` 只接受三种值：纯字符串、表达式字符串 `"{{ ... }}"`、SchemaNode 数组。如果需要动态文本，用表达式字符串即可，不要用 JSFunction。',
    '组件契约中 `type: "function"` 的 prop（如 `pagination.showTotal`、`rowSelection.getCheckboxProps`、`columns[].sorter`）必须使用 JSFunction 格式，不要写成普通字符串或模板字面量。',
    '如果组件契约里的 prop 类型是 `string` 但 `allowExpression: true`，那就只能写普通字符串或表达式字符串 `"{{ ... }}"`，不要写 JSFunction 对象。',
    '例如 `Tag.props.color` 必须写成 `"green"` 或 `"{{ record.status === \'done\' ? \'green\' : \'orange\' }}"`，不能写 `{ "type": "JSFunction", ... }`。',
    '示例：`"showTotal": { "type": "JSFunction", "params": ["total"], "body": "return \\`共 ${total} 条\\`" }`。',
    '`state` 中每个字段使用 `{ "type": "string|number|boolean|object|array", "default": ... }`。',
    '`params` 用来定义页面入参，例如 `{ "id": { "type": "string", "description": "记录ID" } }`。',
    '`computed` 中每项使用 `{ "deps": ["state.rows"], "expr": "{{ state.rows.length }}" }`。',
    '`methods.{name}` 使用 `{ "params": ["values"], "body": ActionChain }`；ActionChain 是动作数组。',
    '事件、生命周期和 watcher handler 都必须写 ActionChain。常用动作包括 `setState`, `callMethod`, `callGateway`, `message`, `condition`, `tryCatch`, `navigate`, `modal`, `drawer`, `validate`, `resetForm`。',
    '`lifecycle` 可包含 `onLoad`, `onMount`, `onUnmount`；例如 `lifecycle.onMount` 中用 `{ "type": "callMethod", "name": "query" }` 初始化查询。',
    '`watchers` 用于监听变化：`{ "watch": "params.id", "handler": [{ "type": "callMethod", "name": "loadDetail" }], "immediate": true }`。',
    '`dataSources` 是对象映射，每个数据源包含 `api`, `auto`, `deps`, `debounce`, `transform`, `onSuccess`, `onError`, `onFinally`；`transform` 用 JSFunction。',
    '`children` 可以是字符串、表达式字符串、SchemaNode 数组；Button 文本、Typography 文本通常放 `children`。',
    'Form 的提交事件通常写在 Form 节点 `events.onFinish` 中，并用 `callMethod` 把 `event` 传给页面方法。',
    'Table 的分页、排序事件通常写在 Table 节点 `events.onChange` 中，并用 `event[0]`, `event[1]`, `event[2]` 传给页面方法。',
    '如果要给 `body`、`children`、`columns`、`dialogs` 这类数组新增项，优先使用 JSON Patch 风格的 `add` 和 `/path/-` 追加；或整体替换对应数组。',
    '不要写 `/body/-/children/-`、`/children/-/children/-` 这类中间带 `/-` 的嵌套追加路径；如果要给新追加对象补子数组，先一次性追加完整对象，或先 read_json 获取明确索引后再继续 patch。',
    '如果当前页面结构不确定，先用 read_json 看清实际结构，再决定是 modify_json 还是 replace_json。',
    '单个页面文件里如果要同时补多个字段、列、动作或数据源，优先使用 patch_json 一次完成多处局部修改。',
    '当目标是数组结构的大块调整时，优先 replace_json，不要把数组节点写成 `$.body.children.name`、`$.columns.amount` 或 `$.body/-` 这类混合路径。',
    '最小 PageSchema 示例（注意 pagination.showTotal 使用 JSFunction）：',
    '{',
    '  "name": "opportunityList",',
    '  "state": {',
    '    "loading": { "type": "boolean", "default": false },',
    '    "tableData": { "type": "array", "default": [] }',
    '  },',
    '  "methods": {',
    '    "query": {',
    '      "params": [],',
    '      "body": [{ "type": "setState", "key": "loading", "value": true }]',
    '    }',
    '  },',
    '  "lifecycle": {',
    '    "onMount": [{ "type": "callMethod", "name": "query" }]',
    '  },',
    '  "body": [',
    '    {',
    '      "id": "root-container",',
    '      "component": "Container",',
    '      "props": { "style": { "padding": "24px" } },',
    '      "children": [',
    '        { "component": "Typography.Title", "props": { "level": 4 }, "children": "商机列表" },',
    '        {',
    '          "component": "Table",',
    '          "props": {',
    '            "dataSource": "{{ state.tableData }}", "loading": "{{ state.loading }}", "rowKey": "id",',
    '            "pagination": {',
    '              "current": "{{ state.pagination.current }}", "pageSize": "{{ state.pagination.pageSize }}",',
    '              "total": "{{ state.pagination.total }}", "showSizeChanger": true,',
    '              "showTotal": { "type": "JSFunction", "params": ["total"], "body": "return `共 ${total} 条`" }',
    '            }',
    '          },',
    '          "events": {',
    '            "onChange": [{ "type": "callMethod", "name": "query" }]',
    '          },',
    '          "columns": [',
    '            { "title": "商机名称", "dataIndex": "name", "key": "name" },',
    '            { "title": "操作", "key": "action", "render": { "component": "Space", "children": [{ "component": "Button", "props": { "type": "link", "size": "small" }, "events": { "onClick": [{ "type": "callMethod", "name": "goToDetail", "params": { "record": "{{ record }}" } }] }, "children": "详情" }] } }',
    '          ]',
    '        }',
    '      ]',
    '    }',
    '  ]',
    '}',
    '表单页示例：',
    '{',
    '  "name": "opportunityForm",',
    '  "params": { "id": { "type": "string", "description": "编辑时传入的记录ID" } },',
    '  "state": { "submitting": { "type": "boolean", "default": false }, "formValues": { "type": "object", "default": {} } },',
    '  "methods": {',
    '    "handleSubmit": {',
    '      "params": ["values"],',
    '      "body": [{ "type": "message", "level": "success", "content": "提交成功" }]',
    '    }',
    '  },',
    '  "body": [{',
    '    "component": "Form",',
    '    "props": { "layout": "vertical", "initialValues": "{{ state.formValues }}", "disabled": "{{ state.submitting }}" },',
    '    "events": { "onFinish": [{ "type": "callMethod", "name": "handleSubmit", "params": { "values": "{{ event }}" } }] },',
    '    "children": [{',
    '      "component": "Form.Item",',
    '      "props": { "name": "name", "label": "商机名称", "rules": [{ "required": true, "message": "请输入商机名称" }] },',
    '      "children": [{ "component": "Input", "props": { "placeholder": "请输入商机名称" } }]',
    '    }]',
    '  }]',
    '}',
  ].join('\n'),
};

const gatewayCompositionSkill: AgentSkill = {
  id: 'gateway-composition',
  name: 'GatewayCompositionSkill',
  prompt: [
    '接口正式文件使用 `.api.json` 后缀，不再生成旧 txt shadow doc。',
    '接口文件内容必须是可执行的 GatewayDocumentSchema，顶层必须包含 `id`、`name`、`type: "api-gateway"`、`meta`、`nodes`、`edges`。',
    '绝对禁止生成旧 mock 接口文档或 request/response 占位结构；如果需要新增接口，就是新增真实 Gateway 文件。',
    '每个请求独立一个 Gateway 文件，文件名使用 `{module}-{action}.api.json`；不要把 list/detail/save/delete/submit 合并进同一个文件。',
    '查询、新增、更新、删除必须是 4 个独立接口；不允许出现“提供 XX 的增删改查接口”“管理接口”“CRUD 接口”这类汇总 Gateway。',
    '创建或修改 Gateway 前，先用 `list_gateway_node_contracts` 或 `read_gateway_node_contracts` 读取真实节点契约，再决定节点 kind、props、ports。',
    '默认最小可执行骨架是 `start -> 业务节点 -> end`。',
    '查询类请求优先选择与契约匹配的 `query`、`sql-query`、`data-definition`、`script` 等节点组合。',
    '提交、保存、更新、删除类请求优先选择与契约匹配的 `update`、`sql-write`、`sql-run` 等节点组合。',
    '如果页面需要调用本轮新建 Gateway，页面动作最终必须写 `callGateway.gatewayFileId`，值来自依赖任务产物里的真实 `fileId`，不能写 path、routeUrl 或占位字符串。',
    '如果同名 `.api.json` 已存在，就把任务当成修改已有 Gateway 文件，不要再次 create_json_file。',
    '已有 Gateway 文档需要同时补多个节点、边或 meta 字段时，优先使用 patch_json，而不是连续多次单点 modify_json。',
    '修改节点或边前，如果当前结构不明确，先 read_json 看清实际 nodes / edges，再决定 patch_json、modify_json 或 replace_json。',
    'Gateway CRUD 示例片段：',
    '{',
    '  "id": "opportunity-save",',
    '  "name": "保存商机",',
    '  "type": "api-gateway",',
    '  "meta": { "taskType": "P", "routeUrl": "/opportunity/save", "requestBodyType": "obj", "exitWhenError": false, "logLevel": 1 },',
    '  "nodes": [',
    '    { "id": "node-start", "kind": "start", "label": "开始", "position": { "x": 80, "y": 180 }, "config": { "httpMethod": "POST", "path": "/opportunity/save" } },',
    '    { "id": "node-update", "kind": "update", "label": "保存商机", "position": { "x": 320, "y": 180 }, "config": { "tableId": "opportunity", "updateType": "new", "data": { "__type__": "variable", "value": "request.body" } } },',
    '    { "id": "node-end", "kind": "end", "label": "结束", "position": { "x": 560, "y": 180 }, "config": { "resultType": "data", "returnData": "{{ update.result }}" } }',
    '  ],',
    '  "edges": [',
    '    { "id": "edge-start-update", "source": "node-start", "sourceHandle": "next", "target": "node-update", "targetHandle": "input" },',
    '    { "id": "edge-update-end", "source": "node-update", "sourceHandle": "result", "target": "node-end", "targetHandle": "input" }',
    '  ]',
    '}',
  ].join('\n'),
};

const databaseCompositionSkill: AgentSkill = {
  id: 'database-composition',
  name: 'DatabaseCompositionSkill',
  prompt: [
    '模型正式产物不再是旧 shadow model，而是直接修改真实数据库文档。',
    '模型内容必须是 DatabaseERDocument JSON object，顶层必须包含 `id`、`name`、`databaseType`、`nodes`、`edges`、`groups`。',
    '绝对禁止输出旧 shadow model 的 `name` / `displayName` / `fields` / `indexes` 结构。',
    '执行前先使用 `list_database_documents` 或 `read_database_document` 读取目标数据库。',
    '单次请求默认做“增量改造当前数据库”，不是创建新的独立模型文件。',
    '新增表时要补 `nodes`；新增字段时要写入目标表的 `data.columns`；新增关系时要同步写 `edges`；需要分组时同步维护 `groups`。',
    '如果需求新增业务字段，要同步考虑列表展示字段、详情字段、接口返回字段和可编辑字段。',
    '如果需求涉及流程或审批，要考虑状态字段、审批人/审批时间、审批意见、审批历史以及相关关系是否需要入库。',
    '真实数据库骨架示例：',
    '{',
    '  "id": "db-opportunity",',
    '  "name": "商机数据库",',
    '  "databaseType": "mysql",',
    '  "nodes": [',
    '    {',
    '      "id": "table-opportunity",',
    '      "type": "table",',
    '      "position": { "x": 120, "y": 120 },',
    '      "data": {',
    '        "tableName": "OPPORTUNITY",',
    '        "groupId": "group-business",',
    '        "columns": [',
    '          { "name": "ID", "type": "VARCHAR(32)", "isPrimaryKey": true, "notNull": true },',
    '          { "name": "NAME", "type": "VARCHAR(200)", "notNull": true },',
    '          { "name": "STATUS", "type": "VARCHAR(32)" }',
    '        ]',
    '      }',
    '    }',
    '  ],',
    '  "edges": [],',
    '  "groups": [{ "id": "group-business", "name": "业务分组", "order": 10 }],',
    '  "viewport": { "x": 0, "y": 0, "zoom": 1 }',
    '}',
  ].join('\n'),
};

const consistencyCheckSkill: AgentSkill = {
  id: 'consistency-check',
  name: 'ConsistencyCheckSkill',
  prompt: [
    '在结束前，检查你声称完成的关键内容是否真的已经写入文件。',
    '如果你说“页面、接口、模型都已补齐”，那就确保相应文件中真的有对应字段、列、动作或接口定义。',
    '如果当前需求是管理或维护型模块，结束前再次检查是否仍然只做了列表而遗漏了明显必需的录入、编辑、详情或维护接口。',
    '最终回答只能陈述已真实创建或已真实修改的文件和内容，不能脑补尚未落盘的产物。',
    '如果某类文档还没补齐，就继续使用工具，不要提前结束。',
  ].join('\n'),
};

export function createBuiltinSkillRegistry(): SkillRegistry {
  return new SkillRegistry([
    businessModuleSkill,
    plannerRoutingSkill,
    pageCompositionSkill,
    gatewayCompositionSkill,
    databaseCompositionSkill,
    consistencyCheckSkill,
  ]);
}

export function createPlannerSkillRegistry(): SkillRegistry {
  return new SkillRegistry([businessModuleSkill, plannerRoutingSkill]);
}

export function createSpecialistSkillRegistry(
  role: 'page-specialist' | 'api-specialist' | 'model-specialist' | 'cleanup-specialist',
): SkillRegistry {
  const registry = createBuiltinSkillRegistry();
  switch (role) {
    case 'page-specialist':
      return registry.subset(['business-module', 'page-composition', 'consistency-check']);
    case 'api-specialist':
      return registry.subset(['business-module', 'gateway-composition', 'consistency-check']);
    case 'model-specialist':
      return registry.subset(['business-module', 'database-composition', 'consistency-check']);
    case 'cleanup-specialist':
      return registry.subset(['consistency-check']);
  }
}
