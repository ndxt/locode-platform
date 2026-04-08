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

  toPromptText(): string {
    return this.skills.map((skill) => `## ${skill.name}\n${skill.prompt}`).join('\n\n');
  }
}

const pageJsonSkill: AgentSkill = {
  id: 'page-json',
  name: 'PageJsonSkill',
  prompt: [
    'Use this shape for page description documents.',
    'Filename must end with `.page.json.txt`.',
    'Recommended top-level fields: `name`, `route`, `title`, `layout`, `components`, `dataSources`.',
    'Example:',
    '{',
    '  "name": "customerList",',
    '  "route": "/customers",',
    '  "title": "Customer List",',
    '  "layout": { "type": "table-page" },',
    '  "components": [],',
    '  "dataSources": []',
    '}',
  ].join('\n'),
};

const apiJsonSkill: AgentSkill = {
  id: 'api-json',
  name: 'ApiJsonSkill',
  prompt: [
    'Use this shape for API contract or gateway-like documents.',
    'Filename must end with `.api.json.txt`.',
    'Recommended top-level fields: `name`, `method`, `path`, `summary`, `request`, `response`.',
    'Example:',
    '{',
    '  "name": "listCustomers",',
    '  "method": "GET",',
    '  "path": "/api/customers",',
    '  "summary": "List customers",',
    '  "request": { "query": [] },',
    '  "response": { "items": [] }',
    '}',
  ].join('\n'),
};

const modelJsonSkill: AgentSkill = {
  id: 'model-json',
  name: 'ModelJsonSkill',
  prompt: [
    'Use this shape for entity or data model documents.',
    'Filename must end with `.model.json.txt`.',
    'Recommended top-level fields: `name`, `displayName`, `fields`, `indexes`.',
    'Example:',
    '{',
    '  "name": "customer",',
    '  "displayName": "Customer",',
    '  "fields": [',
    '    { "name": "id", "type": "string", "required": true }',
    '  ],',
    '  "indexes": []',
    '}',
  ].join('\n'),
};

export function createBuiltinSkillRegistry(): SkillRegistry {
  return new SkillRegistry([pageJsonSkill, apiJsonSkill, modelJsonSkill]);
}
