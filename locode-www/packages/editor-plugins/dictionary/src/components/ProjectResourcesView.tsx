import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getPluginCommandAccess, type PluginContext } from '@shenbi/editor-plugin-api';
import {
  ApplicationResourcesSection,
  normalizeApplicationResource,
  type AdminApplicationResourceRow,
} from '@shenbi/editor-plugin-admin';

function resourceRows(payload: unknown): AdminApplicationResourceRow[] {
  const value = payload as Record<string, unknown> | null;
  const rows = Array.isArray(payload) ? payload : (value?.rows ?? value?.objList ?? value?.data);
  if (!Array.isArray(rows)) throw new Error('项目资源列表格式无效，请刷新重试。');
  return rows.map(normalizeApplicationResource).filter((row) => row !== undefined);
}

export function ProjectResourcesView({ context }: { context: PluginContext }) {
  const applicationId = context.backend?.applicationId?.trim() ?? '';
  const topUnit = context.backend?.topUnit?.trim() ?? '';
  const commands = useMemo(() => getPluginCommandAccess(context), [context]);
  const [rows, setRows] = useState<AdminApplicationResourceRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [ready, setReady] = useState(false);
  const [creating, setCreating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const version = useRef(0);
  const reload = useCallback(async () => {
    const requestVersion = ++version.current;
    setReady(false);
    setError('');
    if (!applicationId || !context.backend?.request) {
      setRows([]);
      setError('当前环境不支持后台接口请求或未打开项目。');
      return;
    }
    setLoading(true);
    try {
      const payload = await commands.execute('locode.admin.application.listServices', {
        applicationId,
      });
      if (requestVersion !== version.current) return;
      setRows(resourceRows(payload));
      setReady(true);
    } catch (cause) {
      if (requestVersion === version.current) {
        setError(cause instanceof Error ? cause.message : '项目资源读取失败。');
      }
    } finally {
      if (requestVersion === version.current) setLoading(false);
    }
  }, [applicationId, commands, context.backend?.request]);

  useEffect(() => {
    setRows([]);
    void reload();
    return () => {
      version.current += 1;
    };
  }, [reload]);

  const refreshWorkspace = async () => {
    try {
      await commands.execute('fs.refreshTree');
    } catch {
      context.notifications?.warning?.('资源已更新，文件列表刷新失败，请在文件面板刷新。');
    }
  };

  const create = async () => {
    if (!ready || creating || saving) return;
    setCreating(true);
    try {
      await commands.execute('locode.admin.application.createLocalDatabase', {
        applicationId,
        topUnit,
      });
      context.notifications?.success?.('本地文件数据库已创建。');
      await reload();
      await refreshWorkspace();
    } catch (cause) {
      context.notifications?.error?.(
        cause instanceof Error ? cause.message : '本地文件数据库创建失败。',
      );
    } finally {
      setCreating(false);
    }
  };

  const remove = async (row: AdminApplicationResourceRow) => {
    if (!ready || creating || saving) return;
    setSaving(true);
    try {
      await commands.execute('locode.admin.application.removeDispense', {
        applicationId,
        resourceId: row.serviceId || row.resourceId,
      });
      context.notifications?.success?.('资源关联已解除。');
      await reload();
      await refreshWorkspace();
    } catch (cause) {
      context.notifications?.error?.(cause instanceof Error ? cause.message : '解除资源关联失败。');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="admin-page admin-management-page dictionary-page dictionary-project-resources">
      {error && (
        <div className="dictionary-project-resources__error" role="alert">
          {error}
        </div>
      )}
      <div className="admin-detail-panel">
        <ApplicationResourcesSection
          applicationId={applicationId}
          title="项目资源配置"
          createLabel="添加本地文件数据库"
          rows={rows}
          loading={loading}
          ready={ready}
          saving={saving}
          creating={creating}
          onCreate={create}
          onRemove={remove}
          onRefresh={() => void reload()}
        />
      </div>
    </section>
  );
}
