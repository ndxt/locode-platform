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

const pageCompositionSkill: AgentSkill = {
  id: 'page-composition',
  name: 'PageCompositionSkill',
  prompt: [
    '页面文档使用 `.page.json.txt` 后缀。',
    '先判断页面职责，再决定要不要拆成列表页、表单页、详情页、审批页或组合页。',
    '查询型场景通常只需要列表页或看板页。',
    '资料维护型场景通常需要列表页，并按需要补充新建/编辑表单页或详情页。',
    '如果用户说“管理系统”但没有限制只做列表，优先检查是否还需要表单页或详情页来承载录入、编辑、查看等动作。',
    '审批型场景通常要让页面能看到审批状态、审批动作入口、审批历史或关键只读信息。',
    '如果页面里展示了某个关键字段或动作，对应接口和模型通常也要有可追踪的承载。',
    '`components`、`fields`、`columns` 这类节点通常是数组，不要把它们当对象直接补字段。',
    '如果要给 `fields`、`columns`、`components` 新增项，优先使用 JSON Patch 风格的 `add`，并用 `/fields/-` 这类数组尾部路径追加；或整体替换对应数组。',
    '列表页里的 `columns` 往往不在根级，而是在某个表格组件下，例如 `/components/0/columns/-`；不要想当然写成根级 `/columns/-`，除非 read_json 已确认文档根节点确实有 `columns` 数组。',
    '不要写 `/components/-/tabs/-`、`/fields/-/children/-` 这类中间带 `/-` 的嵌套追加路径；如果需要给新追加的对象再补子数组，先一次性追加完整对象，或先 read_json 获取明确索引后再继续 patch。',
    '如果当前页面结构不确定，先用 read_json 看清实际结构，再决定是 modify_json 还是 replace_json。',
    '单个页面文件里如果要同时补多个字段、列、动作或数据源，优先使用 patch_json 一次完成多处局部修改。',
    '当目标是数组结构的大块调整时，优先 replace_json，不要把数组节点写成 `$.fields.name`、`$.columns.amount` 或 `$.fields/-` 这类混合路径。',
    '推荐字段：`name`, `route`, `title`, `layout`, `components`, `dataSources`。',
    '列表页示例：',
    '{',
    '  "name": "opportunityList",',
    '  "route": "/opportunities",',
    '  "title": "商机列表",',
    '  "layout": { "type": "table-page" },',
    '  "components": [',
    '    { "type": "table", "columns": [] }',
    '  ],',
    '  "dataSources": []',
    '}',
    '表单页示例：',
    '{',
    '  "name": "opportunityForm",',
    '  "route": "/opportunities/form",',
    '  "title": "商机表单",',
    '  "layout": { "type": "form-page" },',
    '  "components": [',
    '    { "type": "form", "fields": [] }',
    '  ],',
    '  "dataSources": []',
    '}',
  ].join('\n'),
};

const apiSurfaceSkill: AgentSkill = {
  id: 'api-surface',
  name: 'ApiSurfaceSkill',
  prompt: [
    '接口文档使用 `.api.json.txt` 后缀。',
    '不要默认所有业务都要完整 CRUD，也不要只因为已有列表接口就忽略明显需要的动作接口。',
    '先判断这是查询接口、详情接口、创建接口、更新接口、删除接口，还是提交/审批/驳回/历史等流程接口。',
    '如果用户需求涉及新增、编辑、删除或维护，通常要考虑 create/update/delete 相关接口。',
    '如果需求涉及详情查看，通常要考虑 detail 接口。',
    '如果需求是“管理系统”且未明确限制范围，先检查列表接口之外是否还需要 detail/create/update 等维护接口。',
    '如果需求涉及审批或受控变更，通常要考虑 submit/approve/reject/history 或专门的动作接口。',
    '已有接口文档需要同时补多个请求/响应字段或动作时，优先使用 patch_json，而不是连续多次单点 modify_json。',
    '如果同名接口文档已经存在，就把任务当成修改已有文档，不要再次 create_json_file。',
    '如果要往 `interfaces`、`actions`、`request.body`、`response.items` 这类数组追加项，优先使用 JSON Patch 风格的 `add` 和 `/interfaces/-` 这类路径。',
    '不要写 `/interfaces/-/fields/-` 这类中间带 `/-` 的嵌套追加路径；要么一次性追加完整接口对象，要么先 read_json 获取明确索引后再继续 patch。',
    '列表型接口示例：',
    '{',
    '  "name": "listCustomers",',
    '  "method": "GET",',
    '  "path": "/api/customers",',
    '  "summary": "客户列表",',
    '  "request": { "query": [] },',
    '  "response": { "items": [] }',
    '}',
    '动作型接口示例：',
    '{',
    '  "name": "submitContractAmountApproval",',
    '  "method": "POST",',
    '  "path": "/api/opportunities/{id}/contract-amount/approval",',
    '  "summary": "提交合同金额变更审批",',
    '  "request": { "body": [] },',
    '  "response": { "success": true }',
    '}',
  ].join('\n'),
};

const modelEvolutionSkill: AgentSkill = {
  id: 'model-evolution',
  name: 'ModelEvolutionSkill',
  prompt: [
    '模型文档使用 `.model.json.txt` 后缀。',
    '推荐字段：`name`, `displayName`, `fields`, `indexes`。',
    '字段设计要和页面展示、接口入参出参保持一致。',
    '已有模型如果要同时新增多个字段、索引或状态枚举，优先使用 patch_json 一次完成多处局部调整。',
    '如果要往 `fields` 或 `indexes` 数组追加项，优先使用 JSON Patch 风格的 `add` 和 `/fields/-`、`/indexes/-` 这类路径。',
    '不要写 `/fields/-/children/-` 这类中间带 `/-` 的嵌套追加路径；如果要补嵌套数组内容，先追加完整对象，或先 read_json 获取明确索引后再 patch。',
    '如果需求新增业务字段，要同步考虑列表展示字段、详情字段、接口返回字段和可编辑字段。',
    '如果需求涉及流程或审批，要考虑状态字段、审批人/审批时间、审批意见、审批历史等是否需要建模。',
    '基础示例：',
    '{',
    '  "name": "customer",',
    '  "displayName": "客户",',
    '  "fields": [',
    '    { "name": "id", "type": "string", "required": true }',
    '  ],',
    '  "indexes": []',
    '}',
    '审批扩展示例：',
    '{',
    '  "name": "opportunity",',
    '  "displayName": "商机",',
    '  "fields": [',
    '    { "name": "approvalStatus", "type": "string", "required": false },',
    '    { "name": "approvalHistory", "type": "array", "required": false }',
    '  ],',
    '  "indexes": []',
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
    pageCompositionSkill,
    apiSurfaceSkill,
    modelEvolutionSkill,
    consistencyCheckSkill,
  ]);
}

export function createPlannerSkillRegistry(): SkillRegistry {
  return createBuiltinSkillRegistry();
}

export function createSpecialistSkillRegistry(role: 'page-specialist' | 'api-specialist' | 'model-specialist' | 'cleanup-specialist'): SkillRegistry {
  const registry = createBuiltinSkillRegistry();
  switch (role) {
    case 'page-specialist':
      return registry.subset(['business-module', 'page-composition', 'consistency-check']);
    case 'api-specialist':
      return registry.subset(['business-module', 'api-surface', 'consistency-check']);
    case 'model-specialist':
      return registry.subset(['business-module', 'model-evolution', 'consistency-check']);
    case 'cleanup-specialist':
      return registry.subset(['consistency-check']);
  }
}
