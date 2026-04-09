import { describe, expect, it } from 'vitest';
import { buildSystemPrompt } from './prompt';
import { createBuiltinSkillRegistry } from '../skills/registry';
import { ToolRegistry } from '../tools/registry';

describe('buildSystemPrompt', () => {
  it('guides the agent to decide outputs by business intent and only report persisted results', () => {
    const prompt = buildSystemPrompt(createBuiltinSkillRegistry(), new ToolRegistry([]));

    expect(prompt).toContain('先理解业务意图，再判断需要哪些页面、接口、模型文档');
    expect(prompt).toContain('不要机械套固定数量模板');
    expect(prompt).toContain('最终回答只能陈述已经真实落盘或删除的结果');
    expect(prompt).toContain('必须先发起聊天内确认');
    expect(prompt).toContain('最终回答不要重复需求分析');
    expect(prompt).toContain('默认把它理解为可查询且可维护的业务模块');
    expect(prompt).toContain('BusinessModuleSkill');
    expect(prompt).toContain('ConsistencyCheckSkill');
  });
});
