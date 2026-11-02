import { describe, expect, it, vi } from 'vitest';
import { buildLocodePrompt } from '../packages/locode-bridge/src/LocodeAgentPanel.js';
import {
  buildConfirmedDictionaryRefreshPayload,
  isConfirmedDictionaryWrite,
  publishConfirmedDictionaryWriteRefresh,
  resolveConfirmedDictionaryCatalogCode,
} from '../packages/locode-bridge/src/dictionaryWriteRefresh.js';
import {
  LOCODE_DICTIONARY_CREATE_TOOL_NAME,
  LOCODE_DICTIONARY_UPDATE_TOOL_NAME,
  LOCODE_INTERNAL_TOOLS,
} from '../packages/locode-mcp/src/toolDefinitions.js';

describe('locode agent prompt context', () => {
  it('marks hidden DB AI context active files as precise readable context', () => {
    const prompt = buildLocodePrompt(
      '现在连了哪些库？',
      {
        vfs: {} as never,
        getProjectId: () => 'app-1',
        getLocodeContext: () => ({ applicationId: 'app-1' }),
        getActiveFile: () => ({
          fileId: '__db_resource__svc__context',
          fileName: 'AI测试库',
          filePath: '/__db_resource__svc__context.db.json',
          docType: 'tableDesign',
        }),
      },
      { commands: { execute: async () => undefined } } as never,
    );

    expect(prompt).toContain('activeFileId: __db_resource__svc__context');
    expect(prompt).toContain('activeFilePath: __db_resource__svc__context.db.json');
    expect(prompt).toContain('activeFileDbContext: DB resource or hidden DB AI context');
    expect(prompt).not.toContain('dbMetadataTools:');
    expect(prompt).not.toContain('testCaseGeneration:');
    expect(prompt.length).toBeLessThan(1000);
  });

  it.each([
    ['/每日打卡/打卡录入.api.json', '每日打卡/打卡录入.api.json'],
    ['/workspace/计划.md', 'workspace/计划.md'],
  ])('uses the actual project-relative active file path %s', (filePath, expectedPath) => {
    const prompt = buildLocodePrompt(
      '检查当前文件',
      {
        vfs: {} as never,
        getProjectId: () => 'app-1',
        getActiveFile: () => ({ fileId: 'file', fileName: '当前文件', filePath }),
      },
      {} as never,
    );
    expect(prompt).toContain(`activeFilePath: ${expectedPath}`);
  });

  it('keeps resource and design document identities separate for a previously selected target', () => {
    const prompt = buildLocodePrompt(
      '生成用户表 CRUD',
      {
        vfs: {} as never,
        getProjectId: () => 'app-1',
        getActiveFile: () => ({
          fileId: 'home-page',
          fileName: 'home',
          filePath: '/home.page.json',
          docType: 'page',
        }),
      },
      { commands: { execute: async () => undefined } } as never,
      {
        fileId: 'design-file-1',
        fileName: '业务表设计',
        docType: 'tableDesign',
        resourceId: 'svc-selected',
        docId: 'doc-selected',
        selectionSource: 'developer-selection',
        targets: {} as never,
      },
    );

    expect(prompt).toContain('activeFileId: home-page');
    expect(prompt).toContain(
      'selectedDatabaseTarget: {"resourceId":"svc-selected","docId":"doc-selected","fileId":"design-file-1","source":"developer-selection"}',
    );
    expect(prompt).not.toContain('defaultDatabaseContext');
    expect(prompt.length).toBeLessThan(1100);
  });

  it('shows unresolved candidates without turning the default database into a selected target', () => {
    const prompt = buildLocodePrompt(
      '先整理需求，再生成表',
      { vfs: {} as never, getProjectId: () => 'app-1' },
      {} as never,
      {
        selectionRequired: 'resource',
        resource: { status: 'selection-required' },
        document: { status: 'selection-required' },
        resources: [
          { serviceId: 'db-1', serviceName: 'First' },
          { serviceId: 'db-2', serviceName: 'Default', asDefault: 'T' },
        ],
        documents: [
          { docId: 'design-1', docName: 'One' },
          { docId: 'design-2', docName: 'Two' },
        ],
      },
    );
    expect(prompt).toContain('databaseSelectionRequired:');
    expect(prompt).toContain('"serviceId":"db-2"');
    expect(prompt).toContain('"docId":"design-2"');
    expect(prompt).toContain('Continue read-only discovery and unrelated tasks.');
    expect(prompt).not.toContain('selectedDatabaseTarget:');
  });

  it('keeps confirmed execution targets when the developer merely views another ER document', () => {
    const prompt = buildLocodePrompt(
      '在当前文档生成表',
      {
        vfs: {} as never,
        getProjectId: () => 'app-1',
        getActiveFile: () => ({ fileId: 'new-doc', docType: 'tableDesign' }),
      },
      {} as never,
      {
        fileId: 'old-doc',
        docType: 'tableDesign',
        resourceId: 'old-resource',
        docId: 'old-doc',
        selectionSource: 'developer-selection',
        targets: {} as never,
      },
    );
    expect(prompt).toContain('activeFileId: new-doc');
    expect(prompt).toContain('selectedDatabaseTarget:');
    expect(prompt).toContain('old-resource');
  });

  it('preserves scoped authorization and design boundaries without a repeated tool catalogue', () => {
    const options = {
      vfs: {} as never,
      getProjectId: () => 'app-1',
      getLocodeContext: () => ({ applicationId: 'app-1' }),
    };
    const context = { commands: { execute: async () => undefined } } as never;

    const assistantPrompt = buildLocodePrompt(
      '配置请假字典',
      options,
      context,
      undefined,
      'assistant',
    );
    expect(assistantPrompt).toContain(
      'Read-only discovery within the task needs no additional user confirmation',
    );
    expect(assistantPrompt).toContain('Reuse existing scope authorization');
    expect(assistantPrompt).toContain(
      'honor tool previews, permission gates and action-specific confirmation',
    );
    expect(assistantPrompt).not.toContain('mcp__');

    const designPrompt = buildLocodePrompt(
      '规划请假字典',
      options,
      context,
      undefined,
      'design',
      'plans/dictionary.md',
    );
    expect(designPrompt).toContain('planFilePath: plans/dictionary.md');
    expect(designPrompt).toContain('必须只生成或更新 runtime 指定的该 Markdown 计划文档');
    expect(designPrompt).toContain('建议可调整或跳过');
    expect(designPrompt).toContain('研发、审核和进度更新任务');
    expect(designPrompt).toContain('由开发者自行完成或明确交给 ShenBi 执行');
    expect(designPrompt).toContain('禁止生成实现代码');
    expect(designPrompt).toContain('字典创建/更新、菜单同步、元数据同步、建表、保存草稿、发布表');
    expect(designPrompt).toContain('也不读取业务表样本');
    expect(designPrompt).toContain('只读 SQL 预览');
    expect(designPrompt).toContain('ExitPlanMode');
    expect(designPrompt.length).toBeLessThan(1200);
  });

  it.each(['plan', 'requirement'])(
    'keeps a %s Markdown plan as ordinary file context for the current request',
    (docType) => {
      const options = {
        vfs: {} as never,
        getActiveFile: () => ({
          fileId: 'local-plan',
          docType,
          filePath: '/module/研发计划.md',
          isDirty: true,
        }),
      };
      for (const text of ['按照当前计划持续开发', '审核当前计划', '更新计划进度', '继续']) {
        const prompt = buildLocodePrompt(text, options, {} as never);
        expect(prompt).toContain('activeFileId: local-plan');
        expect(prompt).toContain('activeFilePath: module/研发计划.md');
        expect(prompt).toContain(`activeFileDocType: ${docType}`);
        expect(prompt.endsWith(text)).toBe(true);
        expect(prompt).not.toContain('requestedPlanDocumentId:');
        expect(prompt).not.toContain('plan_host');
        expect(prompt.length).toBeLessThan(1000);
      }
    },
  );

  it('keeps dictionary preview and confirmed-write requirements in the actual tool contract', () => {
    for (const name of [LOCODE_DICTIONARY_CREATE_TOOL_NAME, LOCODE_DICTIONARY_UPDATE_TOOL_NAME]) {
      const tool = LOCODE_INTERNAL_TOOLS.find((item) => item.name === name)!;
      expect(tool.description).toContain('Preview is the default');
      expect(tool.description).toContain('confirmWrite:true only after reviewing');
      expect(tool.inputSchema.properties.confirmWrite).toEqual({ type: 'boolean' });
    }
  });

  it('keeps current identity, selection and user input intact on every turn', () => {
    let fileId = 'page-1';
    const userText = '按要求处理\n保留我的完整输入与长度限制';
    const options = {
      vfs: {} as never,
      getProjectName: () => 'project-one',
      getLocodeContext: () => ({
        applicationId: 'app-1',
        applicationName: 'App',
        topUnit: 'tenant-1',
        userCode: 'user-1',
        userName: 'User',
      }),
      getActiveFile: () => ({
        fileId,
        fileName: 'Page',
        filePath: `/${fileId}.page.json`,
        docType: 'page',
      }),
    };
    const context = {
      selection: { getSelectedNodeId: () => 'node-1', getSelectedNode: () => ({ type: 'Table' }) },
    } as never;
    const prompt = buildLocodePrompt(userText, options, context);
    for (const identity of [
      'app-1',
      'App',
      'tenant-1',
      'user-1',
      'User',
      'project-one',
      'page-1',
      'activeFilePath: page-1.page.json',
      'node-1',
      'Table',
    ]) {
      expect(prompt).toContain(identity);
    }
    expect(prompt.endsWith(userText)).toBe(true);
    fileId = 'page-2';
    const next = buildLocodePrompt(userText, options, context);
    expect(next).toContain('activeFileId: page-2');
    expect(next).not.toContain('page-1');
    expect(next.length).toBeLessThan(1000);
  });

  it('does not substitute a default database for an active database', () => {
    const prompt = buildLocodePrompt(
      '读取当前库',
      {
        vfs: {} as never,
        getActiveFile: () => ({
          fileId: 'db-current',
          docType: 'tableDesign',
          filePath: '/current.db.json',
        }),
      },
      {} as never,
      {
        fileId: 'db-default',
        fileName: 'Default',
        filePath: '/default.db.json',
        docType: 'tableDesign',
      },
    );
    expect(prompt).toContain('activeFileId: db-current');
    expect(prompt).toContain('read by activeFilePath or activeFileId');
    expect(prompt).not.toContain('db-default');
  });

  it('publishes one target-free activity and one background dictionary refresh after a write', async () => {
    const event = {
      toolName: LOCODE_DICTIONARY_CREATE_TOOL_NAME,
      input: { catalogCode: ' ATT_APPLY_TYPE ', confirmWrite: true },
      result: { confirmed: true, requiresConfirmation: false },
    };
    expect(isConfirmedDictionaryWrite(event)).toBe(true);
    expect(resolveConfirmedDictionaryCatalogCode(event)).toBe('ATT_APPLY_TYPE');
    expect(buildConfirmedDictionaryRefreshPayload(event, 4)).toEqual({
      viewId: 'dictionary.dict',
      label: '数据字典',
      preview: false,
      activate: false,
      params: { refreshKey: 4, platformTitle: true, catalogCode: 'ATT_APPLY_TYPE' },
    });
    const execute = vi.fn(async () => undefined);

    await publishConfirmedDictionaryWriteRefresh(event, execute, 4);

    expect(execute.mock.calls.filter(([commandId]) => commandId === 'workbench.openView')).toEqual([
      [
        'workbench.openView',
        {
          viewId: 'dictionary.dict',
          label: '数据字典',
          preview: false,
          activate: false,
          params: { refreshKey: 4, platformTitle: true, catalogCode: 'ATT_APPLY_TYPE' },
        },
      ],
    ]);
    expect(
      execute.mock.calls.filter(([commandId]) => commandId === 'mcpActivity.recordLocalActivity'),
    ).toHaveLength(1);
  });
});
