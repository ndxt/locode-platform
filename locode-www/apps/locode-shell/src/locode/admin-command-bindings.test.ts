/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LOCODE_ADMIN_AUTHORIZATION_COMMAND_IDS } from '../../../preview/src/features/admin/authorization-admin-host';
import { LOCODE_ADMIN_APPLICATION_COMMAND_IDS } from '../../../preview/src/features/admin/application-admin-host';
import { LOCODE_ADMIN_TENANT_COMMAND_IDS } from '../../../preview/src/features/admin/tenant-admin-host';
import { MEMBER_COMMAND_IDS } from '@shenbi/editor-plugin-im';
import { APP_SETTINGS_GIT_COMMAND_IDS } from '@shenbi/editor-plugin-app-settings';
import { createLocodeAdminCommandBindings } from './admin-command-bindings';
import { clearLocodeAuthCache, setAccessToken } from './client';

describe('createLocodeAdminCommandBindings', () => {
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
    vi.stubGlobal('window', {
      location: {
        pathname: '/locode2/',
        origin: 'https://cloud.centit.com',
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

    const result = await bindings['locode.agent.listRuntimeModelOptions']!();

    expect(String(fetchMock.mock.calls[0]?.[0])).toBe(
      'https://cloud.centit.com/locode2/agents/model/options',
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
    vi.stubGlobal('window', {
      location: {
        pathname: '/locode2/',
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
      appSetUp: { applicationId: 'app-1', appName: 'Demo', logLevel: '0' },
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
      developmentBranch: 'development',
      releaseBranch: 'release',
      tagPrefix: 'v',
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

  it('returns the application runtime entry URL from the preview command', async () => {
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
      url: '/locode2/applications/#/app/app-1?__locodePreview=draft&token=token+%2B%2F%3D&unit=tenant%2F1',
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
      url: 'http://localhost:3000/?id=P0dqwjri',
    });
  });

  it('opens the Docker /locode2 IDE entry with the application id', async () => {
    vi.stubGlobal('window', {
      location: {
        href: 'http://127.0.0.1:28080/locode2/?topUnit=Txuy9xgj',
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
      url: 'http://127.0.0.1:28080/locode2/?id=P5r46zx8',
    });
  });

  it('opens the production IDE entry with only the application id online', async () => {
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
      url: 'https://cloud.centit.com/locode2/?id=P0dqwjri',
    });
  });

  it('opens the configured cloud IDE entry with the application id', async () => {
    vi.stubEnv('VITE_PREVIEW_PUBLIC_BASE', '/locode/shenbi/');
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
      url: 'https://cloud.centit.com/locode/shenbi/?id=P0dqwjri',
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

    await bindings[MEMBER_COMMAND_IDS.list]!({});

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

    await bindings[MEMBER_COMMAND_IDS.add]!({
      userCode: 'user-1',
    });

    expect(request).toHaveBeenCalledWith('/sys/group', {
      method: 'POST',
      body: {
        userCode: 'user-1',
        topUnit: 'tenant-a',
        groupId: 'app-1',
        roleCode: 'developer',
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

    await bindings[MEMBER_COMMAND_IDS.remove]!({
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

  it('removes a group member through DELETE /im/group/{groupId}/members/{userCode}', async () => {
    const request = vi.fn(async () => ({}));
    const bindings = createLocodeAdminCommandBindings({
      locodeDatabaseApiClient: {
        request,
      } as never,
      locodeDatabaseApi: undefined,
      locodeFlowApi: undefined,
      locodeFlowInstanceApi: undefined,
      locodeDatabaseHost: {
        topUnit: 'tenant-a',
      } as never,
      locodeDatabaseCommandContext: undefined,
      locodeFlowCommandContext: undefined,
    });

    await bindings[MEMBER_COMMAND_IDS.removeGroupMember]!({
      groupId: 'group-1',
      userCode: 'user-1',
    });

    expect(request).toHaveBeenCalledWith('/im/group/group-1/members/user-1', {
      method: 'DELETE',
      query: {
        topUnit: 'tenant-a',
        groupId: 'group-1',
        userCode: 'user-1',
      },
    });
  });
});
