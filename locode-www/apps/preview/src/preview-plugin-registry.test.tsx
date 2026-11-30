import { describe, expect, it, vi } from 'vitest';
import {
  buildPreviewLocodeAgentContext,
  getEnabledPreviewPluginIds,
  locodeAgentAiUsageDatabaseName,
  resolvePreviewPlugins,
} from './preview-plugin-registry';
import type {
  PreviewCanvasState,
  PreviewPluginFactoryContext,
  PreviewProjectState,
  PreviewWorkspaceState,
} from './preview-types';
import { TabManager, type FSNodeMetadata } from '@shenbi/editor-core';

function createContext(appMode: 'shell' | 'scenarios'): PreviewPluginFactoryContext {
  const workspace = {
    vfs: {} as any,
    tabManager: new TabManager(),
    vfsInitialized: false,
    vfsInitializationFailed: false,
    fsTree: [],
    recycleBinFiles: [],
    recycleBinLoading: false,
    recycleBinError: undefined,
    recycleBinSupported: false,
    fileExplorerExpandedIds: [],
    fileExplorerFocusedId: undefined,
    setFileExplorerExpandedIds: vi.fn(),
    setFileExplorerFocusedId: vi.fn(),
    handleExpandedIdsChange: vi.fn(),
    handleFocusedIdChange: vi.fn(),
    tabSnapshot: { tabs: [], activeTabId: undefined },
    dirtyFileIds: new Set<string>(),
    savingFileIds: new Set<string>(),
    rendererContentVersion: 0,
    activeFileName: undefined,
    filesPrimaryPanelOptions: {
      files: [],
      status: 'idle',
      onOpenFile: vi.fn(),
      onSaveFile: vi.fn(),
      onSaveAsFile: vi.fn(),
      onRefresh: vi.fn(),
    },
    isDirty: false,
    canUndo: false,
    canRedo: false,
    fileExplorerStatusText: 'idle',
    shellGenerationLock: false,
    shellGenerationReason: '',
    notifyGenerationLock: vi.fn(() => false),
    filesystemService: undefined,
    handleSaveGuarded: vi.fn(),
    handleUndoGuarded: vi.fn(),
    handleRedoGuarded: vi.fn(),
    ensureCurrentShellTab: vi.fn(async () => undefined),
    refreshFsTree: vi.fn(),
    handleActivateTab: vi.fn(),
    handleCloseTab: vi.fn(),
    handleCloseOtherTabs: vi.fn(),
    handleCloseAllTabs: vi.fn(),
    handleCloseSavedTabs: vi.fn(),
    handleMoveTab: vi.fn(),
    handlePinTab: vi.fn(),
    handleRevealNodeInExplorer: vi.fn(),
    handleOpenFileFromTree: vi.fn(),
    handleCreateFile: vi.fn(),
    handleCreateDirectory: vi.fn(),
    handleDeleteNode: vi.fn(),
    handleRefreshRecycleBin: vi.fn(),
    handleRestoreRecycleFiles: vi.fn(),
    handleDeleteRecycleFiles: vi.fn(),
    handleClearRecycleBin: vi.fn(),
    handleRenameNode: vi.fn(),
    handleMoveNode: vi.fn(),
  } as unknown as PreviewWorkspaceState;

  const project = {
    activeProjectConfig: {
      id: 'local-preview',
      vfsProjectId: 'local-preview',
      projectName: 'preview-demo',
      lastOpenedAt: Date.now(),
    },
    activeProjectId: 'local-preview',
    isFirstLaunch: false,
    handleSelectProject: vi.fn(),
  } as PreviewProjectState;

  const canvas = {
    treeNodes: [],
    selectedNodeId: undefined,
    selectedNode: undefined,
    selectedContract: undefined,
    breadcrumbItems: [],
    breadcrumbHoveredSchemaId: null,
    canDeleteSelectedNode: false,
    canDuplicateSelectedNode: false,
    canMoveSelectedNodeUp: false,
    canMoveSelectedNodeDown: false,
    patchSelectedNode: {
      props: vi.fn(),
      columns: vi.fn(),
      style: vi.fn(),
      events: vi.fn(),
      eventMeta: vi.fn(),
      logic: vi.fn(),
    },
    selectTreeNode: vi.fn(),
    handleCanvasSelectNode: vi.fn(),
    handleCanvasDeselectNode: vi.fn(),
    handleBreadcrumbSelect: vi.fn(),
    handleBreadcrumbHover: vi.fn(),
    handleInsertComponent: vi.fn(),
    handleDeleteSelectedNode: vi.fn(),
    handleDuplicateSelectedNode: vi.fn(),
    moveSelectedNode: vi.fn(),
    handleCanvasInsertComponent: vi.fn(),
    handleCanvasMoveSelectedNode: vi.fn(),
    canCanvasDropInsideNode: vi.fn(() => false),
  } as unknown as PreviewCanvasState;

  return {
    appMode,
    project,
    workspace,
    canvas,
    vfs: {} as any,
    commands: {
      executeAppCommand: vi.fn(async () => undefined),
    },
    featureFlags: {
      shellMode: appMode === 'shell',
    },
    adapters: {
      files: {
        explorerProps: {
          tree: workspace.fsTree,
          activeFileId: workspace.tabSnapshot.activeTabId,
          dirtyFileIds: workspace.dirtyFileIds,
          savingFileIds: workspace.savingFileIds,
          statusText: workspace.fileExplorerStatusText,
          canSaveActiveFile: false,
          onSaveActiveFile: workspace.handleSaveGuarded,
          initialExpandedIds: workspace.fileExplorerExpandedIds,
          initialFocusedId: workspace.fileExplorerFocusedId,
          onExpandedIdsChange: workspace.handleExpandedIdsChange,
          onFocusedIdChange: workspace.handleFocusedIdChange,
          onOpenFile: workspace.handleOpenFileFromTree,
          onCreateFile: workspace.handleCreateFile,
          onCreateDirectory: workspace.handleCreateDirectory,
          onDeleteNode: workspace.handleDeleteNode,
          onRenameNode: workspace.handleRenameNode,
          onRefresh: workspace.refreshFsTree,
          onMoveNode: workspace.handleMoveNode,
        },
        activeFileId: workspace.tabSnapshot.activeTabId,
        closeActiveFile: vi.fn(),
      },
      adminHost: [],
      adminRuntimeContext: {
        projectId: 'local-preview',
        applicationId: 'local-preview',
        topUnit: 'tenant-a',
        userCode: 'tester',
        source: 'preview-test',
      },
    },
  };
}

describe('preview-plugin-registry', () => {
  it.each(['host', 'config', 'standalone'])('keeps file editing plugins in %s mode', (origin) => {
    const context = createContext('shell');
    if (origin === 'host') context.locode = { applicationId: 'online-app' };
    else if (origin === 'config') context.project.activeProjectConfig!.applicationId = 'online-app';
    const filePluginIds = ['shenbi.plugin.files', 'shenbi.plugin.files.commands'];
    expect(getEnabledPreviewPluginIds(context)).toEqual(expect.arrayContaining(filePluginIds));
    expect(resolvePreviewPlugins(context).map((manifest) => manifest.id)).toEqual(
      expect.arrayContaining(filePluginIds),
    );
  });
  it('injects the current application and module into the Preview Agent context', () => {
    const context = createContext('shell');
    context.locode = {
      applicationId: 'application-a',
      moduleId: 'module-a',
      topUnit: 'tenant-a',
      userCode: 'developer-a',
    };

    expect(buildPreviewLocodeAgentContext(context)).toEqual({
      applicationId: 'application-a',
      moduleId: 'module-a',
      topUnit: 'tenant-a',
      userCode: 'developer-a',
    });
  });

  it('shell 模式按顺序启用 shell 专属插件', () => {
    const context = createContext('shell');
    expect(getEnabledPreviewPluginIds(context)).toEqual([
      'preview.workspace',
      'preview.canvas-editing',
      'shenbi.plugin.setter',
      'shenbi.plugin.gateway',
      'shenbi.plugin.workflow',
      'shenbi.plugin.shadow-docs-viewer',
      'shenbi.plugin.database-er',
      'shenbi.plugin.project-stats',
      'shenbi.plugin.admin',
      'shenbi.plugin.app-settings',
      'shenbi.plugin.ontology-studio',
      'shenbi.plugin.dictionary',
      'shenbi.plugin.permission',
      'local.claude-code-agent.locode',
      'shenbi.plugin.ai-usage',
      'shenbi.plugin.runtime-monitor',
      'shenbi.plugin.page-canvas',
      'shenbi.plugin.react-page',
      'shenbi.plugin.files',
      'shenbi.plugin.files.commands',
    ]);

    const manifests = resolvePreviewPlugins(context);
    expect(manifests.map((manifest) => manifest.id)).toEqual([
      'preview.workspace',
      'preview.canvas-editing',
      'shenbi.plugin.setter',
      'shenbi.plugin.gateway',
      'shenbi.plugin.workflow',
      'shenbi.plugin.shadow-docs-viewer',
      'database-er',
      'shenbi.plugin.project-stats',
      'admin',
      'app-settings',
      'shenbi.plugin.ontology-studio',
      'dictionary',
      'permission',
      'local.claude-code-agent.locode',
      'shenbi.plugin.ai-usage',
      'shenbi.plugin.runtime-monitor',
      'shenbi.plugin.page-canvas',
      'shenbi.plugin.react-page',
      'shenbi.plugin.files',
      'shenbi.plugin.files.commands',
    ]);
    const aiUsageManifest = manifests.find((manifest) => manifest.id === 'shenbi.plugin.ai-usage');
    expect(
      aiUsageManifest?.contributes?.activityBarItems?.[0]?.closeAuxiliaryOnSelect,
    ).toBeUndefined();
    expect(aiUsageManifest?.contributes?.workbenchViews?.map((view) => view.id)).toEqual([
      'ai-usage.stats',
    ]);
  });

  it('groups statistics and logs in runtime monitoring immediately after Git releases', () => {
    const context = createContext('shell');
    context.locode = { applicationId: 'app-1', topUnit: 'tenant-a' };
    const manifests = resolvePreviewPlugins(context);
    const activities = manifests
      .flatMap((manifest) => manifest.contributes?.activityBarItems ?? [])
      .filter((item) => item.section === 'main' && !item.hidden)
      .sort((left, right) => (left.order ?? 0) - (right.order ?? 0));
    const gitIndex = activities.findIndex((item) => item.id === 'project-version');
    expect(activities[gitIndex]).toMatchObject({
      target: { type: 'panel', panelId: 'project-version' },
      relatedViewIds: [
        'project-version.git',
        'project-version.releases',
        'project-version.export',
        'project-version.import',
        'project-version.knowledge',
      ],
    });
    const versionPlugin = manifests.find((manifest) => manifest.id === 'project-version');
    expect(versionPlugin?.contributes?.primaryPanels?.map((panel) => panel.id)).toEqual([
      'project-version',
    ]);
    expect(versionPlugin?.contributes?.workbenchViews?.map((view) => view.id)).toEqual([
      'project-version.git',
      'project-version.releases',
      'project-version.export',
      'project-version.import',
      'project-version.knowledge',
    ]);
    expect(versionPlugin?.contributes?.workbenchViews?.map((view) => view.label)).toEqual([
      'Git 保存',
      '版本发布',
      '导出内容',
      '导入模块',
      '项目领域知识',
    ]);
    for (const view of versionPlugin?.contributes?.workbenchViews ?? []) {
      expect(view).toMatchObject({
        consolePolicy: 'close-on-enter',
        useViewLabelForTab: true,
      });
    }
    expect(activities[gitIndex + 1]).toMatchObject({
      id: 'runtime-monitor',
      label: '运行与监控',
      target: { type: 'panel', panelId: 'runtime-monitor' },
      relatedViewIds: [
        'project-stats.overview',
        'ai-usage.stats',
        'runtime-monitor.api-logs',
        'runtime-monitor.system-logs',
      ],
    });
    expect(activities.map((item) => item.id)).not.toContain('project-stats.activity');
    expect(activities.map((item) => item.id)).not.toContain('ai-usage');
    const views = manifests.flatMap((manifest) => manifest.contributes?.workbenchViews ?? []);
    expect(views.filter((view) => view.id === 'ai-usage.stats')).toHaveLength(1);
    expect(views.find((view) => view.id === 'ai-usage.details')).toBeUndefined();
    expect(views.map((view) => view.id)).toEqual(
      expect.arrayContaining([
        'project-stats.overview',
        'runtime-monitor.api-logs',
        'runtime-monitor.system-logs',
      ]),
    );
  });

  it('admin 插件通过 preview 宿主 adapter 响应 admin.invoke', async () => {
    const context = createContext('shell');
    context.adapters.adminHost = [
      {
        id: 'test.preview-admin-host',
        supports: () => true,
        invoke: ({ request, pageModule }) => ({
          ok: true,
          reason: 'preview host injected',
          data: {
            viewId: request.viewId,
            hostNamespace: pageModule.hostNamespace,
          },
        }),
      },
    ];

    const command = resolvePreviewPlugins(context)
      .find((manifest) => manifest.id === 'admin')
      ?.contributes?.commands?.find((item) => item.id === 'admin.invoke');

    await expect(
      command?.execute(
        {},
        {
          viewId: 'admin.resource.dictionary',
          action: 'list',
          authorizationScope: 'admin',
        },
      ),
    ).resolves.toEqual({
      ok: true,
      reason: 'preview host injected',
      data: {
        viewId: 'admin.resource.dictionary',
        hostNamespace: 'admin.resource.dictionary',
      },
    });
  });
  it('scenarios 模式不会挂载 shell-only 插件', () => {
    const context = createContext('scenarios');
    expect(getEnabledPreviewPluginIds(context)).toEqual([
      'preview.workspace',
      'preview.canvas-editing',
      'shenbi.plugin.setter',
      'shenbi.plugin.gateway',
      'shenbi.plugin.shadow-docs-viewer',
      'shenbi.plugin.database-er',
      'shenbi.plugin.page-canvas',
      'shenbi.plugin.react-page',
    ]);
  });

  it('保留 MCP 桥接及任务与 Git 导航', () => {
    const context = createContext('shell');
    context.locode = { applicationId: 'app-1' };
    context.mcpActivityController = {
      setCommandExecutor: vi.fn(),
    } as any;

    expect(getEnabledPreviewPluginIds(context)).toContain('shenbi.plugin.mcp-activity');
    const manifests = resolvePreviewPlugins(context);
    const activity = manifests.flatMap((manifest) => manifest.contributes?.activityBarItems ?? []);
    expect(activity.find((item) => item.id === 'sitemap')).toBeUndefined();
    expect(activity.find((item) => item.id === 'debug')).toBeUndefined();
    const mainActivityIds = activity
      .filter((item) => item.section === 'main' && !item.hidden)
      .sort((left, right) => (left.order ?? 0) - (right.order ?? 0))
      .map((item) => item.id);
    const issuesIndex = mainActivityIds.indexOf('issues.activity');
    expect(issuesIndex).toBeGreaterThanOrEqual(0);
    expect(mainActivityIds.slice(issuesIndex, issuesIndex + 2)).toEqual([
      'issues.activity',
      'project-version',
    ]);
    const views = manifests
      .flatMap((manifest) => manifest.contributes?.workbenchViews ?? [])
      .map((view) => view.id);
    expect(views).not.toContain('application-map.workspace');
    expect(views).toContain('mcp-activity.conflict-diff');
    expect(
      manifests.find((manifest) => manifest.id === 'shenbi.plugin.mcp-activity')?.contributes
        ?.activityBarItems,
    ).toBeUndefined();
  });

  it('AI 使用统计插件使用当前项目的 Agent IndexedDB 命名规则', () => {
    expect(locodeAgentAiUsageDatabaseName('project/42 preview')).toBe(
      'claude-code-agent-locode-project_42_preview',
    );
  });

  it('declares console policies for the actual IDE settings, configuration and task workbenches', () => {
    const context = createContext('shell');
    context.locode = { applicationId: 'app-1', topUnit: 'tenant-a' };
    const views = resolvePreviewPlugins(context).flatMap(
      (manifest) => manifest.contributes?.workbenchViews ?? [],
    );

    expect(
      views
        .filter((view) => view.consolePolicy === 'disabled')
        .map((view) => view.id)
        .sort(),
    ).toEqual([
      'dictionary.dict',
      'dictionary.permissionExpression',
      'dictionary.resources',
      'dictionary.validation',
      'permission.grant',
      'permission.menu',
      'permission.role',
      'settings',
    ]);
    expect(
      views
        .filter((view) => view.consolePolicy === 'close-on-enter')
        .map((view) => view.id)
        .sort(),
    ).toEqual([
      'issues.compose',
      'issues.detail',
      'issues.list',
      'issues.stats',
      'project-version.export',
      'project-version.git',
      'project-version.import',
      'project-version.knowledge',
      'project-version.releases',
    ]);
    expect(
      views
        .filter((view) => view.consolePolicy)
        .every((view) => !view.modeId || view.modeId === 'ide'),
    ).toBe(true);
  });

  it('Locode Agent 插件接收工作区变更订阅函数', () => {
    const context = createContext('shell');
    const subscribeWorkspaceChanges = vi.fn(() => vi.fn());
    context.workspaceEvents = {
      subscribeWorkspaceChanges,
    };

    const manifest = resolvePreviewPlugins(context).find(
      (item) => item.id === 'local.claude-code-agent.locode',
    );
    const panel = manifest?.contributes?.auxiliaryPanels?.[0];
    const rendered = panel?.render?.({} as any) as any;

    expect(rendered?.props?.options?.subscribeWorkspaceChanges).toBe(subscribeWorkspaceChanges);
  });

  it('the Agent panel retains native Markdown context without a dedicated plan workbench', () => {
    const context = createContext('shell');
    context.locode = { applicationId: 'app-a', topUnit: 'tenant-a', userCode: 'developer-a' };
    const tabs = context.workspace.tabManager;
    tabs.openTab(
      'node-plan',
      { fileName: 'Plan', filePath: '/Plan.md', docType: 'requirement', isDirty: true },
      { preview: false },
    );
    tabs.openTab(
      'node-other',
      { fileName: 'Other', filePath: '/Other.md', docType: 'requirement', isDirty: false },
      { preview: false },
    );
    context.workspace.tabSnapshot = tabs.getSnapshot();
    const plugin = resolvePreviewPlugins(context).find(
      (item) => item.id === 'local.claude-code-agent.locode',
    )!;
    const rendered = plugin.contributes!.auxiliaryPanels![0]!.render({} as any) as any;
    expect(plugin.contributes!.workbenchViews).toBeUndefined();
    expect(
      plugin.contributes!.commands!.some(
        (command) => command.id === 'locode.businessProgress.open',
      ),
    ).toBe(false);
    expect(rendered.props.options.getActiveFile()).toMatchObject({
      fileId: 'node-other',
      docType: 'requirement',
    });
    expect(rendered.props.options.getDirtyFileIds()).toEqual(['node-plan']);
    expect(rendered.props.options.getLocodeContext()).toMatchObject(context.locode);
    tabs.markDirty('node-plan', false);
    tabs.markDirty('node-other', true);
    context.workspace.tabSnapshot = tabs.getSnapshot();
    expect(rendered.props.options.getDirtyFileIds()).toEqual(['node-other']);
  });

  it('resolves runtime identities and opens MCP artifact IDs using the editor node identity', async () => {
    const context = createContext('shell');
    const node = {
      id: 'node-page',
      remoteId: 'artifact-page',
      type: 'file',
      docType: 'page',
      name: 'Page',
      path: '/Page.page.json',
      parentId: null,
      createdAt: 1,
      updatedAt: 1,
    };
    const readFile = vi.fn();
    context.vfs = {
      listTree: vi.fn(async () => [node]),
      getNode: vi.fn(async (_project, id) => (id === node.id ? node : undefined)),
      readFile,
    } as any;
    const commands = resolvePreviewPlugins(context).find((item) => item.id === 'preview.workspace')
      ?.contributes?.commands;
    const execute = vi.fn();
    expect(
      await commands
        ?.find((item) => item.id === 'workspace.resolveResource')
        ?.execute?.({} as any, { nodeId: node.id, docType: 'page' }),
    ).toEqual({
      nodeId: node.id,
      remoteId: node.remoteId,
      runtimeId: node.remoteId,
      docType: 'page',
    });
    expect(
      await commands
        ?.find((item) => item.id === 'engine.openResource')
        ?.execute?.({ commands: { execute } } as any, { fileId: node.remoteId }),
    ).toMatchObject({ fileId: node.id, opened: true });
    expect(execute).toHaveBeenCalledWith('tab.open', expect.objectContaining({ fileId: node.id }));
    expect(readFile).not.toHaveBeenCalled();
  });

  it('engine.openResource 打开普通资源时使用 Preview 文件 tab 并定位文件树', async () => {
    const context = createContext('shell');
    const pageNode: FSNodeMetadata = {
      id: 'page-1',
      name: '考勤列表',
      type: 'file',
      docType: 'page',
      parentId: null,
      path: '/考勤记录/考勤列表.page.json',
      createdAt: 1,
      updatedAt: 1,
    };
    context.vfs = {
      getNode: vi.fn(async () => pageNode),
      listTree: vi.fn(async () => [pageNode]),
    } as any;
    const command = resolvePreviewPlugins(context)
      .find((manifest) => manifest.id === 'preview.workspace')
      ?.contributes?.commands?.find((item) => item.id === 'engine.openResource');
    const execute = vi.fn(async () => undefined);

    const result = await command?.execute?.({ commands: { execute } } as any, {
      fileId: pageNode.id,
      replacePreviewFileId: 'previous-mcp-preview',
    });

    expect(result).toEqual({ opened: true, fileId: pageNode.id, docType: 'page' });
    expect(execute).toHaveBeenCalledWith('files.revealNode', { nodeId: pageNode.id });
    expect(execute).toHaveBeenCalledWith('tab.open', {
      fileId: pageNode.id,
      preview: true,
      replacePreviewFileId: 'previous-mcp-preview',
    });
  });

  it('engine.openResource 支持活动 target 中的 fileId、后台打开和节点定位', async () => {
    const context = createContext('shell');
    const pageNode: FSNodeMetadata = {
      id: 'page-activity-1',
      name: '考勤编辑',
      type: 'file',
      docType: 'page',
      parentId: null,
      path: '/考勤记录/考勤编辑.page.json',
      createdAt: 1,
      updatedAt: 1,
    };
    context.vfs = {
      getNode: vi.fn(async (_projectId: string, fileId: string) =>
        fileId === pageNode.id ? pageNode : undefined,
      ),
      listTree: vi.fn(async () => [pageNode]),
    } as any;
    const command = resolvePreviewPlugins(context)
      .find((manifest) => manifest.id === 'preview.workspace')
      ?.contributes?.commands?.find((item) => item.id === 'engine.openResource');
    const execute = vi.fn(async () => undefined);
    const focusTarget = { kind: 'schema-node' as const, id: 'attendance-form' };

    const result = await command?.execute?.({ commands: { execute } } as any, {
      target: {
        targetId: 'target-1',
        kind: 'file',
        fileId: pageNode.id,
        surface: 'page',
        action: 'updated',
        focus: focusTarget,
      },
      preview: false,
      activate: false,
    });

    expect(result).toEqual({ opened: true, fileId: pageNode.id, docType: 'page' });
    expect(execute).toHaveBeenCalledWith('tab.open', {
      fileId: pageNode.id,
      preview: false,
      activate: false,
    });
    expect(execute).toHaveBeenCalledWith('canvas.revealTarget', {
      fileId: pageNode.id,
      target: focusTarget,
    });
  });

  it('engine.openResource 可从 database resourceId 解析草稿文件并定位表', async () => {
    const context = createContext('shell');
    const databaseNode: FSNodeMetadata = {
      id: 'database-file-1',
      name: '主库',
      type: 'file',
      docType: 'tableDesign',
      parentId: null,
      path: '/数据库/主库.db.json',
      createdAt: 1,
      updatedAt: 1,
    };
    context.vfs = {
      getNode: vi.fn(async (_projectId: string, fileId: string) =>
        fileId === databaseNode.id ? databaseNode : undefined,
      ),
      listTree: vi.fn(async () => [databaseNode]),
    } as any;
    const command = resolvePreviewPlugins(context)
      .find((manifest) => manifest.id === 'preview.workspace')
      ?.contributes?.commands?.find((item) => item.id === 'engine.openResource');
    const focusTarget = { kind: 'database-table' as const, tableName: 'EMPLOYEE' };
    const execute = vi.fn(async (commandId: string) => {
      if (commandId === 'locode.database.listResources') {
        return { resources: [{ serviceId: 'resource-1', serviceName: '主库' }] };
      }
      if (commandId === 'locode.database.openResourceDraft') {
        return { fileId: databaseNode.id };
      }
      return undefined;
    });

    const result = await command?.execute?.({ commands: { execute } } as any, {
      target: {
        targetId: 'target-db-1',
        kind: 'database',
        resourceId: 'resource-1',
        action: 'columns-updated',
        focus: focusTarget,
      },
      preview: false,
    });

    expect(result).toEqual({ opened: true, fileId: databaseNode.id, docType: 'tableDesign' });
    expect(execute).toHaveBeenCalledWith('locode.database.openResourceDraft', {
      resource: expect.objectContaining({ serviceId: 'resource-1' }),
      openTab: false,
      refreshSchemaBundle: true,
      includeSchemaBundle: true,
    });
    expect(execute).toHaveBeenCalledWith('tab.open', {
      fileId: databaseNode.id,
      preview: false,
    });
    expect(execute).toHaveBeenCalledWith('canvas.revealTarget', {
      fileId: databaseNode.id,
      target: focusTarget,
    });
  });

  it('engine.openResource 对已激活的干净数据库 tab 直接刷新画布并避免重复 restore', async () => {
    const context = createContext('shell');
    const databaseNode: FSNodeMetadata = {
      id: 'database-file-active',
      name: '业务库',
      type: 'file',
      docType: 'tableDesign',
      parentId: null,
      path: '/数据库/业务库.db.json',
      createdAt: 1,
      updatedAt: 1,
    };
    context.vfs = {
      getNode: vi.fn(async () => databaseNode),
      listTree: vi.fn(async () => [databaseNode]),
    } as any;
    context.workspace.tabManager.openTab(
      databaseNode.id,
      {
        fileName: databaseNode.name,
        filePath: databaseNode.path,
        docType: 'tableDesign',
        isDirty: false,
      },
      { preview: true },
    );
    const command = resolvePreviewPlugins(context)
      .find((manifest) => manifest.id === 'preview.workspace')
      ?.contributes?.commands?.find((item) => item.id === 'engine.openResource');
    const focusTarget = { kind: 'database-table' as const, tableName: 'TODO_ITEM' };
    const execute = vi.fn(async (commandId: string, payload?: unknown) => {
      if (commandId === 'locode.database.listResources') {
        return { resources: [{ serviceId: 'resource-active', serviceName: '业务库' }] };
      }
      if (commandId === 'locode.database.openResourceDraft') {
        return { fileId: databaseNode.id };
      }
      if (commandId === 'tab.pin') {
        context.workspace.tabManager.pinTab((payload as { fileId: string }).fileId);
      }
      return undefined;
    });

    const result = await command?.execute?.({ commands: { execute } } as any, {
      target: {
        targetId: 'target-db-active',
        kind: 'database',
        resourceId: 'resource-active',
        action: 'published',
        focus: focusTarget,
      },
      preview: false,
    });

    expect(result).toEqual({ opened: true, fileId: databaseNode.id, docType: 'tableDesign' });
    expect(execute).toHaveBeenCalledWith('locode.database.openResourceDraft', {
      resource: expect.objectContaining({ serviceId: 'resource-active' }),
      openTab: false,
      refreshSchemaBundle: true,
      includeSchemaBundle: true,
    });
    expect(execute).toHaveBeenCalledWith('tab.pin', { fileId: databaseNode.id });
    expect(execute).toHaveBeenCalledWith('canvas.revealTarget', {
      fileId: databaseNode.id,
      target: focusTarget,
    });
    expect(execute).not.toHaveBeenCalledWith('tab.open', expect.anything());
    expect(execute).not.toHaveBeenCalledWith('tab.reloadFromVfs', expect.anything());
    const commandIds = execute.mock.calls.map(([commandId]) => commandId);
    expect(commandIds.indexOf('locode.database.openResourceDraft')).toBeLessThan(
      commandIds.indexOf('canvas.revealTarget'),
    );
  });

  it('engine.openResource 对已激活但 dirty 的数据库 tab 返回冲突且不覆盖', async () => {
    const context = createContext('shell');
    const databaseNode: FSNodeMetadata = {
      id: 'database-file-already-dirty',
      name: '业务库',
      type: 'file',
      docType: 'tableDesign',
      parentId: null,
      path: '/数据库/业务库.db.json',
      createdAt: 1,
      updatedAt: 1,
    };
    context.vfs = {
      getNode: vi.fn(async () => databaseNode),
      listTree: vi.fn(async () => [databaseNode]),
    } as any;
    context.workspace.tabManager.openTab(databaseNode.id, {
      fileName: databaseNode.name,
      filePath: databaseNode.path,
      docType: 'tableDesign',
      isDirty: true,
    });
    const command = resolvePreviewPlugins(context)
      .find((manifest) => manifest.id === 'preview.workspace')
      ?.contributes?.commands?.find((item) => item.id === 'engine.openResource');
    const execute = vi.fn(async (commandId: string) => {
      if (commandId === 'locode.database.listResources') {
        return { resources: [{ serviceId: 'resource-already-dirty', serviceName: '业务库' }] };
      }
      if (commandId === 'locode.database.openResourceDraft') {
        return { fileId: databaseNode.id };
      }
      return undefined;
    });

    const result = await command?.execute?.({ commands: { execute } } as any, {
      target: {
        targetId: 'target-db-already-dirty',
        kind: 'database',
        resourceId: 'resource-already-dirty',
        action: 'published',
        focus: { kind: 'database-table', tableName: 'TODO_ITEM' },
      },
      preview: false,
    });

    expect(result).toEqual({
      opened: false,
      fileId: databaseNode.id,
      docType: 'tableDesign',
      reason: 'dirty',
    });
    expect(execute).not.toHaveBeenCalledWith('tab.pin', expect.anything());
    expect(execute).not.toHaveBeenCalledWith('tab.open', expect.anything());
    expect(execute).not.toHaveBeenCalledWith('tab.reloadFromVfs', expect.anything());
    expect(execute).not.toHaveBeenCalledWith('canvas.revealTarget', expect.anything());
  });

  it('engine.openResource 对已打开但未激活的数据库 tab 正常切换一次再定位', async () => {
    const context = createContext('shell');
    const databaseNode: FSNodeMetadata = {
      id: 'database-file-inactive',
      name: '业务库',
      type: 'file',
      docType: 'tableDesign',
      parentId: null,
      path: '/数据库/业务库.db.json',
      createdAt: 1,
      updatedAt: 1,
    };
    context.vfs = {
      getNode: vi.fn(async () => databaseNode),
      listTree: vi.fn(async () => [databaseNode]),
    } as any;
    context.workspace.tabManager.openTab(databaseNode.id, {
      fileName: databaseNode.name,
      filePath: databaseNode.path,
      docType: 'tableDesign',
      isDirty: false,
    });
    context.workspace.tabManager.openTab('another-file', {
      fileName: '另一个页面',
      filePath: '/另一个页面.page.json',
      docType: 'page',
      isDirty: false,
    });
    const command = resolvePreviewPlugins(context)
      .find((manifest) => manifest.id === 'preview.workspace')
      ?.contributes?.commands?.find((item) => item.id === 'engine.openResource');
    const focusTarget = { kind: 'database-table' as const, tableName: 'TODO_ITEM' };
    const execute = vi.fn(async (commandId: string) => {
      if (commandId === 'locode.database.listResources') {
        return { resources: [{ serviceId: 'resource-inactive', serviceName: '业务库' }] };
      }
      if (commandId === 'locode.database.openResourceDraft') {
        return { fileId: databaseNode.id };
      }
      return undefined;
    });

    const result = await command?.execute?.({ commands: { execute } } as any, {
      target: {
        targetId: 'target-db-inactive',
        kind: 'database',
        resourceId: 'resource-inactive',
        action: 'published',
        focus: focusTarget,
      },
      preview: false,
    });

    expect(result).toEqual({ opened: true, fileId: databaseNode.id, docType: 'tableDesign' });
    expect(execute).toHaveBeenCalledWith('tab.open', {
      fileId: databaseNode.id,
      preview: false,
    });
    expect(execute).toHaveBeenCalledWith('canvas.revealTarget', {
      fileId: databaseNode.id,
      target: focusTarget,
    });
    const commandIds = execute.mock.calls.map(([commandId]) => commandId);
    expect(commandIds.indexOf('tab.open')).toBeLessThan(commandIds.indexOf('canvas.revealTarget'));
  });

  it('engine.openResource 在数据库 tab 导航前即时复核 dirty 并保留本地内容', async () => {
    const context = createContext('shell');
    const databaseNode: FSNodeMetadata = {
      id: 'database-file-dirty-race',
      name: '业务库',
      type: 'file',
      docType: 'tableDesign',
      parentId: null,
      path: '/数据库/业务库.db.json',
      createdAt: 1,
      updatedAt: 1,
    };
    context.vfs = {
      getNode: vi.fn(async () => databaseNode),
      listTree: vi.fn(async () => [databaseNode]),
    } as any;
    context.workspace.tabManager.openTab(
      databaseNode.id,
      {
        fileName: databaseNode.name,
        filePath: databaseNode.path,
        docType: 'tableDesign',
        isDirty: false,
      },
      { preview: true },
    );
    const command = resolvePreviewPlugins(context)
      .find((manifest) => manifest.id === 'preview.workspace')
      ?.contributes?.commands?.find((item) => item.id === 'engine.openResource');
    const execute = vi.fn(async (commandId: string) => {
      if (commandId === 'locode.database.listResources') {
        return { resources: [{ serviceId: 'resource-dirty-race', serviceName: '业务库' }] };
      }
      if (commandId === 'locode.database.openResourceDraft') {
        return { fileId: databaseNode.id };
      }
      if (commandId === 'tab.pin') {
        context.workspace.tabManager.markDirty(databaseNode.id, true);
      }
      return undefined;
    });

    const result = await command?.execute?.({ commands: { execute } } as any, {
      target: {
        targetId: 'target-db-dirty-race',
        kind: 'database',
        resourceId: 'resource-dirty-race',
        action: 'published',
        focus: { kind: 'database-table', tableName: 'TODO_ITEM' },
      },
      preview: false,
    });

    expect(result).toEqual({
      opened: false,
      fileId: databaseNode.id,
      docType: 'tableDesign',
      reason: 'dirty',
    });
    expect(execute).not.toHaveBeenCalledWith('tab.open', expect.anything());
    expect(execute).not.toHaveBeenCalledWith('tab.reloadFromVfs', expect.anything());
    expect(execute).not.toHaveBeenCalledWith('canvas.revealTarget', expect.anything());
  });

  it('engine.openResource 的数据库活动没有 focus 时沿用原 tab.open 路径', async () => {
    const context = createContext('shell');
    const databaseNode: FSNodeMetadata = {
      id: 'database-file-without-focus',
      name: '业务库',
      type: 'file',
      docType: 'tableDesign',
      parentId: null,
      path: '/数据库/业务库.db.json',
      createdAt: 1,
      updatedAt: 1,
    };
    context.vfs = {
      getNode: vi.fn(async () => databaseNode),
      listTree: vi.fn(async () => [databaseNode]),
    } as any;
    context.workspace.tabManager.openTab(databaseNode.id, {
      fileName: databaseNode.name,
      filePath: databaseNode.path,
      docType: 'tableDesign',
      isDirty: false,
    });
    const command = resolvePreviewPlugins(context)
      .find((manifest) => manifest.id === 'preview.workspace')
      ?.contributes?.commands?.find((item) => item.id === 'engine.openResource');
    const execute = vi.fn(async (commandId: string) => {
      if (commandId === 'locode.database.listResources') {
        return { resources: [{ serviceId: 'resource-without-focus', serviceName: '业务库' }] };
      }
      if (commandId === 'locode.database.openResourceDraft') {
        return { fileId: databaseNode.id };
      }
      return undefined;
    });

    const result = await command?.execute?.({ commands: { execute } } as any, {
      target: {
        targetId: 'target-db-without-focus',
        kind: 'database',
        resourceId: 'resource-without-focus',
        action: 'published',
      },
      preview: false,
    });

    expect(result).toEqual({ opened: true, fileId: databaseNode.id, docType: 'tableDesign' });
    expect(execute).toHaveBeenCalledWith('tab.open', {
      fileId: databaseNode.id,
      preview: false,
    });
    expect(execute).not.toHaveBeenCalledWith('canvas.revealTarget', expect.anything());
  });

  it('engine.openResource 打开菜单资源时进入权限菜单工作台 tab', async () => {
    const context = createContext('shell');
    const menuNode: FSNodeMetadata = {
      id: 'menu-1',
      name: '考勤菜单',
      type: 'file',
      docType: 'menu',
      parentId: null,
      path: '/考勤管理/考勤菜单.menu.json',
      createdAt: 1,
      updatedAt: 1,
    };
    context.vfs = {
      getNode: vi.fn(async () => undefined),
      listTree: vi.fn(async () => [menuNode]),
    } as any;
    const command = resolvePreviewPlugins(context)
      .find((manifest) => manifest.id === 'preview.workspace')
      ?.contributes?.commands?.find((item) => item.id === 'engine.openResource');
    const execute = vi.fn(async () => undefined);

    const result = await command?.execute?.({ commands: { execute } } as any, {
      path: '/workspace/考勤管理/考勤菜单.menu.json',
    });

    expect(result).toEqual({ opened: true, fileId: menuNode.id, docType: 'menu' });
    expect(execute).toHaveBeenCalledWith('files.revealNode', { nodeId: menuNode.id });
    expect(execute).toHaveBeenCalledWith('workbench.openView', {
      viewId: 'permission.menu',
      label: menuNode.name,
      instanceId: menuNode.id,
      params: { fileId: menuNode.id },
    });
    expect(execute).toHaveBeenCalledWith('workbench.openPrimaryPanel', {
      panelId: 'dictionary',
    });
  });

  it('engine.openResource 在后台菜单模式下打开菜单配置单例 tab', async () => {
    const context = createContext('shell');
    const menuNode: FSNodeMetadata = {
      id: 'menu-1',
      name: '考勤菜单',
      type: 'file',
      docType: 'menu',
      parentId: null,
      path: '/考勤管理/考勤菜单.menu.json',
      createdAt: 1,
      updatedAt: 1,
    };
    context.vfs = {
      getNode: vi.fn(async () => menuNode),
      listTree: vi.fn(async () => [menuNode]),
    } as any;
    const command = resolvePreviewPlugins(context)
      .find((manifest) => manifest.id === 'preview.workspace')
      ?.contributes?.commands?.find((item) => item.id === 'engine.openResource');
    const execute = vi.fn(async () => undefined);

    const result = await command?.execute?.(
      {
        backend: {
          applicationId: 'app-1',
          topUnit: 'tenant-1',
          request: vi.fn(),
        },
        commands: { execute },
      } as any,
      {
        fileId: menuNode.id,
      },
    );

    expect(result).toEqual({ opened: true, fileId: menuNode.id, docType: 'menu' });
    expect(execute).toHaveBeenCalledWith('files.revealNode', { nodeId: menuNode.id });
    expect(execute).toHaveBeenCalledWith('workbench.openView', {
      viewId: 'permission.menu',
      label: '业务模块',
      params: {
        refreshKey: expect.any(Number),
        sourceFileId: menuNode.id,
      },
    });
    expect(execute).not.toHaveBeenCalledWith(
      'workbench.openView',
      expect.objectContaining({
        instanceId: menuNode.id,
        params: { fileId: menuNode.id },
      }),
    );
  });

  it.each([true, false])(
    'engine.openResource 打开流程资源时沿用文件面板，reveal=%s',
    async (reveal) => {
      const context = createContext('shell');
      const flowNode: FSNodeMetadata = {
        id: 'flow-1',
        name: '考勤审批流程',
        type: 'file',
        docType: 'flow',
        parentId: null,
        path: '/考勤审批/考勤审批流程.flow.json',
        createdAt: 1,
        updatedAt: 1,
      };
      context.vfs = {
        getNode: vi.fn(async () => flowNode),
        listTree: vi.fn(async () => [flowNode]),
      } as any;
      const command = resolvePreviewPlugins(context)
        .find((manifest) => manifest.id === 'preview.workspace')
        ?.contributes?.commands?.find((item) => item.id === 'engine.openResource');
      const execute = vi.fn(async () => undefined);

      const result = await command?.execute?.({ commands: { execute } } as any, {
        fileId: flowNode.id,
        ...(reveal ? {} : { reveal: false }),
      });

      expect(result).toEqual({ opened: true, fileId: flowNode.id, docType: 'flow' });
      if (reveal) {
        expect(execute).toHaveBeenCalledWith('files.revealNode', { nodeId: flowNode.id });
      } else {
        expect(execute).not.toHaveBeenCalledWith('files.revealNode', expect.anything());
      }
      expect(execute).toHaveBeenCalledWith('tab.open', { fileId: flowNode.id, preview: true });
      expect(execute).not.toHaveBeenCalledWith('workbench.openPrimaryPanel', expect.anything());
    },
  );
});
