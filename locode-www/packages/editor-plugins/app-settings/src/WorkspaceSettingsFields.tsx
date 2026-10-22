import { useEffect, useMemo, useState } from 'react';
import { Alert, Form, Select, Space, Switch, Typography } from 'antd';
import { getPluginBackendAccess, type PluginContext } from '@shenbi/editor-plugin-api';
import { i18n } from './i18n';

interface Menu {
  id: string;
  name: string;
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
  const [menus, setMenus] = useState<Menu[]>([]);
  const [failed, setFailed] = useState(false);
  const form = Form.useFormInstance();
  const mode = Form.useWatch(['workspace', 'mode'], form);
  const t = (key: string) => i18n.t(`settings.${key}`, { ns: 'pluginAppSettings' });
  useEffect(() => {
    let cancelled = false;
    setMenus([]);
    setFailed(false);
    if (mode !== 'tabs' || !applicationId || !backend.canRequest()) return;
    void backend
      .request<unknown>(`/app/module/list/${encodeURIComponent(applicationId)}`)
      ?.then((value) => {
        if (!cancelled)
          setMenus([...new Map(readMenus(value).map((menu) => [menu.id, menu])).values()]);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [backend, applicationId, mode]);
  return (
    <>
      <Form.Item label={t('workspaceMode')} name={['workspace', 'mode']} extra={t('workspaceHelp')}>
        <Select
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
          <div style={{ gridColumn: '1 / -1' }}>
            <Typography.Text strong>{t('workspaceMenuPolicies')}</Typography.Text>
            {failed && <Alert type="warning" title={t('workspaceMenuFailed')} />}
            {menus.map((menu) => (
              <Space
                key={menu.id}
                align="start"
                style={{ display: 'flex', marginTop: 8, flexWrap: 'wrap' }}
              >
                <Typography.Text style={{ width: 180 }}>{menu.name}</Typography.Text>
                <Form.Item
                  name={['workspace', 'menuOverrides', menu.id, 'open']}
                  style={{ marginBottom: 0 }}
                >
                  <Select
                    placeholder={t('workspaceReuse')}
                    style={{ width: 180 }}
                    options={[
                      { value: 'reuse', label: t('workspaceReuse') },
                      { value: 'new', label: t('workspaceNew') },
                      { value: 'current', label: t('workspaceCurrent') },
                    ]}
                  />
                </Form.Item>
                <Form.Item
                  label={t('workspaceRefreshOnReuse')}
                  name={['workspace', 'menuOverrides', menu.id, 'refresh']}
                  valuePropName="checked"
                  style={{ marginBottom: 0 }}
                >
                  <Switch />
                </Form.Item>
              </Space>
            ))}
          </div>
        </>
      )}
    </>
  );
}
