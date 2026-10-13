import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useCurrentLocale } from '@shenbi/i18n';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import type { CreateLocodeAgentPluginOptions } from './plugin.js';
import { IndexedDbStageRepository } from './indexedDbStageRepository.js';
import { createLocodeBrowserArtifactService } from './locodeBrowserArtifactService.js';
import { createLocodeWorkspaceAdapter } from './locodeWorkspaceAdapter.js';
import {
  BusinessProgressWorkbenchController,
  type ProgressWorkbenchOwner,
} from './businessProgressWorkbenchController.js';
import { progressMessage as t } from './progressWorkbenchMessages.js';

function currentOwner(
  options: CreateLocodeAgentPluginOptions,
  context: PluginContext,
): ProgressWorkbenchOwner | undefined {
  const owner = options.getLocodeContext?.();
  if (
    !owner?.applicationId ||
    !owner.topUnit ||
    !owner.userCode ||
    !options.getProjectId() ||
    context.backend?.applicationId !== owner.applicationId ||
    context.backend?.topUnit !== owner.topUnit ||
    context.backend?.userCode !== owner.userCode
  )
    return;
  return { applicationId: owner.applicationId, topUnit: owner.topUnit, userCode: owner.userCode };
}

/** Native plan actions work without initializing an agent or selecting a model. */
export function BusinessProgressWorkbench({
  context,
  options,
}: {
  context: PluginContext;
  options: CreateLocodeAgentPluginOptions;
}) {
  useCurrentLocale();
  const owner = currentOwner(options, context);
  const ownerKey = owner ? JSON.stringify(owner) : '';
  const projectId = options.getProjectId();
  const workspaceReady = options.isWorkspaceReady?.() !== false;
  const persistenceReady = Boolean(context.persistence);
  const latest = useRef({ context, options });
  latest.current = { context, options };
  const [resource, setResource] = useState<{
    workspace: ReturnType<typeof createLocodeWorkspaceAdapter>;
    controller: BusinessProgressWorkbenchController;
  }>();
  useEffect(() => {
    setResource(undefined);
    if (!owner || !projectId || !context.backend || !workspaceReady) return;
    const workspace = createLocodeWorkspaceAdapter({ projectId, vfs: options.vfs });
    const stages = new IndexedDbStageRepository();
    const nativeScope = new AbortController();
    const service = createLocodeBrowserArtifactService(owner, stages, undefined, {
      signal: nativeScope.signal,
      assertActive: () => {
        const current = currentOwner(latest.current.options, latest.current.context);
        if (
          latest.current.options.vfs !== options.vfs ||
          latest.current.options.getProjectId() !== projectId ||
          latest.current.options.isWorkspaceReady?.() === false ||
          !current ||
          current.applicationId !== owner.applicationId ||
          current.topUnit !== owner.topUnit ||
          current.userCode !== owner.userCode
        )
          throw new Error(
            'The application or signed-in user changed before native dispatch. Reopen this workbench.',
          );
      },
    });
    const backend = {
      get applicationId() {
        return latest.current.context.backend?.applicationId;
      },
      get topUnit() {
        return latest.current.context.backend?.topUnit;
      },
      get userCode() {
        return latest.current.context.backend?.userCode;
      },
      request: <T,>(
        path: string,
        input?: Parameters<NonNullable<PluginContext['backend']>['request']>[1],
      ) => {
        const current = latest.current.context.backend;
        if (!current) throw new Error('The authenticated backend is unavailable.');
        return current.request<T>(path, input);
      },
    };
    const persistence = context.persistence
      ? {
          getJSON: <T,>(namespace: string, key: string) => {
            const current = latest.current.context.persistence;
            if (!current) throw new Error('Durable workbench storage is unavailable.');
            return current.getJSON<T>(namespace, key);
          },
          setJSON: <T,>(namespace: string, key: string, value: T) => {
            const current = latest.current.context.persistence;
            if (!current) throw new Error('Durable workbench storage is unavailable.');
            return current.setJSON(namespace, key, value);
          },
          remove: (namespace: string, key: string) => {
            const current = latest.current.context.persistence;
            if (!current) throw new Error('Durable workbench storage is unavailable.');
            return current.remove(namespace, key);
          },
        }
      : undefined;
    const controller = new BusinessProgressWorkbenchController({
      owner,
      service,
      stages,
      workspace,
      persistence,
      backend,
      getOwner: () =>
        latest.current.options.vfs === options.vfs &&
        latest.current.options.getProjectId() === projectId
          ? currentOwner(latest.current.options, latest.current.context)
          : undefined,
      assertPlanBufferClean: async (id) => {
        if (!latest.current.options.getDirtyFileIds)
          throw new Error(
            'This host cannot inspect inactive unsaved buffers. Plan actions are unavailable.',
          );
        const nodes = await options.vfs.listTree(projectId);
        const matches = nodes.filter((node) => node.type === 'file' && node.remoteId === id);
        if (matches.length !== 1)
          throw new Error('The native plan has no unique local host identity.');
        const dirty = latest.current.options.getDirtyFileIds();
        if (dirty.includes(id) || dirty.includes(matches[0]!.id))
          throw new Error(
            'The selected plan has unsaved editor changes. Save or explicitly resolve them before reviewing.',
          );
      },
    });
    setResource({ workspace, controller });
    void controller.initialize().catch(() => undefined);
    return () => {
      nativeScope.abort();
      controller.dispose();
      workspace.dispose();
    };
    // Host snapshots rebuild context objects during readonly pulls. Only a real scope/VFS/readiness
    // change retires this controller; callback refs keep buffers and backend context current.
  }, [ownerKey, projectId, workspaceReady, persistenceReady, options.vfs]);
  if (!resource)
    return (
      <div role="alert" className="p-4">
        {t('unavailable')}
      </div>
    );
  return <ProgressWorkbenchView controller={resource.controller} />;
}

export function ProgressWorkbenchView({
  controller,
}: {
  controller: BusinessProgressWorkbenchController;
}) {
  useCurrentLocale();
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot);
  const busy = Boolean(state.busy);
  const retained = Boolean(state.stage);
  const run = (action: () => Promise<void>) => {
    void action().catch(() => undefined);
  };
  return (
    <section className="h-full overflow-auto p-4" aria-label={t('title')}>
      <h2 className="text-lg font-semibold">{t('title')}</h2>
      <p className="my-2 text-sm">{t('summary')}</p>
      <p className="my-2 text-sm text-muted-foreground">{t('limits')}</p>
      <p className="text-xs">{JSON.stringify(state.owner)}</p>
      <div className="flex flex-wrap items-center gap-2 my-3">
        <label>
          {t('choose')}{' '}
          <select
            aria-label={t('choose')}
            disabled={busy || retained}
            value={state.plan?.identity.planDocId ?? ''}
            onChange={(event) => {
              if (event.target.value) run(() => controller.selectPlan(event.target.value));
            }}
          >
            <option value="">—</option>
            {state.plans.map((plan) => (
              <option key={plan.identity.planDocId} value={plan.identity.planDocId}>
                {plan.name} · {plan.identity.planDocId}
              </option>
            ))}
          </select>
        </label>
        <button disabled={busy || retained} onClick={() => run(() => controller.initialize())}>
          {t('load')}
        </button>
        {busy && <span role="status">{t('busy')}…</span>}
      </div>
      {!busy && state.plans.length === 0 && <p>{t('empty')}</p>}
      {state.error && (
        <p role="alert" className="my-3 text-destructive">
          {state.error}
        </p>
      )}
      {state.plan && (
        <>
          <h3>{state.plan.name}</h3>
          <p>{state.plan.objective}</p>
          <pre className="text-xs overflow-auto">
            {JSON.stringify({ ...state.plan.identity, digest: state.plan.digest }, null, 2)}
          </pre>
          <h3 className="font-semibold my-2">
            {t('targets')} ({state.plan.targetTotal})
          </h3>
          {!state.plan.targets.length && <p>{t('noTargets')}</p>}
          <table className="w-full text-sm">
            <tbody>
              {state.plan.targets.map((target) => (
                <tr key={target.path}>
                  <td>
                    <input
                      type="checkbox"
                      aria-label={target.path}
                      checked={state.selectedPaths.includes(target.path)}
                      disabled={
                        busy ||
                        retained ||
                        (!state.selectedPaths.includes(target.path) &&
                          state.selectedPaths.length >= 3)
                      }
                      onChange={(event) =>
                        controller.selectTargets(
                          event.target.checked
                            ? [...state.selectedPaths, target.path]
                            : state.selectedPaths.filter((path) => path !== target.path),
                        )
                      }
                    />
                  </td>
                  <td>{target.path}</td>
                  <td>{JSON.stringify(target.layers)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <details className="my-3">
            <summary>
              {t('requirements')} ({state.plan.requirementTotal})
            </summary>
            {state.plan.requirementTotal ? (
              <pre className="text-xs whitespace-pre-wrap">
                {JSON.stringify(state.plan.requirements, null, 2)}
              </pre>
            ) : (
              <p>{t('noRequirements')}</p>
            )}
          </details>
          <details className="my-3">
            <summary>
              {t('scopes')} ({state.plan.scopes.length})
            </summary>
            <pre className="text-xs whitespace-pre-wrap">
              {JSON.stringify(state.plan.scopes, null, 2)}
            </pre>
          </details>
          <div className="flex gap-2 my-3">
            <button
              disabled={busy || retained || !state.selectedPaths.length}
              onClick={() => run(() => controller.review())}
            >
              {t('review')}
            </button>
            <button
              disabled={busy || retained || !state.review}
              onClick={() => run(() => controller.verify())}
            >
              {t('verify')}
            </button>
          </div>
        </>
      )}
      {state.review && (
        <details open className="my-3">
          <summary>
            {t('reviewed')} ({state.review.closurePaths.length})
          </summary>
          <pre className="text-xs whitespace-pre-wrap">
            {JSON.stringify(
              {
                reviewedTargets: state.review.reviewedTargets,
                registeredChecks: state.review.targetReviews,
              },
              null,
              2,
            )}
          </pre>
        </details>
      )}
      {state.stage && (
        <>
          <h3 className="font-semibold">
            {t('preview')} · {state.stage.stageId}
          </h3>
          <pre className="text-xs whitespace-pre-wrap">
            {JSON.stringify(state.stage.diff, null, 2)}
          </pre>
          <details>
            <summary>{t('before')}</summary>
            <pre className="text-xs whitespace-pre-wrap">{state.stage.beforeSource}</pre>
          </details>
          <details>
            <summary>{t('after')}</summary>
            <pre className="text-xs whitespace-pre-wrap">{state.stage.source}</pre>
          </details>
          <p role="status">
            {t('status')}: {state.disposition && t(state.disposition)}
          </p>
          <div className="flex gap-2 my-3">
            <button
              disabled={
                busy || state.disposition !== 'staged' || !state.stage.diff || !!state.error
              }
              onClick={() => run(() => controller.commit())}
            >
              {t('commit')}
            </button>
            <button
              disabled={busy || state.disposition !== 'staged'}
              onClick={() => run(() => controller.previewRetainedStage())}
            >
              {t('resumePreview')}
            </button>
            <button
              disabled={busy || state.disposition !== 'staged'}
              onClick={() => run(() => controller.discardUnsubmittedStage())}
            >
              {t('discard')}
            </button>
            <button
              disabled={busy || state.disposition === 'staged'}
              onClick={() => run(() => controller.readOriginalReceipt())}
            >
              {t('receipt')}
            </button>
            <button
              disabled={busy || !state.committedReadback}
              onClick={() => run(() => controller.finish())}
            >
              {t('finish')}
            </button>
          </div>
          {state.receipt && (
            <pre className="text-xs whitespace-pre-wrap">
              {JSON.stringify(state.receipt, null, 2)}
            </pre>
          )}
        </>
      )}
    </section>
  );
}
