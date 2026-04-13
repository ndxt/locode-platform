import { describe, expect, it } from 'vitest';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import { buildSpecialistSystemPrompt, buildSystemPrompt } from './prompt';
import { createComponentContractTools } from '../tools/component-contract-tools';
import { createPlannerSkillRegistry, createSpecialistSkillRegistry } from '../skills/registry';
import { createDefaultToolRegistry, ToolRegistry } from '../tools/registry';

describe('buildSystemPrompt', () => {
  it('keeps planner focused on task routing instead of detailed page schema generation', () => {
    const prompt = buildSystemPrompt(
      createPlannerSkillRegistry(),
      new ToolRegistry(createComponentContractTools()),
    );

    expect(prompt).toContain('你的职责是分析需求、读取现状、拆分任务，并输出 execution_plan');
    expect(prompt).toContain('execution_plan 只允许描述任务简报');
    expect(prompt).toContain('不要在 execution_plan 里写具体页面 JSON');
    expect(prompt).toContain('必须先输出执行计划');
    expect(prompt).toContain('<execution_plan>');
    expect(prompt).toContain('规划阶段只允许使用只读工具');
    expect(prompt).toContain('list_component_contracts');
    expect(prompt).toContain(
      'owner 只能是：page-specialist、api-specialist、model-specialist、cleanup-specialist',
    );
    expect(prompt).toContain('不要输出 `(none)`、`none` 这类占位任务');
    expect(prompt).toContain('execution_plan 只允许描述任务简报');
    expect(prompt).toContain('默认把它理解为可查询且可维护的业务模块');
    expect(prompt).toContain('api 任务必须使用 `.api.json`');
    expect(prompt).toContain('查询、新增、更新、删除是四类独立接口任务');
    expect(prompt).toContain('dependsOn');
    expect(prompt).toContain('contextHints');
    expect(prompt).toContain('list_database_documents');
    expect(prompt).toContain('read_database_document');
    expect(prompt).toContain('targetDatabaseFileId');
    expect(prompt).toContain('targetDatabaseName');
    expect(prompt).toContain('BusinessModuleSkill');
    expect(prompt).toContain('PlannerRoutingSkill');
    expect(prompt).not.toContain('PageCompositionSkill');
    expect(prompt).not.toContain('PageSchema 的渲染入口');
    expect(prompt).not.toContain('JSFunction 必须使用当前格式');
  });

  it('builds a page specialist prompt with real PageSchema and component contract guidance', () => {
    const prompt = buildSpecialistSystemPrompt(
      'page-specialist',
      createSpecialistSkillRegistry('page-specialist'),
      new ToolRegistry(createComponentContractTools()),
    );

    expect(prompt).toContain('你是低代码编辑器中的页面专家');
    expect(prompt).toContain('不要输出 execution_plan');
    expect(prompt).toContain('只完成自己负责的单个任务');
    expect(prompt).toContain('默认第一条回复就应该是一个 XML 工具块');
    expect(prompt).toContain('PageCompositionSkill');
    expect(prompt).toContain('页面文件内容必须是 @shenbi/schema 的 PageSchema JSON object');
    expect(prompt).toContain(
      '绝对禁止生成旧版根级 `layout`、`components`、`route`、`title` 页面结构',
    );
    expect(prompt).toContain('PageSchema 的渲染入口必须是 `body: SchemaNode | SchemaNode[]`');
    expect(prompt).toContain('组件节点必须使用 SchemaNode');
    expect(prompt).toContain('每个 SchemaNode 都必须带唯一 id');
    expect(prompt).toContain('Table 的列应该写在 Table 节点的 `columns` 数组');
    expect(prompt).toContain('不要写到 `props.columns`');
    expect(prompt).toContain('不要把表格列误写到 `Table.children`');
    expect(prompt).toContain('默认理解为修改 Table 的 `columns`');
    expect(prompt).toContain('先 `read_json` 确认目标 Table 节点和现有 `columns`');
    expect(prompt).toContain('优先使用 JSON Pointer 的 `/.../columns/-`');
    expect(prompt).toContain('JSFunction 必须使用当前格式');
    expect(prompt).toContain('Tag.props.color');
    expect(prompt).toContain('只能写表达式字符串 `"{{ ... }}"`');
    expect(prompt).toContain(
      '`methods.{name}` 使用 `{ "params": ["values"], "body": ActionChain }`',
    );
    expect(prompt).toContain('`lifecycle` 可包含 `onLoad`, `onMount`, `onUnmount`');
    expect(prompt).toContain('`watchers` 用于监听变化');
    expect(prompt).toContain('read_component_contracts');
    expect(prompt).toContain('单文件多处变更时优先使用 patch_json');
    expect(prompt).toContain('JSON Patch 风格的 add / replace / remove / test');
    expect(prompt).toContain('`/path/-`');
    expect(prompt).toContain('`/-` 只能出现在路径最后一段');
    expect(prompt).toContain('优先使用 create_json_file、patch_json');
    expect(prompt).toContain('如果同名 .page.json 已存在，就不要再 create_json_file');
    expect(prompt).toContain('modify_json 只适合修改明确存在的对象路径或数组索引路径');
  });

  it('does not leak page composition details into non-page specialist prompts', () => {
    const prompt = buildSpecialistSystemPrompt(
      'api-specialist',
      createSpecialistSkillRegistry('api-specialist'),
      createDefaultToolRegistry({} satisfies PluginContext),
    );

    expect(prompt).toContain('GatewayCompositionSkill');
    expect(prompt).not.toContain('PageCompositionSkill');
    expect(prompt).not.toContain('PageSchema 的渲染入口');
    expect(prompt).toContain('.api.json');
    expect(prompt).toContain('GatewayDocumentSchema');
    expect(prompt).toContain('真实节点契约');
    expect(prompt).toContain('一请求一文件');
    expect(prompt).toContain('查询、新增、更新、删除、详情、提交等动作都必须拆成独立 Gateway 文件');
    expect(prompt).toContain('绝对不要生成“管理接口”');
    expect(prompt).toContain('gatewayFileId');
    expect(prompt).toContain('list_gateway_node_contracts');
    expect(prompt).toContain('read_gateway_node_contracts');
    expect(prompt).not.toContain('.api.json.txt');
    expect(prompt).not.toContain('interfaces');
  });

  it('builds a model specialist prompt around real database documents', () => {
    const prompt = buildSpecialistSystemPrompt(
      'model-specialist',
      createSpecialistSkillRegistry('model-specialist'),
      createDefaultToolRegistry({} satisfies PluginContext),
    );

    expect(prompt).toContain('DatabaseCompositionSkill');
    expect(prompt).toContain('DatabaseERDocument');
    expect(prompt).toContain('list_database_documents');
    expect(prompt).toContain('read_database_document');
    expect(prompt).toContain('replace_database_document');
    expect(prompt).toContain('modify_database_document');
    expect(prompt).toContain('targetDatabaseFileId');
    expect(prompt).not.toContain('.model.json.txt');
    expect(prompt).toContain('`fields` / `indexes`');
  });
});
