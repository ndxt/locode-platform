import { describe, expect, it } from 'vitest';
import { runPageStaticTestCase } from '../page-static-runner';
import type { TestCaseDraft } from '../types';

function staticCase(): TestCaseDraft {
  return {
    caseId: 'page-static-1',
    targetFileId: 'page-1',
    targetFileType: 'page',
    name: '页面静态结构检查',
    enabled: true,
    source: 'ai',
    tags: ['ai', 'static', 'page-schema'],
    content: {
      kind: 'page-static',
      validatorVersion: 1,
      checks: ['schema', 'forms', 'gateway'],
    },
  };
}

describe('page static runner', () => {
  it('turns page static validation categories into assertion results', async () => {
    const result = await runPageStaticTestCase(staticCase(), {
      document: {
        id: 'page-1',
        name: '页面一',
        body: [
          {
            id: 'form',
            component: 'Form',
            children: [
              {
                id: 'item',
                component: 'Form.Item',
                props: { label: '名称' },
                children: [{ id: 'input', component: 'Input' }],
              },
            ],
          },
        ],
      },
    });

    expect(result.status).toBe('failed');
    expect(result.assertionResults.map((item) => item.name)).toEqual(
      expect.arrayContaining([expect.stringContaining('form-item-name-missing')]),
    );
    expect(result.assertionResults.some((item) => item.message?.includes('props.name'))).toBe(true);
  });

  it('loads the page document when it is not provided directly', async () => {
    const result = await runPageStaticTestCase(staticCase(), {
      loadPageDocument: async () => ({
        id: 'page-1',
        name: '页面一',
        body: [{ id: 'title', component: 'Typography.Title', children: '页面一' }],
      }),
    });

    expect(result.status).toBe('passed');
    expect(result.assertionResults.some((item) => item.target === 'schema')).toBe(true);
  });
});
