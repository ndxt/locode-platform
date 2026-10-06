import { dictionaryText, useDictionaryLocale } from '../i18n';
import { createDisplayError, useDisplayMessageState } from '@shenbi/i18n';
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
  if (!Array.isArray(rows)) throw createDisplayError(() => dictionaryText('invalidResourceList'));
  return rows.map(normalizeApplicationResource).filter((row) => row !== undefined);
}

export function ProjectResourcesView({ context }: { context: PluginContext }) {
  useDictionaryLocale();
  const applicationId = context.backend?.applicationId?.trim() ?? '';
  const topUnit = context.backend?.topUnit?.trim() ?? '';
  const commands = useMemo(() => getPluginCommandAccess(context), [context]);
  const [rows, setRows] = useState<AdminApplicationResourceRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [ready, setReady] = useState(false);
  const [creating, setCreating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useDisplayMessageState();
  const version = useRef(0);
  const reload = useCallback(async () => {
    const requestVersion = ++version.current;
    setReady(false);
    setError('');
    if (!applicationId || !context.backend?.request) {
      setRows([]);
      setError(() => dictionaryText('resourcesUnavailable'));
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
        setError(() =>
          cause instanceof Error ? cause.message : dictionaryText('resourceReadFailed'),
        );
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
      context.notifications?.warning?.(dictionaryText('fileRefreshFailed'));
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
      context.notifications?.success?.(dictionaryText('databaseCreated'));
      await reload();
      await refreshWorkspace();
    } catch (cause) {
      context.notifications?.error?.(
        cause instanceof Error ? cause.message : dictionaryText('databaseCreateFailed'),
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
      context.notifications?.success?.(dictionaryText('associationRemoved'));
      await reload();
      await refreshWorkspace();
    } catch (cause) {
      context.notifications?.error?.(
        cause instanceof Error ? cause.message : dictionaryText('associationRemoveFailed'),
      );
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
          title={dictionaryText('projectResourceConfiguration')}
          createLabel={dictionaryText('addLocalDatabase')}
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
