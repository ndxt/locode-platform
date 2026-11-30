/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LOCODE_ADMIN_AUTHORIZATION_COMMAND_IDS } from '../../../preview/src/features/admin/authorization-admin-host';
import { LOCODE_ADMIN_APPLICATION_COMMAND_IDS } from '../../../preview/src/features/admin/application-admin-host';
import { LOCODE_ADMIN_TENANT_COMMAND_IDS } from '../../../preview/src/features/admin/tenant-admin-host';
import {
  defaultFormulaDialogService,
  FORMULA_DIALOG_HOST_COMMAND_IDS,
} from '@shenbi/formula-tools';
import {
  APP_SETTINGS_GIT_COMMAND_IDS,
  PROJECT_MEMBER_COMMAND_IDS,
  PROJECT_VERSION_COMMANDS,
} from '@shenbi/editor-plugin-app-settings';
import { LOCODE_PROJECT_FILE_COMMAND_IDS } from '../../../preview/src/features/project-files/project-files-host';
import { createLocodeAdminCommandBindings } from './admin-command-bindings';
import { clearLocodeAuthCache, setAccessToken } from './client';
import type { LocodeApiClient } from './client';
import type { LocodeFlowModuleApi } from './flow-module-resources';

describe('createLocodeAdminCommandBindings', () => {
  it('scopes formula requests without a host command to the supplied tenant', async () => {
    localStorage.setItem(
      'locode2_store',
      JSON.stringify({
        loginInfo: { topUnit: 'system' },
        currentApplication: { topUnit: 'stale-tenant' },
      }),
    );
    const fetcher = vi.fn(async (_url: string, _init: RequestInit) => ({
      ok: true,
      json: async () => ({ code: 0, data: [{ userCode: 'user-a' }] }),
    }));
    vi.stubGlobal('fetch', fetcher);
    const service = defaultFormulaDialogService;
    const formula = {
      id: 'staff',
      name: 'Staff',
      expression: 'staff',
      description: '',
      topUnit: 'system',
    };
    for (const topUnit of ['tenant-a', 'tenant-b']) {
      const context = { apiPrefix: '/api', topUnit };
      await service.listFormulas!(context);
      expect(await service.loadReferences!({ ...context, kind: 'user' })).toMatchObject([
        { code: 'user-a' },
      ]);
      expect(await service.previewUsers!({ ...context, formula: 'staff' })).toMatchObject([
        { userCode: 'user-a' },
      ]);
      expect(await service.updateFormula!(formula, context)).toEqual({ ...formula, topUnit });
    }
    const requestScopes = fetcher.mock.calls.map(([url, init]) =>
      init.body
        ? JSON.parse(String(init.body)).topUnit
        : new URL(url, location.origin).searchParams.get('topUnit'),
    );
    expect(requestScopes).toEqual([
      'tenant-a',
      'tenant-a',
      'tenant-a',
      'tenant-a',
      'tenant-b',
      'tenant-b',
      'tenant-b',
      'tenant-b',
    ]);
    expect(await service.loadReferences!({ kind: 'user' })).toEqual([]);
    expect(await service.previewUsers!({ formula: 'staff' })).toEqual([]);
    await expect(service.updateFormula!(formula, {})).rejects.toThrow();
    expect(fetcher).toHaveBeenCalledTimes(8);
  });

  it('previews formula users in the host tenant for each application', async () => {
    const fetcher = vi.fn(async (_input: string) => ({
      ok: true,
      json: async () => ({ code: 0, data: [{ userCode: 'user-a', primaryUnit: 'department' }] }),
    }));
    vi.stubGlobal('fetch', fetcher);
    for (const owner of ['tenant-a', 'tenant-b']) {
      const bindings = createLocodeAdminCommandBindings({
        locodeDatabaseHost: { applicationId: `app-${owner}`, topUnit: owner },
      });
      const hits = await bindings[FORMULA_DIALOG_HOST_COMMAND_IDS.previewUsers]!({
        formula: 'staff',
        topUnit: 'system',
      });
      expect(hits).toMatchObject([{ id: 'user-a', organization: 'department' }]);
    }
    expect(
      fetcher.mock.calls.map(([url]) => new URL(url, location.origin).searchParams.get('topUnit')),
    ).toEqual(['tenant-a', 'tenant-b']);
  });

  it('refreshes workspace publication indicators after retrying imported publications', async () => {
    const receipt = { sessionId: 'session-1', publication: { state: 'SUCCEEDED' } };
    const request = vi.fn(async () => receipt);
    const onPublicationChanged = vi.fn(async () => undefined);
    const bindings = createLocodeAdminCommandBindings({
      locodeDatabaseApiClient: { request } as unknown as LocodeApiClient,
      locodeDatabaseHost: { applicationId: 'app-1', topUnit: 'tenant-a' },
      onPublicationChanged,
    });

    const result = await bindings[PROJECT_VERSION_COMMANDS.retryImportPublication]!({
      sessionId: 'session-1',
      expectedSessionRevision: '7',
    });

    expect(result).toBe(receipt);
    expect(request).toHaveBeenCalledExactlyOnceWith(
      '/app/version/app-1/import-sessions/session-1/publication-retries',
      { method: 'POST', body: { expectedSessionRevision: '7' } },
    );
    expect(onPublicationChanged).toHaveBeenCalledOnce();
  });

  it('loads Gateway flow options for the API module passed by the inspector', async () => {
    const listModuleFlows = vi.fn(async () => [{ flowCode: 'flow-1', flowName: '审批流程' }]);
    const bindings = createLocodeAdminCommandBindings({
      locodeDatabaseApiClient: { request: vi.fn() } as unknown as LocodeApiClient,
      locodeDatabaseApi: undefined,
      locodeFlowApi: { listModuleFlows } as unknown as LocodeFlowModuleApi,
      locodeFlowInstanceApi: undefined,
      locodeDatabaseHost: undefined,
      locodeDatabaseCommandContext: undefined,
      locodeFlowCommandContext: { applicationId: 'app-flow', moduleId: 'unrelated-host-module' },
    });
    expect(
      await bindings['locode.flow.listGatewayFlowOptions']!({
        fileId: 'api-1',
        moduleId: 'api-business-module',
      }),
    ).toEqual({ options: [{ value: 'flow-1', label: '审批流程' }] });
    expect(listModuleFlows).toHaveBeenCalledWith('api-business-module');
  });

  afterEach(() => {
    clearLocodeAuthCache();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('lists runtime agent model options for commandEnum setters', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      void input;
      void init;
      return new Response(
        JSON.stringify({
          defaultProvider: 'openai',
          defaultModel: 'gpt-4o',
          providers: [
            {
              provider: 'openai',
              models: ['gpt-4o', 'openai/custom:model'],
              defaultModel: 'gpt-4o',
            },
            {
              provider: 'anthropic',
              models: ['claude-sonnet-4-20250514'],
              defaultModel: 'claude-sonnet-4-20250514',
            },
          ],
        }),
        { headers: { 'content-type': 'application/json' } },
      );
    });
    vi.stubGlobal('fetch', fetchMock);
    vi.stubEnv('PROD', true);
    setAccessToken('runtime-options-reader');
    vi.stubGlobal('window', {
      location: {
        pathname: '/admin',
        origin: 'https://cloud.centit.com',
      },
    });
    const bindings = createLocodeAdminCommandBindings({
      locodeDatabaseApiClient: undefined,
      locodeDatabaseApi: undefined,
      locodeFlowApi: undefined,
      locodeFlowInstanceApi: undefined,
      locodeDatabaseHost: { applicationId: 'demo-app' },
      locodeDatabaseCommandContext: undefined,
      locodeFlowCommandContext: undefined,
    });

    const result = await bindings['locode.agent.listRuntimeModelOptions']!();

    expect(String(fetchMock.mock.calls[0]?.[0])).toBe(
      'https://cloud.centit.com/locode2/agents/runtime/model/options?applicationId=demo-app',
    );
    expect(new Headers(fetchMock.mock.calls[0]?.[1]?.headers).get('x-auth-token')).toBe(
      'runtime-options-reader',
    );
    expect(result).toEqual({
      options: [
        { value: 'openai::gpt-4o', label: 'gpt-4o', groupLabel: 'openai' },
        {
          value: 'openai::openai%2Fcustom%3Amodel',
          label: 'openai/custom:model',
          groupLabel: 'openai',
        },
        {
          value: 'anthropic::claude-sonnet-4-20250514',
          label: 'claude-sonnet-4-20250514',
          groupLabel: 'anthropic',
        },
      ],
    });
  });

  it('lists runtime agent knowledge base options for commandEnum setters', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      void input;
      void init;
      return new Response(
        JSON.stringify({
          options: [
            { value: 'kb-hr', label: '人事制度', groupLabel: 'demo-app' },
            { value: 'kb-finance', label: '财务制度' },
          ],
        }),
        { headers: { 'content-type': 'application/json' } },
      );
    });
    vi.stubGlobal('fetch', fetchMock);
    vi.stubEnv('PROD', true);
    vi.stubGlobal('window', {
      location: {
        pathname: '/admin',
        origin: 'https://cloud.centit.com',
      },
    });
    const bindings = createLocodeAdminCommandBindings({
      locodeDatabaseApiClient: undefined,
      locodeDatabaseApi: undefined,
      locodeFlowApi: undefined,
      locodeFlowInstanceApi: undefined,
      locodeDatabaseHost: { applicationId: 'demo-app' },
      locodeDatabaseCommandContext: undefined,
      locodeFlowCommandContext: undefined,
    });

    const result = await bindings['locode.agent.listKnowledgeBaseOptions']!();

    expect(String(fetchMock.mock.calls[0]?.[0])).toBe(
      'https://cloud.centit.com/locode2/agents/runtime/knowledge/bases/options?applicationId=demo-app',
    );
    expect(result).toEqual({
      options: [
        { value: 'kb-hr', label: '人事制度', groupLabel: 'demo-app' },
        { value: 'kb-finance', label: '财务制度' },
      ],
    });
  });

  it('does not register static business tool set selection', () => {
    const bindings = createLocodeAdminCommandBindings({
      locodeDatabaseApiClient: undefined,
      locodeDatabaseApi: undefined,
      locodeFlowApi: undefined,
      locodeFlowInstanceApi: undefined,
      locodeDatabaseHost: { applicationId: 'demo-app' },
      locodeDatabaseCommandContext: undefined,
      locodeFlowCommandContext: undefined,
    });
    expect(bindings['locode.agent.listRuntimeToolSetOptions']).toBeUndefined();
  });

  it('requests the permission tree from /dde/info/apiTree/{topUnit}', async () => {
    const request = vi.fn(async () => []);
    const bindings = createLocodeAdminCommandBindings({
      locodeDatabaseApiClient: {
        request,
      } as never,
      locodeDatabaseApi: undefined,
      locodeFlowApi: undefined,
      locodeFlowInstanceApi: undefined,
      locodeDatabaseHost: undefined,
      locodeDatabaseCommandContext: undefined,
      locodeFlowCommandContext: undefined,
    });
    const listPermissionTree = bindings[LOCODE_ADMIN_AUTHORIZATION_COMMAND_IDS.listPermissionTree]!;

    await listPermissionTree({
      topUnit: 'Txuy9xgj',
    });

    expect(request).toHaveBeenCalledWith('/dde/info/apiTree/Txuy9xgj');
  });

  it('loads tenant quotas from /sys/tenant/stat/{topUnit}', async () => {
    const request = vi.fn(async () => ({}));
    const bindings = createLocodeAdminCommandBindings({
      locodeDatabaseApiClient: {
        request,
      } as never,
      locodeDatabaseApi: undefined,
      locodeFlowApi: undefined,
      locodeFlowInstanceApi: undefined,
      locodeDatabaseHost: undefined,
      locodeDatabaseCommandContext: undefined,
      locodeFlowCommandContext: undefined,
    });

    await bindings[LOCODE_ADMIN_TENANT_COMMAND_IDS.stat]!({ topUnit: 'Txuy9xgj' });

    expect(request).toHaveBeenCalledWith('/sys/tenant/stat/Txuy9xgj');
  });

  it('loads and discovers models for system through the tenant routes', async () => {
    const request = vi.fn(async () => []);
    const fetchModels = vi.fn(async (_url: string) => Response.json({ models: [] }));
    vi.stubGlobal('fetch', fetchModels);
    const bindings = createLocodeAdminCommandBindings({
      locodeDatabaseApiClient: { request } as unknown as LocodeApiClient,
    });

    await bindings[LOCODE_ADMIN_TENANT_COMMAND_IDS.listModels]!({ topUnit: 'system' });
    await bindings[LOCODE_ADMIN_TENANT_COMMAND_IDS.discoverModels]!({
      topUnit: 'system',
      provider: 'openai',
    });

    expect(request).toHaveBeenCalledExactlyOnceWith('/sys/llm/tenant/system');
    const discovery = new URL(fetchModels.mock.calls[0]![0]);
    expect(discovery.pathname).toMatch(/\/model\/discover$/);
    expect([...discovery.searchParams]).toEqual([['topUnit', 'system']]);
  });

  it('passes topUnit as a query parameter when adding role power', async () => {
    const request = vi.fn(async () => ({}));
    const bindings = createLocodeAdminCommandBindings({
      locodeDatabaseApiClient: {
        request,
      } as never,
      locodeDatabaseApi: undefined,
      locodeFlowApi: undefined,
      locodeFlowInstanceApi: undefined,
      locodeDatabaseHost: {
        topUnit: 'Txuy9xgj',
      } as never,
      locodeDatabaseCommandContext: undefined,
      locodeFlowCommandContext: undefined,
    });
    const addRolePower = bindings[LOCODE_ADMIN_AUTHORIZATION_COMMAND_IDS.addRolePower]!;

    await addRolePower({
      expectedGeneration: '9007199254740993',
      roleCode: 'anonymous',
      optApiId: 'api-1',
      powerType: 'A',
    });

    expect(request).toHaveBeenCalledWith('/sys/power/rolePower', {
      method: 'POST',
      headers: { 'X-Project-Generation': '9007199254740993' },
      query: { topUnit: 'Txuy9xgj' },
      body: {
        roleCode: 'anonymous',
        optApiId: 'api-1',
        powerType: 'A',
        topUnit: 'Txuy9xgj',
      },
    });
  });

  it('passes topUnit as a query parameter when removing role power', async () => {
    const request = vi.fn(async () => ({}));
    const bindings = createLocodeAdminCommandBindings({
      locodeDatabaseApiClient: {
        request,
      } as never,
      locodeDatabaseApi: undefined,
      locodeFlowApi: undefined,
      locodeFlowInstanceApi: undefined,
      locodeDatabaseHost: {
        topUnit: 'Txuy9xgj',
      } as never,
      locodeDatabaseCommandContext: undefined,
      locodeFlowCommandContext: undefined,
    });
    const removeRolePower = bindings[LOCODE_ADMIN_AUTHORIZATION_COMMAND_IDS.removeRolePower]!;

    await removeRolePower({
      expectedGeneration: '9007199254740993',
      roleCode: 'anonymous',
      optApiId: 'api-1',
      powerType: 'A',
    });

    expect(request).toHaveBeenCalledWith('/sys/power/rolePower/anonymous/A/api-1', {
      method: 'DELETE',
      headers: { 'X-Project-Generation': '9007199254740993' },
      query: { topUnit: 'Txuy9xgj' },
    });
  });

  it('syncs role API powers with one atomic backend request', async () => {
    const request = vi.fn(async () => ({}));
    const bindings = createLocodeAdminCommandBindings({
      locodeDatabaseApiClient: { request } as never,
      locodeDatabaseApi: undefined,
      locodeFlowApi: undefined,
      locodeFlowInstanceApi: undefined,
      locodeDatabaseHost: { topUnit: 'Txuy9xgj' } as never,
      locodeDatabaseCommandContext: undefined,
      locodeFlowCommandContext: undefined,
    });

    await bindings[LOCODE_ADMIN_AUTHORIZATION_COMMAND_IDS.syncRoleApiPowers]!({
      expectedGeneration: '9007199254740993',
      roleCode: 'reader role',
      applicationId: 'app/1',
      managedApiIds: ['api-1'],
      managedModuleIds: ['module-1'],
      powers: [
        { powerType: 'A', optApiId: 'api-1', optScopeCodes: 'all' },
        { powerType: 'M', optApiId: 'module-1', optScopeCodes: null },
      ],
      expectedFingerprint: 'fingerprint-1',
    });

    expect(request).toHaveBeenCalledWith('/sys/power/rolePower/reader%20role/application/app%2F1', {
      method: 'PUT',
      headers: { 'X-Project-Generation': '9007199254740993' },
      body: {
        managedApiIds: ['api-1'],
        managedModuleIds: ['module-1'],
        powers: [
          { powerType: 'A', optApiId: 'api-1', optScopeCodes: 'all' },
          { powerType: 'M', optApiId: 'module-1', optScopeCodes: null },
        ],
        expectedFingerprint: 'fingerprint-1',
      },
    });
  });

  it('updates application settings through PUT /app/info', async () => {
    const request = vi.fn(async () => ({}));
    const bindings = createLocodeAdminCommandBindings({
      locodeDatabaseApiClient: {
        request,
      } as never,
      locodeDatabaseApi: undefined,
      locodeFlowApi: undefined,
      locodeFlowInstanceApi: undefined,
      locodeDatabaseHost: undefined,
      locodeDatabaseCommandContext: undefined,
      locodeFlowCommandContext: undefined,
    });
    const setApplication = bindings[LOCODE_ADMIN_APPLICATION_COMMAND_IDS.set]!;
    const payload = {
      applicationId: 'app-1',
      appName: 'Demo',
      generation: '7',
      projectRevision: '9007199254740993',
      appSetUp: {
        applicationId: 'app-1',
        appName: 'Demo',
        logLevel: '0',
        loginPage: { source: 'platform', id: 'real-login-page-id' },
        frameworkPage: { source: 'builtin', id: 'framework-default' },
        pageCode: 'business-page-id',
      },
    };

    await setApplication(payload);

    expect(request).toHaveBeenCalledWith('/app/info', {
      method: 'PUT',
      headers: { 'X-Project-Generation': '7' },
      body: {
        applicationId: payload.applicationId,
        appName: payload.appName,
        projectRevision: payload.projectRevision,
        appSetUp: payload.appSetUp,
      },
    });
  });

  it('excludes Git secrets and backend-owned fields from ordinary application updates', async () => {
    const request = vi.fn(async () => ({}));
    const bindings = createLocodeAdminCommandBindings({
      locodeDatabaseApiClient: { request } as never,
      locodeDatabaseApi: undefined,
      locodeFlowApi: undefined,
      locodeFlowInstanceApi: undefined,
      locodeDatabaseHost: undefined,
      locodeDatabaseCommandContext: undefined,
      locodeFlowCommandContext: undefined,
    });
    await bindings[LOCODE_ADMIN_APPLICATION_COMMAND_IDS.set]!({
      applicationId: 'app-1',
      projectRevision: '7',
      appName: 'New name',
      appSetUp: { im: { enabled: true }, cssCode: 'runtime-css' },
      gitConfig: { token: 'fake-test-secret' },
      projectIdentity: 'overwrite',
      generation: '99',
      gitConfigRevision: '99',
      topUnit: 'other-tenant',
    });
    expect(request).toHaveBeenCalledWith('/app/info', {
      method: 'PUT',
      headers: { 'X-Project-Generation': '99' },
      body: {
        applicationId: 'app-1',
        projectRevision: '7',
        appName: 'New name',
        appSetUp: { im: { enabled: true }, cssCode: 'runtime-css' },
      },
    });
    request.mockClear();
    await expect(
      bindings[LOCODE_ADMIN_APPLICATION_COMMAND_IDS.set]!({
        applicationId: 'app-1',
        appName: 'Missing revision',
        generation: '7',
      }),
    ).rejects.toThrow('重新读取');
    expect(request).not.toHaveBeenCalled();
  });

  it('uses dedicated Git routes and preserves the original configuration revision', async () => {
    const request = vi.fn(async () => ({ configRevision: '8' }));
    const bindings = createLocodeAdminCommandBindings({
      locodeDatabaseApiClient: { request } as never,
      locodeDatabaseApi: undefined,
      locodeFlowApi: undefined,
      locodeFlowInstanceApi: undefined,
      locodeDatabaseHost: undefined,
      locodeDatabaseCommandContext: undefined,
      locodeFlowCommandContext: undefined,
    });
    await bindings[APP_SETTINGS_GIT_COMMAND_IDS.readConfig]!({ applicationId: 'app/1' });
    expect(request).toHaveBeenLastCalledWith('/app/git/app%2F1/config', { cache: 'no-store' });
    const config = {
      expectedConfigRevision: '9007199254740993',
      enabled: true,
      repositoryUrl: 'https://git.example/group/repo.git',
      authorName: 'Locode',
      authorEmail: 'locode@example.com',
      credentialAction: 'REPLACE',
      token: 'fake-test-secret',
    };
    await bindings[APP_SETTINGS_GIT_COMMAND_IDS.saveConfig]!({
      applicationId: 'app/1',
      ...config,
      projectIdentity: 'overwrite',
      appSetUp: { cssCode: 'wrong-source' },
    });
    expect(request).toHaveBeenLastCalledWith('/app/git/app%2F1/config', {
      method: 'PUT',
      body: config,
    });
    await bindings[APP_SETTINGS_GIT_COMMAND_IDS.testConnection]!({
      applicationId: 'app/1',
      token: 'must-not-be-forwarded',
    });
    expect(request).toHaveBeenLastCalledWith('/app/git/app%2F1/connection-tests', {
      method: 'POST',
      timeoutMs: 60_000,
    });
    request.mockClear();
    expect(() =>
      bindings[APP_SETTINGS_GIT_COMMAND_IDS.saveConfig]!({
        applicationId: 'app/1',
        ...config,
        expectedConfigRevision: undefined,
      }),
    ).toThrow('重新读取');
    expect(() =>
      bindings[APP_SETTINGS_GIT_COMMAND_IDS.saveConfig]!({
        applicationId: 'app/1',
        ...config,
        credentialAction: 'KEEP',
      }),
    ).toThrow('不能同时提交');
    for (const field of ['developmentBranch', 'releaseBranch', 'tagPrefix']) {
      expect(() =>
        bindings[APP_SETTINGS_GIT_COMMAND_IDS.saveConfig]!({
          applicationId: 'app/1',
          ...config,
          [field]: 'custom',
        }),
      ).toThrow();
    }
    expect(request).not.toHaveBeenCalled();
  });

  it('creates an application local database through POST /res/service/createH2/{applicationId}', async () => {
    const request = vi.fn(async () => ({ serviceId: 'svc-local-1' }));
    const bindings = createLocodeAdminCommandBindings({
      locodeDatabaseApiClient: {
        request,
      } as never,
      locodeDatabaseApi: undefined,
      locodeFlowApi: undefined,
      locodeFlowInstanceApi: undefined,
      locodeDatabaseHost: undefined,
      locodeDatabaseCommandContext: undefined,
      locodeFlowCommandContext: undefined,
    });
    const createLocalDatabase =
      bindings['locode.admin.application.createLocalDatabase' as keyof typeof bindings]!;

    const result = await createLocalDatabase({
      applicationId: 'app 1',
      expectedGeneration: '9007199254740993',
      topUnit: 'tenant-a',
      source: 'admin.myApplications',
    });

    expect(request).toHaveBeenCalledWith('/res/service/createH2/app%201', {
      method: 'POST',
      headers: { 'X-Project-Generation': '9007199254740993' },
      body: {
        applicationId: 'app 1',
        topUnit: 'tenant-a',
        source: 'admin.myApplications',
      },
    });
    expect(result).toEqual({ serviceId: 'svc-local-1' });
  });

  it('reads application detail from /app/info/detail/{applicationId} and merges manager info', async () => {
    const request = vi.fn(async (path: string) => {
      if (path === '/app/info/detail/app-1') {
        return {
          applicationId: 'app-1',
          appName: 'Demo App',
        };
      }
      if (path === '/app/info/manager/app-1') {
        return {
          userCode: 'manager-1',
        };
      }
      return {};
    });
    const bindings = createLocodeAdminCommandBindings({
      locodeDatabaseApiClient: {
        request,
      } as never,
      locodeDatabaseApi: undefined,
      locodeFlowApi: undefined,
      locodeFlowInstanceApi: undefined,
      locodeDatabaseHost: undefined,
      locodeDatabaseCommandContext: undefined,
      locodeFlowCommandContext: undefined,
    });
    const detailApplication = bindings[LOCODE_ADMIN_APPLICATION_COMMAND_IDS.detail]!;

    const result = await detailApplication({
      applicationId: 'app-1',
    });

    expect(request).toHaveBeenCalledWith('/app/info/detail/app-1');
    expect(request).toHaveBeenCalledWith('/app/info/manager/app-1');
    expect(result).toEqual({
      applicationId: 'app-1',
      appName: 'Demo App',
      logoPreviewUrl: '',
      userCode: 'manager-1',
    });
  });

  it('removes an application through DELETE /app/info/{applicationId}', async () => {
    const request = vi.fn(async () => ({}));
    const bindings = createLocodeAdminCommandBindings({
      locodeDatabaseApiClient: {
        request,
      } as never,
      locodeDatabaseApi: undefined,
      locodeFlowApi: undefined,
      locodeFlowInstanceApi: undefined,
      locodeDatabaseHost: undefined,
      locodeDatabaseCommandContext: undefined,
      locodeFlowCommandContext: undefined,
    });
    const removeApplication = bindings[LOCODE_ADMIN_APPLICATION_COMMAND_IDS.remove]!;

    await removeApplication({
      applicationId: 'app-1',
      confirmApplicationId: 'app-1',
      confirmAppName: 'Demo App',
    });

    expect(request).toHaveBeenCalledWith('/app/info/app-1', {
      method: 'DELETE',
      query: {
        confirmApplicationId: 'app-1',
        confirmAppName: 'Demo App',
      },
    });
  });

  it('reuses application statistics for the deletion preview', async () => {
    const request = vi.fn(async () => ({ applicationId: 'app-1' }));
    const bindings = createLocodeAdminCommandBindings({
      locodeDatabaseApiClient: {
        request,
      } as never,
      locodeDatabaseApi: undefined,
      locodeFlowApi: undefined,
      locodeFlowInstanceApi: undefined,
      locodeDatabaseHost: undefined,
      locodeDatabaseCommandContext: undefined,
      locodeFlowCommandContext: undefined,
    });

    await bindings[LOCODE_ADMIN_APPLICATION_COMMAND_IDS.deletePreview]!({
      applicationId: 'app 1',
    });

    expect(request).toHaveBeenCalledWith('/app/info/app%201/statistics');
  });

  it('returns the published application entry URL from the preview command', async () => {
    vi.stubEnv('DEV', false);
    setAccessToken('token +/=');
    const bindings = createLocodeAdminCommandBindings({
      locodeDatabaseApiClient: undefined,
      locodeDatabaseApi: undefined,
      locodeFlowApi: undefined,
      locodeFlowInstanceApi: undefined,
      locodeDatabaseHost: undefined,
      locodeDatabaseCommandContext: undefined,
      locodeFlowCommandContext: undefined,
    });
    const preview = bindings[LOCODE_ADMIN_APPLICATION_COMMAND_IDS.preview]!;

    const result = await preview({
      applicationId: 'app-1',
      topUnit: 'tenant/1',
    });

    expect(result).toEqual({
      url: '/applications/app-1/app#token=token+%2B%2F%3D',
    });
  });

  it('opens the local IDE entry on the current localhost origin', async () => {
    vi.stubGlobal('window', {
      location: {
        href: 'http://localhost:3000/admin',
        origin: 'http://localhost:3000',
        hostname: 'localhost',
      },
    });
    const bindings = createLocodeAdminCommandBindings({
      locodeDatabaseApiClient: undefined,
      locodeDatabaseApi: undefined,
      locodeFlowApi: undefined,
      locodeFlowInstanceApi: undefined,
      locodeDatabaseHost: undefined,
      locodeDatabaseCommandContext: undefined,
      locodeFlowCommandContext: undefined,
    });
    const openIde = bindings[LOCODE_ADMIN_APPLICATION_COMMAND_IDS.openIde]!;

    const result = await openIde({
      applicationId: 'P0dqwjri',
      topUnit: 'tenant-a',
    });

    expect(result).toEqual({
      url: 'http://localhost:3000/ide?id=P0dqwjri',
    });
  });

  it('opens the default Docker IDE entry with the application id', async () => {
    vi.stubEnv('BASE_URL', '/');
    vi.stubEnv('VITE_LOCODE_IDE_ORIGIN', '');
    vi.stubEnv('VITE_PREVIEW_PUBLIC_BASE', '');
    vi.stubGlobal('window', {
      location: {
        href: 'http://127.0.0.1:28080/admin?topUnit=Txuy9xgj',
        origin: 'http://127.0.0.1:28080',
        hostname: '127.0.0.1',
      },
    });
    const bindings = createLocodeAdminCommandBindings({
      locodeDatabaseApiClient: undefined,
      locodeDatabaseApi: undefined,
      locodeFlowApi: undefined,
      locodeFlowInstanceApi: undefined,
      locodeDatabaseHost: undefined,
      locodeDatabaseCommandContext: undefined,
      locodeFlowCommandContext: undefined,
    });
    const openIde = bindings[LOCODE_ADMIN_APPLICATION_COMMAND_IDS.openIde]!;

    const result = await openIde({
      applicationId: 'P5r46zx8',
      topUnit: 'Txuy9xgj',
    });

    expect(result).toEqual({
      url: 'http://127.0.0.1:28080/ide?id=P5r46zx8',
    });
  });

  it('opens the configured cloud IDE entry with the application id', async () => {
    vi.stubEnv('VITE_PREVIEW_PUBLIC_BASE', 'https://assets.example/locode/shenbi/');
    vi.stubGlobal('window', {
      location: {
        href: 'https://cloud.centit.com/locode/admin',
        origin: 'https://cloud.centit.com',
        hostname: 'cloud.centit.com',
      },
    });
    const bindings = createLocodeAdminCommandBindings({
      locodeDatabaseApiClient: undefined,
      locodeDatabaseApi: undefined,
      locodeFlowApi: undefined,
      locodeFlowInstanceApi: undefined,
      locodeDatabaseHost: undefined,
      locodeDatabaseCommandContext: undefined,
      locodeFlowCommandContext: undefined,
    });
    const openIde = bindings[LOCODE_ADMIN_APPLICATION_COMMAND_IDS.openIde]!;

    const result = await openIde({
      applicationId: 'P0dqwjri',
      topUnit: 'tenant-a',
    });

    expect(result).toEqual({
      url: 'https://cloud.centit.com/locode/shenbi/ide?id=P0dqwjri',
    });
  });

  it('loads project members from /sys/group/{applicationId}', async () => {
    const request = vi.fn(async () => ({ objList: [] }));
    const bindings = createLocodeAdminCommandBindings({
      locodeDatabaseApiClient: {
        request,
      } as never,
      locodeDatabaseApi: undefined,
      locodeFlowApi: undefined,
      locodeFlowInstanceApi: undefined,
      locodeDatabaseHost: {
        applicationId: 'app-1',
        topUnit: 'tenant-a',
      } as never,
      locodeDatabaseCommandContext: undefined,
      locodeFlowCommandContext: undefined,
    });

    await bindings[PROJECT_MEMBER_COMMAND_IDS.listMembers]!({});

    expect(request).toHaveBeenCalledWith('/sys/group/app-1', {
      query: {
        topUnit: 'tenant-a',
        groupId: 'app-1',
        pageSize: -1,
      },
    });
  });

  it('adds a project member through POST /sys/group', async () => {
    const request = vi.fn(async () => ({}));
    const bindings = createLocodeAdminCommandBindings({
      locodeDatabaseApiClient: {
        request,
      } as never,
      locodeDatabaseApi: undefined,
      locodeFlowApi: undefined,
      locodeFlowInstanceApi: undefined,
      locodeDatabaseHost: {
        applicationId: 'app-1',
        topUnit: 'tenant-a',
      } as never,
      locodeDatabaseCommandContext: undefined,
      locodeFlowCommandContext: undefined,
    });

    await bindings[PROJECT_MEMBER_COMMAND_IDS.addMember]!({
      userCode: 'user-1',
    });

    expect(request).toHaveBeenCalledWith('/sys/group', {
      method: 'POST',
      body: {
        userCode: 'user-1',
        topUnit: 'tenant-a',
        groupId: 'app-1',
        roleCode: 'member',
      },
    });
  });

  it('removes a project member through DELETE /sys/group/{applicationId}/{userCode}', async () => {
    const request = vi.fn(async () => ({}));
    const bindings = createLocodeAdminCommandBindings({
      locodeDatabaseApiClient: {
        request,
      } as never,
      locodeDatabaseApi: undefined,
      locodeFlowApi: undefined,
      locodeFlowInstanceApi: undefined,
      locodeDatabaseHost: {
        applicationId: 'app-1',
        topUnit: 'tenant-a',
      } as never,
      locodeDatabaseCommandContext: undefined,
      locodeFlowCommandContext: undefined,
    });

    await bindings[PROJECT_MEMBER_COMMAND_IDS.removeMember]!({
      userCode: 'user-1',
    });

    expect(request).toHaveBeenCalledWith('/sys/group/app-1/user-1', {
      method: 'DELETE',
      query: {
        topUnit: 'tenant-a',
        groupId: 'app-1',
        userCode: 'user-1',
      },
    });
  });
});

describe('file server command bindings', () => {
  afterEach(() => {
    clearLocodeAuthCache();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  function createFileBindings(
    request: ReturnType<typeof vi.fn>,
    createObjectUrl = vi.fn(async () => 'blob:project-file'),
  ) {
    return createLocodeAdminCommandBindings({
      locodeDatabaseApiClient: { request, createObjectUrl } as never,
      locodeDatabaseApi: undefined,
      locodeFlowApi: undefined,
      locodeFlowInstanceApi: undefined,
      locodeDatabaseHost: { applicationId: 'app-1' },
      locodeDatabaseCommandContext: undefined,
      locodeFlowCommandContext: undefined,
    });
  }

  it('uses the backend library identity as its root folder identity', async () => {
    const library = { libraryId: 'app-1', libraryName: '项目文件库' };
    const request = vi.fn(async () => ({
      libraryInfo: library,
      rootFolder: { folderId: 'app-1', libraryId: 'app-1' },
    }));
    const bindings = createFileBindings(request);

    expect(await bindings[LOCODE_PROJECT_FILE_COMMAND_IDS.loadLibrary]!()).toEqual({
      ...library,
      folderId: 'app-1',
    });
    expect(request).toHaveBeenCalledExactlyOnceWith('/file/library/app-1', {
      query: { applicationId: 'app-1' },
    });
  });

  it.each([null, [], {}, { libraryId: 'app-1' }, { libraryInfo: { libraryId: '' } }])(
    'rejects malformed library response %j',
    async (result) => {
      const bindings = createFileBindings(vi.fn(async () => result));

      await expect(bindings[LOCODE_PROJECT_FILE_COMMAND_IDS.loadLibrary]!()).rejects.toThrow(
        '后台返回的文件库信息缺少文件库 ID',
      );
    },
  );

  it('rejects a library response belonging to a different project without falling back', async () => {
    const request = vi.fn(async () => ({
      libraryInfo: { libraryId: 'another-project' },
      rootFolder: { libraryId: 'another-project', folderId: 'another-project' },
    }));
    const bindings = createFileBindings(request);

    await expect(bindings[LOCODE_PROJECT_FILE_COMMAND_IDS.loadLibrary]!()).rejects.toThrow(
      '后台返回的文件库不属于当前项目',
    );
    expect(request).toHaveBeenCalledExactlyOnceWith('/file/library/app-1', {
      query: { applicationId: 'app-1' },
    });
  });

  it.each([
    undefined,
    { folderId: 'foreign-root', libraryId: 'app-1' },
    { folderId: 'app-1', libraryId: 'another-project' },
  ])('rejects an absent or mismatched native library root %j', async (rootFolder) => {
    const bindings = createFileBindings(
      vi.fn(async () => ({
        libraryInfo: { libraryId: 'app-1' },
        rootFolder,
      })),
    );
    await expect(bindings[LOCODE_PROJECT_FILE_COMMAND_IDS.loadLibrary]!()).rejects.toThrow(
      '后台返回的文件库不属于当前项目',
    );
  });

  it('loads files in the library root as well as folders', async () => {
    const folder = { folderId: 'folder-1', libraryId: 'app-1', folderName: '资料' };
    const file = { fileId: 'file-1', libraryId: 'app-1', fileName: '说明.txt' };
    const request = vi.fn(async (path: string) => (path.endsWith('/sub') ? [folder] : [file]));
    const bindings = createFileBindings(request);

    expect(
      await bindings[LOCODE_PROJECT_FILE_COMMAND_IDS.listFolder]!({ folderId: 'app-1' }),
    ).toEqual([folder, file]);
    expect(request).toHaveBeenCalledWith('/file/info/folder/app-1/files');
  });

  it('keeps the visited project directory available when another caller reloads the same library', async () => {
    const request = vi.fn(async (path: string) => {
      if (path === '/file/library/app-1')
        return {
          libraryInfo: { libraryId: 'app-1' },
          rootFolder: { libraryId: 'app-1', folderId: 'app-1' },
        };
      if (path === '/file/info/folder/app-1/sub') {
        return [{ folderId: 'folder-1', libraryId: 'app-1' }];
      }
      return [];
    });
    const bindings = createFileBindings(request);
    await bindings[LOCODE_PROJECT_FILE_COMMAND_IDS.listFolder]!({ folderId: 'app-1' });
    await bindings[LOCODE_PROJECT_FILE_COMMAND_IDS.loadLibrary]!();
    request.mockClear();

    expect(
      await bindings[LOCODE_PROJECT_FILE_COMMAND_IDS.listFolder]!({ folderId: 'folder-1' }),
    ).toEqual([]);
    expect(request).toHaveBeenCalledWith('/file/info/folder/folder-1/sub');
    expect(request).toHaveBeenCalledWith('/file/info/folder/folder-1/files');
  });

  it('moves a file into a loaded folder using the existing file update endpoint', async () => {
    const file = {
      fileId: 'file-1',
      libraryId: 'app-1',
      folderId: 'app-1',
      fileName: '说明.txt',
      fileDesc: '保留说明',
      fileMd5: 'content-md5',
    };
    const request = vi.fn(async (path: string, options?: { method?: string }) => {
      if (path === '/file/info/folder/app-1/sub') {
        return [{ folderId: 'folder-1', libraryId: 'app-1', folderName: '回收站' }];
      }
      if (path === '/file/info/file/file-1') return file;
      if (options?.method === 'PUT') return { ...file, folderId: 'folder-1' };
      return [];
    });
    const bindings = createFileBindings(request);
    await bindings[LOCODE_PROJECT_FILE_COMMAND_IDS.listFolder]!({ folderId: 'app-1' });

    expect(
      await bindings[LOCODE_PROJECT_FILE_COMMAND_IDS.moveFile]!({
        id: 'file-1',
        folderId: 'folder-1',
      }),
    ).toEqual({ ...file, folderId: 'folder-1' });
    expect(request).toHaveBeenLastCalledWith('/file/info/file', {
      method: 'PUT',
      body: { fileId: 'file-1', folderId: 'folder-1' },
    });
  });

  it('moves a file back to the library root', async () => {
    const request = vi.fn(async () => ({
      fileId: 'file-1',
      libraryId: 'app-1',
      folderId: 'folder-1',
    }));
    const bindings = createFileBindings(request);

    await bindings[LOCODE_PROJECT_FILE_COMMAND_IDS.moveFile]!({ id: 'file-1', folderId: 'app-1' });

    expect(request).toHaveBeenLastCalledWith('/file/info/file', {
      method: 'PUT',
      body: { fileId: 'file-1', folderId: 'app-1' },
    });
  });

  it('does not update a file already in the selected folder', async () => {
    const file = { fileId: 'file-1', libraryId: 'app-1', folderId: 'app-1' };
    const request = vi.fn(async () => file);
    const bindings = createFileBindings(request);

    expect(
      await bindings[LOCODE_PROJECT_FILE_COMMAND_IDS.moveFile]!({
        id: 'file-1',
        folderId: 'app-1',
      }),
    ).toEqual(file);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('rejects moving a file from a different library', async () => {
    const request = vi.fn(async () => ({ fileId: 'file-1', libraryId: 'other-library' }));
    const bindings = createFileBindings(request);

    await expect(
      bindings[LOCODE_PROJECT_FILE_COMMAND_IDS.moveFile]!({ id: 'file-1', folderId: 'app-1' }),
    ).rejects.toThrow('只能操作当前项目文件库中的文件');
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('rejects unknown targets and folders belonging to another library', async () => {
    const request = vi.fn(async (path: string) =>
      path.endsWith('/sub')
        ? [{ folderId: 'foreign-folder', libraryId: 'other-library', folderName: '外部目录' }]
        : [],
    );
    const bindings = createFileBindings(request);
    await bindings[LOCODE_PROJECT_FILE_COMMAND_IDS.listFolder]!({ folderId: 'app-1' });
    request.mockClear();

    for (const folderId of ['unknown-folder', 'foreign-folder']) {
      await expect(
        bindings[LOCODE_PROJECT_FILE_COMMAND_IDS.moveFile]!({ id: 'file-1', folderId }),
      ).rejects.toThrow('只能操作当前项目文件库的文件夹');
    }
    expect(request).not.toHaveBeenCalled();
  });

  it.each([
    [LOCODE_PROJECT_FILE_COMMAND_IDS.removeFile, '/file/info/file/file-1'],
    [LOCODE_PROJECT_FILE_COMMAND_IDS.removeFolder, '/file/info/folder/file-1'],
  ])('deletes server resources directly through %s', async (commandId, path) => {
    const request = vi.fn(async (requestPath: string) => {
      if (requestPath.endsWith('/sub')) {
        return [{ folderId: 'file-1', libraryId: 'app-1', folderName: '目录' }];
      }
      if (requestPath.endsWith('/files')) return [];
      return { fileId: 'file-1', libraryId: 'app-1' };
    });
    const bindings = createFileBindings(request);
    if (commandId === LOCODE_PROJECT_FILE_COMMAND_IDS.removeFolder) {
      await bindings[LOCODE_PROJECT_FILE_COMMAND_IDS.listFolder]!({ folderId: 'app-1' });
      request.mockClear();
    }

    await bindings[commandId]!({ id: 'file-1' });

    expect(request).toHaveBeenLastCalledWith(path, { method: 'DELETE' });
    expect(request).toHaveBeenCalledTimes(
      commandId === LOCODE_PROJECT_FILE_COMMAND_IDS.removeFile ? 2 : 1,
    );
  });

  it('propagates move failure to the resource panel', async () => {
    const request = vi.fn(async (_path: string, options?: { method?: string }) => {
      if (options?.method === 'PUT') throw new Error('没有目标目录写入权限');
      return { fileId: 'file-1', libraryId: 'app-1', folderId: 'folder-1' };
    });
    const bindings = createFileBindings(request);

    await expect(
      bindings[LOCODE_PROJECT_FILE_COMMAND_IDS.moveFile]!({ id: 'file-1', folderId: 'app-1' }),
    ).rejects.toThrow('没有目标目录写入权限');
  });

  it('creates a folder with explicit read and write permissions using parent folder identity', async () => {
    const request = vi.fn(async (path: string) =>
      path.endsWith('/sub') ? [{ folderId: 'folder-1', libraryId: 'app-1' }] : [],
    );
    const bindings = createFileBindings(request);
    await bindings[LOCODE_PROJECT_FILE_COMMAND_IDS.listFolder]!({ folderId: 'app-1' });
    request.mockClear();

    await bindings[LOCODE_PROJECT_FILE_COMMAND_IDS.createFolder]!({
      parentFolderId: 'folder-1',
      name: '业务资料',
      readPower: 'T',
      writePower: 'O',
    });

    expect(request).toHaveBeenCalledExactlyOnceWith('/file/info/folder', {
      method: 'POST',
      body: {
        parentFolder: 'folder-1',
        folderName: '业务资料',
        readPower: 'T',
        writePower: 'O',
      },
    });
  });

  it('updates an existing folder name and both permissions', async () => {
    const request = vi.fn(async (path: string) =>
      path.endsWith('/sub') ? [{ folderId: 'folder-1', libraryId: 'app-1' }] : [],
    );
    const bindings = createFileBindings(request);
    await bindings[LOCODE_PROJECT_FILE_COMMAND_IDS.listFolder]!({ folderId: 'app-1' });
    request.mockClear();

    await bindings[LOCODE_PROJECT_FILE_COMMAND_IDS.updateFolder]!({
      id: 'folder-1',
      name: '修改后的目录',
      readPower: 'G',
      writePower: 'W',
    });

    expect(request).toHaveBeenCalledExactlyOnceWith('/file/info/folder', {
      method: 'PUT',
      body: {
        folderId: 'folder-1',
        folderName: '修改后的目录',
        readPower: 'G',
        writePower: 'W',
      },
    });
  });

  it.each([
    ['', '/'],
    ['/', '/'],
    ['业务资料/历史', '业务资料/历史'],
    ['/业务资料/历史', '业务资料/历史'],
    ['/业务资料/历史/', '业务资料/历史'],
    [' 含空格目录 / 子目录 ', ' 含空格目录 / 子目录 '],
    ['/ 含空格目录 / 子目录 /', ' 含空格目录 / 子目录 '],
  ])(
    'uploads into the backend folder path %j without overwriting a file record',
    async (folderPath, expectedPath) => {
      const uploaded = { fileId: 'uploaded-file', fileName: '资料.txt' };
      const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        void input;
        void init;
        return new Response(JSON.stringify(uploaded), {
          headers: { 'content-type': 'application/json' },
        });
      });
      vi.stubGlobal('fetch', fetchMock);
      const bindings = createFileBindings(vi.fn());
      const file = new File(['new content'], '资料.txt', { type: 'text/plain' });

      expect(
        await bindings[LOCODE_PROJECT_FILE_COMMAND_IDS.upload]!({
          file,
          folderPath,
          fileId: 'previous-version',
        }),
      ).toEqual(uploaded);

      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [input, init] = fetchMock.mock.calls[0]!;
      const requestUrl = new URL(String(input), 'http://localhost');
      expect(requestUrl.pathname).toBe('/apis/locode/file/upload/whole');
      expect(requestUrl.searchParams.get('folderPath')).toBe(expectedPath);
      if (expectedPath !== '/') {
        expect(requestUrl.searchParams.get('folderPath')?.split('/')[0]).not.toBe('');
      }
      expect(requestUrl.searchParams.get('libraryId')).toBe('app-1');
      expect(requestUrl.searchParams.get('applicationId')).toBe('app-1');
      expect(requestUrl.searchParams.has('folderId')).toBe(false);
      expect(requestUrl.searchParams.has('fileId')).toBe(false);
      expect(init?.method).toBe('POST');
      expect(init?.body).toBeInstanceOf(FormData);
      const multipartFile = (init?.body as FormData).get('file');
      expect(multipartFile).toBeInstanceOf(File);
      expect((multipartFile as File).name).toBe('资料.txt');
      expect((init?.body as FormData).has('fileId')).toBe(false);
    },
  );

  it.each([true, false])(
    'preserves the exact upload filename, explicit name: %j',
    async (explicitName) => {
      const originalName = ' 资料 .txt ';
      const fetchMock = vi.fn<typeof fetch>(
        async () =>
          new Response(JSON.stringify({ fileId: 'uploaded-file', fileName: originalName }), {
            headers: { 'content-type': 'application/json' },
          }),
      );
      vi.stubGlobal('fetch', fetchMock);
      const bindings = createFileBindings(vi.fn());

      await bindings[LOCODE_PROJECT_FILE_COMMAND_IDS.upload]!({
        file: new File(['content'], originalName, { type: 'text/plain' }),
        ...(explicitName ? { fileName: originalName } : {}),
      });

      const [input, init] = fetchMock.mock.calls[0]!;
      const requestUrl = new URL(String(input), 'http://localhost');
      expect(requestUrl.searchParams.get('fileName')).toBe(originalName);
      const multipartFile = (init?.body as FormData).get('file') as File;
      expect(multipartFile.name).toBe(originalName);
    },
  );

  it.each([
    [LOCODE_PROJECT_FILE_COMMAND_IDS.listFolder, { folderId: 'foreign-folder' }],
    [
      LOCODE_PROJECT_FILE_COMMAND_IDS.createFolder,
      { parentFolderId: 'foreign-folder', name: '目录' },
    ],
    [LOCODE_PROJECT_FILE_COMMAND_IDS.updateFolder, { id: 'foreign-folder', name: '目录' }],
    [LOCODE_PROJECT_FILE_COMMAND_IDS.removeFolder, { id: 'foreign-folder' }],
    [LOCODE_PROJECT_FILE_COMMAND_IDS.downloadUrl, { id: 'foreign-folder', kind: 'folder' }],
    [LOCODE_PROJECT_FILE_COMMAND_IDS.uploadZip, { folderId: 'foreign-folder', file: new Blob() }],
  ])('rejects out-of-project folder requests through %s', async (commandId, payload) => {
    const request = vi.fn();
    const createObjectUrl = vi.fn();
    const bindings = createFileBindings(request, createObjectUrl);

    const execute = async () => bindings[commandId]!(payload);
    await expect(execute()).rejects.toThrow('只能操作当前项目文件库的文件夹');
    expect(request).not.toHaveBeenCalled();
    expect(createObjectUrl).not.toHaveBeenCalled();
  });

  it('returns only folder and file records belonging to the current project', async () => {
    const folder = { folderId: 'folder-1', libraryId: 'app-1', folderName: '项目资料' };
    const file = { fileId: 'file-1', libraryId: 'app-1', fileName: '说明.txt' };
    const request = vi.fn(async (path: string) =>
      path.endsWith('/sub')
        ? [folder, { folderId: 'foreign-folder', libraryId: 'other-project' }]
        : [file, { fileId: 'foreign-file', libraryId: 'other-project', fileName: '照片.png' }],
    );
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const bindings = createFileBindings(request);

    expect(
      await bindings[LOCODE_PROJECT_FILE_COMMAND_IDS.listFolder]!({ folderId: 'app-1' }),
    ).toEqual([folder, file]);
    request.mockClear();
    await expect(
      bindings[LOCODE_PROJECT_FILE_COMMAND_IDS.listFolder]!({ folderId: 'foreign-folder' }),
    ).rejects.toThrow('只能操作当前项目文件库的文件夹');
    expect(request).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    LOCODE_PROJECT_FILE_COMMAND_IDS.renameFile,
    LOCODE_PROJECT_FILE_COMMAND_IDS.removeFile,
    LOCODE_PROJECT_FILE_COMMAND_IDS.detail,
    LOCODE_PROJECT_FILE_COMMAND_IDS.previewUrl,
    LOCODE_PROJECT_FILE_COMMAND_IDS.downloadUrl,
  ])(
    'rejects another project file through %s before mutating or fetching its content',
    async (commandId) => {
      const request = vi.fn(async () => ({ fileId: 'foreign-file', libraryId: 'other-project' }));
      const createObjectUrl = vi.fn();
      const fetchMock = vi.fn();
      vi.stubGlobal('fetch', fetchMock);
      const bindings = createFileBindings(request, createObjectUrl);

      await expect(bindings[commandId]!({ id: 'foreign-file', name: '改名.txt' })).rejects.toThrow(
        '只能操作当前项目文件库中的文件',
      );
      expect(request).toHaveBeenCalledExactlyOnceWith('/file/info/file/foreign-file');
      expect(createObjectUrl).not.toHaveBeenCalled();
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it('downloads the selected current-project file after checking its library identity', async () => {
    const request = vi.fn(async () => ({ fileId: 'file-1', libraryId: 'app-1' }));
    const createObjectUrl = vi.fn(async () => 'blob:project-file');
    const bindings = createFileBindings(request, createObjectUrl);

    expect(await bindings[LOCODE_PROJECT_FILE_COMMAND_IDS.downloadUrl]!({ id: 'file-1' })).toBe(
      'blob:project-file',
    );
    expect(request).toHaveBeenCalledExactlyOnceWith('/file/info/file/file-1');
    expect(createObjectUrl).toHaveBeenCalledExactlyOnceWith('/file/download/file/file-1');
  });

  it.each([undefined, true, false])(
    'directory ZIP forwards latestOnly=%s explicitly',
    async (latestOnly) => {
      const createObjectUrl = vi.fn(async () => 'blob:zip');
      const bindings = createFileBindings(vi.fn(), createObjectUrl);
      await bindings[LOCODE_PROJECT_FILE_COMMAND_IDS.downloadUrl]!({
        id: 'app-1',
        kind: 'folder',
        latestOnly,
      });
      expect(createObjectUrl).toHaveBeenCalledExactlyOnceWith('/file/download/folder/app-1', {
        query: { latestOnly: latestOnly !== false },
        cache: 'no-cache',
      });
    },
  );

  it.each([
    LOCODE_PROJECT_FILE_COMMAND_IDS.previewUrl,
    LOCODE_PROJECT_FILE_COMMAND_IDS.downloadUrl,
  ])('reads relative filePath through authorized browse in %s', async (command) => {
    const createObjectUrl = vi.fn(async () => 'blob:static');
    const request = vi.fn();
    const bindings = createFileBindings(request, createObjectUrl);
    await expect(bindings[command]!({ filePath: 'static/图 +#/模板.xlsx' })).resolves.toBe(
      'blob:static',
    );
    expect(createObjectUrl).toHaveBeenCalledExactlyOnceWith(
      '/file/browse/app-1/static/%E5%9B%BE%20%2B%23/%E6%A8%A1%E6%9D%BF.xlsx',
      { cache: 'no-cache' },
    );
    expect(request).not.toHaveBeenCalled();
    await expect(
      bindings[command]!({ filePath: 'other-project:static/private.txt' }),
    ).rejects.toThrow('只能操作当前项目文件库中的文件');
    await expect(bindings[command]!({ filePath: 'static/../private.txt' })).rejects.toThrow();
    expect(createObjectUrl).toHaveBeenCalledTimes(1);
  });

  it('uploads ZIP to the bound current folder with multipart transport', async () => {
    const file = new File(['archive'], 'bundle.zip', { type: 'application/zip' });
    const fetchMock = vi.fn(
      async () =>
        new Response(JSON.stringify({ code: 0, data: { importedFileCount: 1 } }), {
          headers: { 'content-type': 'application/json' },
        }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const bindings = createFileBindings(vi.fn());
    await expect(
      bindings[LOCODE_PROJECT_FILE_COMMAND_IDS.uploadZip]!({ file, folderId: 'app-1' }),
    ).resolves.toEqual({ importedFileCount: 1 });
    const [url, init] = fetchMock.mock.calls[0]! as unknown as [string, RequestInit];
    expect(String(url)).toContain('/file/upload/zip?');
    expect(new URL(String(url), 'http://localhost').searchParams.get('folderId')).toBe('app-1');
    expect(init.body).toBeInstanceOf(FormData);
    expect((init.body as FormData).get('file')).toBe(file);
    expect(new Headers(init.headers).has('Content-Type')).toBe(false);
  });

  it('provides persistent browse URLs only for current-project static assets', async () => {
    const request = vi.fn();
    const bindings = createFileBindings(request);
    const url = await bindings[LOCODE_PROJECT_FILE_COMMAND_IDS.browseUrl]!({
      filePath: 'static/figma-import/图.png',
    });
    expect(String(url)).toContain('/file/browse/app-1/static/figma-import/%E5%9B%BE.png');
    expect(String(url).startsWith('blob:')).toBe(false);
    await expect(async () =>
      bindings[LOCODE_PROJECT_FILE_COMMAND_IDS.browseUrl]!({ filePath: 'attachments/private.txt' }),
    ).rejects.toThrow();
    await expect(async () =>
      bindings[LOCODE_PROJECT_FILE_COMMAND_IDS.browseUrl]!({ filePath: 'other:static/a.png' }),
    ).rejects.toThrow();
    expect(request).not.toHaveBeenCalled();
  });

  it.each([
    { applicationId: 'other-project' },
    { libraryId: 'other-project' },
    { topUnit: 'other-tenant' },
  ])('rejects upload context outside the bound project: %j', async (context) => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const bindings = createFileBindings(vi.fn());

    await expect(
      bindings[LOCODE_PROJECT_FILE_COMMAND_IDS.upload]!({
        file: new File(['content'], '说明.txt'),
        ...context,
      }),
    ).rejects.toThrow('只能上传到当前项目文件库');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
