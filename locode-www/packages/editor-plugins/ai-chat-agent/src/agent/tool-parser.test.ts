import { describe, expect, it } from 'vitest';
import { parseExecutionPlan, parseToolCall } from './tool-parser';

describe('parseToolCall', () => {
  it('parses a tool call block', () => {
    const parsed = parseToolCall('<tool name="list_files">\n{"docType":"page"}\n</tool>');

    expect(parsed).toEqual({
      name: 'list_files',
      input: { docType: 'page' },
      raw: '<tool name="list_files">\n{"docType":"page"}\n</tool>',
    });
  });

  it('returns null for plain assistant text', () => {
    expect(parseToolCall('Created 3 files for you.')).toBeNull();
  });

  it('recovers a missing closing brace in tool input', () => {
    const parsed = parseToolCall(
      '<tool name="create_json_file">\n{"docType":"model","content":{"name":"user"}\n</tool>',
    );
    expect(parsed?.input).toEqual({
      docType: 'model',
      content: {
        name: 'user',
      },
    });
  });

  it('defaults list_files to an empty object when the input is blank', () => {
    const parsed = parseToolCall('<tool name="list_files">\n\n</tool>');
    expect(parsed?.input).toEqual({});
  });
});

describe('parseExecutionPlan', () => {
  it('parses an execution plan block', () => {
    const parsed = parseExecutionPlan(
      '<execution_plan>\n{"summary":"准备创建订单页。","tasks":[{"id":"task-page-orders","owner":"page-specialist","action":"create","docType":"page","fileName":"orders.page.json","purpose":"列表页","acceptanceCriteria":["存在订单列表页文档","列表页包含订单字段列"]}]}\n</execution_plan>',
    );

    expect(parsed).toEqual({
      raw: '<execution_plan>\n{"summary":"准备创建订单页。","tasks":[{"id":"task-page-orders","owner":"page-specialist","action":"create","docType":"page","fileName":"orders.page.json","purpose":"列表页","acceptanceCriteria":["存在订单列表页文档","列表页包含订单字段列"]}]}\n</execution_plan>',
      plan: {
        summary: '准备创建订单页。',
        tasks: [
          {
            id: 'task-page-orders',
            owner: 'page-specialist',
            action: 'create',
            docType: 'page',
            fileName: 'orders.page.json',
            purpose: '列表页',
            acceptanceCriteria: ['存在订单列表页文档', '列表页包含订单字段列'],
          },
        ],
      },
    });
  });

  it('returns null for plain assistant text', () => {
    expect(parseExecutionPlan('已整理出执行计划。')).toBeNull();
  });

  it('rejects the deprecated steps format', () => {
    expect(() =>
      parseExecutionPlan(
        '<execution_plan>\n{"summary":"旧格式","steps":[{"toolName":"create_json_file"}]}\n</execution_plan>',
      ),
    ).toThrow('Execution plan uses deprecated steps format');
  });

  it('normalizes delete tasks to cleanup-specialist even when the planner assigns another owner', () => {
    const parsed = parseExecutionPlan(
      '<execution_plan>\n{"summary":"准备删除旧接口。","tasks":[{"id":"task-delete-update","owner":"api-specialist","action":"delete","docType":"api","fileName":"opportunityUpdate.api.json","purpose":"删除旧更新接口","acceptanceCriteria":["删除旧接口文档"]}]}\n</execution_plan>',
    );

    expect(parsed?.plan.tasks).toEqual([
      {
        id: 'task-delete-update',
        owner: 'cleanup-specialist',
        action: 'delete',
        docType: 'api',
        fileName: 'opportunityUpdate.api.json',
        purpose: '删除旧更新接口',
        acceptanceCriteria: ['删除旧接口文档'],
      },
    ]);
  });

  it('rejects bundled CRUD api tasks that try to use one gateway file for all actions', () => {
    expect(() =>
      parseExecutionPlan(
        '<execution_plan>\n{"summary":"准备创建会议信息接口。","tasks":[{"id":"task-api-meeting","owner":"api-specialist","action":"create","docType":"api","fileName":"meeting_manage.api.json","purpose":"提供会议信息的增删改查接口","acceptanceCriteria":["生成会议信息增删改查接口"]}]}\n</execution_plan>',
      ),
    ).toThrow(
      'API task "meeting_manage.api.json" bundles multiple CRUD actions. Query/create/update/delete must be split into separate .api.json files',
    );
  });
});
