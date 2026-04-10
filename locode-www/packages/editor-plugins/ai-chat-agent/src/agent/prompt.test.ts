import { describe, expect, it } from 'vitest';
import { buildSpecialistSystemPrompt, buildSystemPrompt } from './prompt';
import { createBuiltinSkillRegistry } from '../skills/registry';
import { ToolRegistry } from '../tools/registry';

describe('buildSystemPrompt', () => {
  it('guides the agent to decide outputs by business intent and only report persisted results', () => {
    const prompt = buildSystemPrompt(createBuiltinSkillRegistry(), new ToolRegistry([]));

    expect(prompt).toContain('你的职责是分析需求、读取现状、拆分任务，并输出 execution_plan');
    expect(prompt).toContain('execution_plan 只允许描述任务简报');
    expect(prompt).toContain('必须先输出执行计划');
    expect(prompt).toContain('<execution_plan>');
    expect(prompt).toContain('规划阶段只允许使用只读工具');
    expect(prompt).toContain('owner 只能是：page-specialist、api-specialist、model-specialist、cleanup-specialist');
    expect(prompt).toContain('execution_plan 只允许描述任务简报');
    expect(prompt).toContain('默认把它理解为可查询且可维护的业务模块');
    expect(prompt).toContain('BusinessModuleSkill');
    expect(prompt).toContain('ConsistencyCheckSkill');
  });

  it('builds a specialist prompt that forbids execution_plan and focuses on one task', () => {
    const prompt = buildSpecialistSystemPrompt(
      'page-specialist',
      createBuiltinSkillRegistry(),
      new ToolRegistry([]),
    );

    expect(prompt).toContain('你是低代码编辑器中的页面专家');
    expect(prompt).toContain('不要输出 execution_plan');
    expect(prompt).toContain('只完成自己负责的单个任务');
    expect(prompt).toContain('默认第一条回复就应该是一个 XML 工具块');
    expect(prompt).toContain('PageCompositionSkill');
    expect(prompt).toContain('`components`、`fields`、`columns` 这类节点通常是数组');
    expect(prompt).toContain('modify_json 只适合修改明确存在的对象路径或数组索引路径');
  });
});
