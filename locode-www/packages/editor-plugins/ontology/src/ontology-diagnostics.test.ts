import { describe, expect, it } from 'vitest';
import { createOntologyStudioPlugin } from './plugin';

const file = { id: 'model', type: 'ontology', name: '库存模型' };
const provider = createOntologyStudioPlugin().contributes!.diagnosticProviders![0]!;

describe('ontology model issues in the host console', () => {
  it('retains model structure, relationship, action and policy issue messages', async () => {
    const diagnostics = await provider.provide({
      file,
      content: {
        objects: [{ id: 'stock' }, { id: 'stock' }],
        links: [{ id: 'items', from: 'stock', to: 'missing' }],
        actions: [{ id: 'submit', target: 'missing', security: { policy: 'owner' } }],
        policies: [{ id: 'owner', object: 'stock' }],
      },
    });
    expect(diagnostics.map((item) => item.message)).toEqual([
      '对象 ID 缺失或重复：stock',
      '关系 items 的端点不存在或不唯一',
      'submit 的对象引用不存在或不唯一',
      'owner 的对象引用不存在或不唯一',
      '动作 submit 的权限策略不存在、不唯一或对象不匹配',
    ]);
    expect(new Set(diagnostics.map((item) => item.id)).size).toBe(diagnostics.length);
    expect(diagnostics.every((item) => item.file === file && item.level === 'error')).toBe(true);
  });

  it('recomputes from the current working document without retaining repaired issues', async () => {
    const content = { objects: [{ id: '' }], links: [] };
    expect(await provider.provide({ file, content })).toHaveLength(1);
    content.objects[0]!.id = 'stock';
    expect(await provider.provide({ file, content })).toEqual([]);
    expect(await provider.provide({ file })).toEqual([]);
  });

  it('preserves collection format issue details while keeping the original content', async () => {
    const content = { objects: 'unfinished', links: [] };
    const diagnostics = await provider.provide({ file, content });
    expect(diagnostics.map((item) => item.message)).toEqual([
      '集合格式不正确：objects；请通过 JSON 修正，原文已保留。',
    ]);
    expect(content.objects).toBe('unfinished');
  });
});
