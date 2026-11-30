import { useEffect, useMemo, useState } from 'react';
import { Alert, Button, Collapse, Empty, Form, Select, Spin, Switch, Typography } from 'antd';
import { RefreshCw } from 'lucide-react';
import { getPluginBackendAccess, type PluginContext } from '@shenbi/editor-plugin-api';
import { isAssistantFramework } from '@shenbi/schema';
import { i18n } from './i18n';

interface Menu {
  id: string;
  name: string;
}
// Keep the policy map registered when the optional list has never been expanded.
function MenuOverridesField() {
  return null;
}
function readMenus(value: unknown): Menu[] {
  if (!value || typeof value !== 'object') return [];
  if (Array.isArray(value)) return value.flatMap(readMenus);
  const item = value as Record<string, unknown>;
  if (typeof item.moduleId === 'string') {
    return [
      ...(item.moduleType === 'O' && typeof item.pageCode === 'string' && item.pageCode
        ? [{ id: item.moduleId, name: String(item.moduleName ?? item.moduleId) }]
        : []),
      ...readMenus(item.children),
    ];
  }
  return ['data', 'objList', 'rows', 'list'].flatMap((key) => readMenus(item[key]));
}

export function WorkspaceSettingsFields({
  context,
  applicationId,
}: {
  context: PluginContext;
  applicationId: string;
}) {
  const backend = useMemo(() => getPluginBackendAccess(context), [context]);
  const [expanded, setExpanded] = useState(false);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [menuState, setMenuState] = useState({
    applicationId: '',
    menus: [] as Menu[],
    loading: false,
    failed: false,
  });
  const form = Form.useFormInstance();
  const savedMode = Form.useWatch(['workspace', 'mode'], form);
  const usesAssistantFramework = isAssistantFramework(Form.useWatch('frameworkPage', form));
  const mode = usesAssistantFramework ? 'tabs' : savedMode;
  const t = (key: string) => i18n.t(`settings.${key}`, { ns: 'pluginAppSettings' });
  const menus = menuState.applicationId === applicationId ? menuState.menus : [];
  const loading = menuState.applicationId === applicationId && menuState.loading;
  const failed = menuState.applicationId === applicationId && menuState.failed;
  useEffect(() => {
    if (mode !== 'tabs') setExpanded(false);
  }, [mode]);
  useEffect(() => {
    let cancelled = false;
    if (!expanded || mode !== 'tabs' || !applicationId) return;
    setMenuState((previous) => ({
      applicationId,
      menus: previous.applicationId === applicationId ? previous.menus : [],
      loading: true,
      failed: false,
    }));
    async function loadMenus() {
      try {
        if (!backend.canRequest()) throw new Error('Menu backend is unavailable');
        const value = await backend.request<unknown>(
          `/app/module/list/${encodeURIComponent(applicationId)}`,
        );
        if (!cancelled)
          setMenuState({
            applicationId,
            menus: [...new Map(readMenus(value).map((menu) => [menu.id, menu])).values()],
            loading: false,
            failed: false,
          });
      } catch {
        if (!cancelled) setMenuState((previous) => ({ ...previous, loading: false, failed: true }));
      }
    }
    void loadMenus();
    return () => {
      cancelled = true;
    };
  }, [backend, applicationId, mode, expanded, refreshVersion]);
  return (
    <>
      <Form.Item name={['workspace', 'menuOverrides']} hidden>
        <MenuOverridesField />
      </Form.Item>
      <Form.Item
        label={t('workspaceMode')}
        name={['workspace', 'mode']}
        extra={t(usesAssistantFramework ? 'workspaceAssistantHelp' : 'workspaceHelp')}
        getValueProps={(value) => ({ value: usesAssistantFramework ? 'tabs' : value })}
      >
        <Select
          {...(usesAssistantFramework ? { disabled: true } : {})}
          options={[
            { value: 'single', label: t('workspaceSingle') },
            { value: 'tabs', label: t('workspaceTabs') },
          ]}
        />
      </Form.Item>
      {mode === 'tabs' && (
        <>
          <Form.Item
            label={t('workspaceRestore')}
            name={['workspace', 'restoreTabs']}
            valuePropName="checked"
          >
            <Switch />
          </Form.Item>
          <Collapse
            className="settings-workspace-policies"
            activeKey={expanded ? ['menus'] : []}
            onChange={(keys) => setExpanded(keys.includes('menus'))}
            items={[
              {
                key: 'menus',
                label: t('workspaceMenuPoliciesOptional'),
                children: (
                  <>
                    <div className="settings-workspace-policies__toolbar">
                      <Typography.Text type="secondary">
                        {t('workspaceMenuDefaultsHelp')}
                      </Typography.Text>
                      <Button
                        size="small"
                        icon={<RefreshCw size={14} />}
                        loading={loading}
                        onClick={() => setRefreshVersion((version) => version + 1)}
                      >
                        {t('workspaceRefreshMenus')}
                      </Button>
                    </div>
                    {failed && <Alert type="warning" title={t('workspaceMenuFailed')} />}
                    <Spin spinning={loading}>
                      {menus.length > 0 ? (
                        <div
                          className="settings-workspace-policies__scroll"
                          role="region"
                          aria-label={t('workspaceMenuPolicies')}
                          tabIndex={0}
                        >
                          <table className="settings-workspace-policies__table">
                            <colgroup>
                              <col />
                              <col className="settings-workspace-policies__open-column" />
                              <col className="settings-workspace-policies__refresh-column" />
                            </colgroup>
                            <thead>
                              <tr>
                                <th scope="col">{t('workspaceMenuName')}</th>
                                <th scope="col">{t('workspaceOpenPolicy')}</th>
                                <th scope="col">{t('workspaceRefreshOnReuse')}</th>
                              </tr>
                            </thead>
                            <tbody>
                              {menus.map((menu) => (
                                <tr key={menu.id}>
                                  <td className="settings-workspace-policies__name">{menu.name}</td>
                                  <td>
                                    <Form.Item
                                      noStyle
                                      name={['workspace', 'menuOverrides', menu.id, 'open']}
                                    >
                                      <Select
                                        aria-label={`${menu.name} ${t('workspaceOpenPolicy')}`}
                                        placeholder={t('workspaceReuse')}
                                        allowClear
                                        options={[
                                          { value: 'reuse', label: t('workspaceReuse') },
                                          { value: 'new', label: t('workspaceNew') },
                                          { value: 'current', label: t('workspaceCurrent') },
                                        ]}
                                      />
                                    </Form.Item>
                                  </td>
                                  <td>
                                    <Form.Item
                                      noStyle
                                      name={['workspace', 'menuOverrides', menu.id, 'refresh']}
                                      valuePropName="checked"
                                    >
                                      <Switch
                                        size="small"
                                        aria-label={`${menu.name} ${t('workspaceRefreshOnReuse')}`}
                                      />
                                    </Form.Item>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ) : (
                        !loading &&
                        !failed && (
                          <Empty
                            image={Empty.PRESENTED_IMAGE_SIMPLE}
                            description={t('workspaceNoMenus')}
                          />
                        )
                      )}
                    </Spin>
                  </>
                ),
              },
            ]}
          />
        </>
      )}
    </>
  );
}
