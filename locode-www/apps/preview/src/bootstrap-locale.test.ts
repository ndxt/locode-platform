import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { changeLanguage, i18n } from '@shenbi/i18n';
import {
  LocalWorkspacePersistenceAdapter,
  type WorkspacePersistenceAdapter,
  WORKSPACE_PREFERENCES_NAMESPACE,
  WORKSPACE_WORKBENCH_KEY,
} from '@shenbi/editor-ui';
import { bootstrapWorkspaceLocale } from './bootstrap-locale';

describe('bootstrapWorkspaceLocale', () => {
  beforeEach(async () => {
    window.localStorage.clear();
    await changeLanguage('zh-CN');
  });

  afterEach(async () => {
    await changeLanguage('zh-CN');
  });

  it('会在首屏渲染前恢复 workspace 语言偏好', async () => {
    const adapter = new LocalWorkspacePersistenceAdapter(window.localStorage);
    window.localStorage.setItem(
      'shenbi:workspace:preview-test:preferences:workbench',
      JSON.stringify({
        locale: 'en-US',
      }),
    );

    await bootstrapWorkspaceLocale('preview-test', adapter);

    expect(i18n.language).toBe('en-US');
  });

  it('会从正式的 workspace 偏好 key 读取语言配置', async () => {
    const adapter = new LocalWorkspacePersistenceAdapter(window.localStorage);
    await adapter.setJSON('preview-test', WORKSPACE_PREFERENCES_NAMESPACE, WORKSPACE_WORKBENCH_KEY, {
      locale: 'en-US',
    });

    await bootstrapWorkspaceLocale('preview-test', adapter);

    expect(i18n.language).toBe('en-US');
  });

  it('ignores a late preference read from a previously selected workspace', async () => {
    let finishRead!: (value: { locale: string }) => void;
    const adapter = {
      getJSON: () => new Promise<{ locale: string }>((resolve) => { finishRead = resolve; }),
    } as unknown as WorkspacePersistenceAdapter;
    const oldWorkspace = bootstrapWorkspaceLocale('old', adapter);
    const current = new LocalWorkspacePersistenceAdapter(window.localStorage);
    await current.setJSON('current', WORKSPACE_PREFERENCES_NAMESPACE, WORKSPACE_WORKBENCH_KEY, {
      locale: 'zh-CN',
    });
    await bootstrapWorkspaceLocale('current', current);
    finishRead({ locale: 'en-US' });
    await oldWorkspace;
    expect(i18n.language).toBe('zh-CN');
  });

  it('uses Chinese for invalid preferences and failed reads', async () => {
    await changeLanguage('en-US');
    const invalid = { getJSON: async () => ({ locale: 'invalid' }) } as unknown as WorkspacePersistenceAdapter;
    await bootstrapWorkspaceLocale('invalid', invalid);
    expect(i18n.language).toBe('zh-CN');
    await changeLanguage('en-US');
    const failure = new Error('storage unavailable');
    const failed = { getJSON: async () => { throw failure; } } as unknown as WorkspacePersistenceAdapter;
    await expect(bootstrapWorkspaceLocale('failed', failed)).rejects.toBe(failure);
    expect(i18n.language).toBe('zh-CN');
  });
});
