import { describe, expect, it } from 'vitest';
import {
  createIssueTemplateMarkdown,
  createIssueComposeDraft,
  getMissingTemplateFields,
  restoreIssueComposeDraft,
  serializeIssueTemplate,
} from './templates';
import type { IssueDraft } from './types';

const baseDraft: IssueDraft = {
  taskTitle: '',
  taskContent: '',
  taskClass: 'T',
  taskPriority: 'C',
  labels: [],
};

describe('Issue templates', () => {
  it('serializes a bug form into stable Markdown with a version marker', () => {
    const markdown = serializeIssueTemplate(
      'bug',
      {
        problem: '保存后列表为空',
        steps: '1. 打开列表\n2. 点击保存',
        expected: '显示新数据',
        actual: '列表仍为空',
        environment: 'Chrome',
        supplemental: '![截图](#locode-file/file-1)',
      },
      { relatedResources: '[@页面 订单列表](#locode-resource/page/page-1)' },
    );

    expect(markdown).toContain('<!-- locode-issue-template:bug@2 -->');
    expect(markdown).toContain('## 问题描述\n\n保存后列表为空');
    expect(markdown.indexOf('## 复现步骤')).toBeLessThan(markdown.indexOf('## 预期结果'));
    expect(markdown).toContain('## 关联资源');
    expect(markdown).toContain('## 补充材料（选填）');
  });

  it('reports all missing recommended fields', () => {
    expect(
      getMissingTemplateFields(
        'feature',
        serializeIssueTemplate('feature', { background: '已有背景' }),
      ).map((item) => item.id),
    ).toEqual(['value', 'requirement', 'acceptance']);
  });

  it('does not treat comments and empty list scaffolds as completed sections', () => {
    const markdown = createIssueTemplateMarkdown('bug');

    expect(getMissingTemplateFields('bug', markdown).map((item) => item.id)).toEqual([
      'problem',
      'steps',
      'expected',
      'actual',
    ]);
  });

  it('migrates a legacy draft into the matching structured template', () => {
    const legacy: IssueDraft = {
      ...baseDraft,
      taskTitle: '旧 Bug 草稿',
      taskContent: '旧正文不会丢失',
      taskClass: 'B',
    };

    const restored = restoreIssueComposeDraft(legacy, createIssueComposeDraft(baseDraft));

    expect(restored.templateId).toBe('bug');
    expect(restored.version).toBe(2);
    expect(restored.issueDraft.taskContent).toContain('## 问题描述\n\n旧正文不会丢失');
    expect(restored.issueDraft.taskContent).toContain('<!-- locode-issue-template:bug@2 -->');
  });

  it('migrates version 1 answer drafts into one Markdown body', () => {
    const restored = restoreIssueComposeDraft(
      {
        version: 1,
        templateId: 'bug',
        templateVersion: 1,
        answers: {
          problem: '列表为空',
          steps: '1. 点击保存',
          expected: '出现数据',
          actual: '没有数据',
          supplemental: '![截图](#locode-file/file-1)',
        },
        issueDraft: { ...baseDraft, taskClass: 'B' },
      },
      createIssueComposeDraft(baseDraft),
    );

    expect(restored.version).toBe(2);
    expect(restored.issueDraft.taskContent).toContain('## 实际结果\n\n没有数据');
    expect(restored.issueDraft.taskContent).toContain('![截图](#locode-file/file-1)');
  });

  it('lets an explicit deep-link Bug template override an older task draft', () => {
    const fallback = createIssueComposeDraft({ ...baseDraft, taskClass: 'B' }, 'bug', {
      relatedResources: '[@页面 列表](#locode-resource/page/page-1)',
    });
    const restored = restoreIssueComposeDraft(
      createIssueComposeDraft({ ...baseDraft, taskTitle: '旧任务', taskClass: 'T' }, 'task'),
      fallback,
      { preferFallbackTemplate: true },
    );

    expect(restored.templateId).toBe('bug');
    expect(restored.issueDraft.taskTitle).toBe('');
    expect(restored.issueDraft.taskContent).toContain('#locode-resource/page/page-1');
  });

  it('restores a chooser draft before a template has been selected', () => {
    const chooserDraft = {
      ...createIssueComposeDraft({ ...baseDraft, taskTitle: '保留标题' }),
    };

    expect(
      restoreIssueComposeDraft(chooserDraft, createIssueComposeDraft(baseDraft)).issueDraft
        .taskTitle,
    ).toBe('保留标题');
  });
});
