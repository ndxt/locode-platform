import { dictionaryText, useDictionaryLocale } from '../i18n';
import { createDisplayError, useDisplayMessageState } from '@shenbi/i18n';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  getPluginCommandAccess,
  projectWriteHeaders,
  type PluginContext,
} from '@shenbi/editor-plugin-api';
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
  const scope = useMemo(
    () => ({ applicationId, topUnit, generation: undefined as string | undefined }),
    [applicationId, topUnit, context.backend, commands],
  );
  const scopeRef = useRef<typeof scope | null>(scope);
  scopeRef.current = scope;
  const captureGeneration = () => {
    if (scopeRef.current !== scope)
      throw new DOMException('Workspace context changed', 'AbortError');
    const generation = projectWriteHeaders(context.backend?.captureProjectGeneration?.())[
      'X-Project-Generation'
    ]!;
    if (scope.generation !== undefined && scope.generation !== generation)
      throw createDisplayError(() => dictionaryText('projectGenerationChanged'));
    scope.generation ??= generation;
    return scope.generation;
  };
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
      const generation = projectWriteHeaders(context.backend?.captureProjectGeneration?.())[
        'X-Project-Generation'
      ]!;
      if (scope.generation !== undefined && scope.generation !== generation)
        throw createDisplayError(() => dictionaryText('projectGenerationChanged'));
      scope.generation ??= generation;
      const payload = await commands.execute('locode.admin.application.listServices', {
        applicationId,
      });
      if (requestVersion !== version.current || scopeRef.current !== scope) return;
      setRows(resourceRows(payload));
      setReady(true);
    } catch (cause) {
      if (requestVersion === version.current && scopeRef.current === scope) {
        setError(() =>
          cause instanceof Error ? cause.message : dictionaryText('resourceReadFailed'),
        );
      }
    } finally {
      if (requestVersion === version.current && scopeRef.current === scope) setLoading(false);
    }
  }, [applicationId, commands, context.backend, scope]);

  useEffect(() => {
    scopeRef.current = scope;
    setRows([]);
    setCreating(false);
    setSaving(false);
    void reload();
    return () => {
      version.current += 1;
      if (scopeRef.current === scope) scopeRef.current = null;
    };
  }, [reload, scope]);

  const refreshWorkspace = async () => {
    try {
      if (scopeRef.current !== scope) return;
      await commands.execute('fs.syncSharedFileTree', { mode: 'pullManifest' });
    } catch {
      if (scopeRef.current === scope)
        context.notifications?.warning?.(dictionaryText('fileRefreshFailed'));
    }
  };

  const refresh = async () => {
    if (loading || creating || saving) return;
    setSaving(true);
    try {
      await reload();
      await refreshWorkspace();
    } finally {
      if (scopeRef.current === scope) setSaving(false);
    }
  };

  const create = async () => {
    if (!ready || creating || saving) return;
    setCreating(true);
    try {
      const expectedGeneration = captureGeneration();
      await commands.execute('locode.admin.application.createLocalDatabase', {
        applicationId,
        topUnit,
        expectedGeneration,
      });
      if (scopeRef.current !== scope) return;
      context.notifications?.success?.(dictionaryText('databaseCreated'));
      await reload();
      await refreshWorkspace();
    } catch (cause) {
      if (scopeRef.current === scope)
        context.notifications?.error?.(
          cause instanceof Error ? cause.message : dictionaryText('databaseCreateFailed'),
        );
    } finally {
      if (scopeRef.current === scope) setCreating(false);
    }
  };

  const remove = async (row: AdminApplicationResourceRow) => {
    if (!ready || creating || saving) return;
    setSaving(true);
    try {
      const expectedGeneration = captureGeneration();
      await commands.execute('locode.admin.application.removeDispense', {
        applicationId,
        expectedGeneration,
        resourceId: row.serviceId || row.resourceId,
      });
      if (scopeRef.current !== scope) return;
      context.notifications?.success?.(dictionaryText('associationRemoved'));
      await reload();
      await refreshWorkspace();
    } catch (cause) {
      if (scopeRef.current === scope)
        context.notifications?.error?.(
          cause instanceof Error ? cause.message : dictionaryText('associationRemoveFailed'),
        );
    } finally {
      if (scopeRef.current === scope) setSaving(false);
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
          onRefresh={() => void refresh()}
        />
      </div>
    </section>
  );
}
