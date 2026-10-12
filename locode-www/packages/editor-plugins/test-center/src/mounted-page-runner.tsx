import React from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import * as antd from 'antd';
import {
  antdResolver,
  compileSchema,
  Container,
  ShenbiPage,
  usePageRuntime,
  type GatewayExecutor,
  type PageRuntime,
  type RuntimeActionDebugEvent,
  type CompiledNode,
} from '@shenbi/engine';
import {
  getPluginStorageAccess,
  getPluginBackendAccess,
  type PluginContext,
  type PluginFSTreeNode,
} from '@shenbi/editor-plugin-api';
import {
  savedTestArtifactFingerprint,
  savedTestCaseDefinitionFingerprint,
} from '@local/claude-code-agent-core/browser';
import { resolvePageSchemaSurface, type PageSchema } from '@shenbi/schema';
import { runPageTestCase } from './page-runner';
import type { TestCaseDraft, TestRunResult } from './types';
import { i18n } from './i18n';
import { validateGatewayApiStaticDocument } from '../../../schema/contracts/gateway/static-validation';
import { pageHostCapture } from './page-host-capture';

const resolver = antdResolver(antd);
resolver.register('Container', Container);

export interface MountedPageRunOptions {
  applicationId: string;
  targetFileId: string;
  targetFileType: 'page' | 'mobile';
  root: HTMLElement;
  signal?: AbortSignal | undefined;
  runId?: number | undefined;
}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function runtimeLimitations(source: unknown): string[] {
  const reasons = new Set<string>();
  function visit(value: unknown) {
    if (Array.isArray(value)) {
      value.forEach(visit);
      return;
    }
    if (!record(value)) return;
    if (typeof value.component === 'string') {
      if (value.component === 'Model') reasons.add('nested-page-runtime-unavailable');
      else if (value.component === 'Upload' || !resolver.has(value.component))
        reasons.add(`component-runtime-unavailable:${value.component}`);
    }
    if (value.type === 'fetch') reasons.add('native-fetch-provenance-unavailable');
    if (value.type === 'script') reasons.add('script-request-provenance-unavailable');
    if (record(value.dataSources) && Object.keys(value.dataSources).length)
      reasons.add('datasource-native-provenance-unavailable');
    Object.values(value).forEach(visit);
  }
  if (record(source)) {
    for (const key of ['body', 'dialogs', 'lifecycle', 'methods', 'watchers']) visit(source[key]);
    if (record(source.dataSources) && Object.keys(source.dataSources).length)
      reasons.add('datasource-native-provenance-unavailable');
  }
  return [...reasons];
}

function allFiles(nodes: PluginFSTreeNode[]): PluginFSTreeNode[] {
  return nodes.flatMap((node) => [node, ...allFiles(node.children ?? [])]);
}

function RuntimeSurface({
  schema,
  nativeFileId,
  executeGateway,
  loadGateway,
  ready,
  activity,
  lifecycleError,
}: {
  schema: PageSchema;
  nativeFileId?: string | undefined;
  executeGateway: GatewayExecutor;
  loadGateway(fileId: string): Promise<Record<string, unknown>>;
  ready(runtime: PageRuntime, element: HTMLDivElement | null): void;
  activity(event: RuntimeActionDebugEvent): void;
  lifecycleError(error: unknown): void;
}) {
  const runtime = usePageRuntime(schema, {
    gatewayExecutor: executeGateway,
    gatewayLoader: loadGateway,
    onActionDebugEvent: activity,
    onLifecycleError: lifecycleError,
  });
  const current = React.useRef(runtime);
  current.current = runtime;
  const root = React.useRef<HTMLDivElement | null>(null);
  const onRootReady = React.useCallback(
    (element: HTMLDivElement | null) => {
      root.current = element;
      ready(current.current, element);
    },
    [ready],
  );
  React.useLayoutEffect(() => {
    if (root.current) ready(runtime, root.current);
  }, [runtime, ready]);
  const body = React.useMemo(
    () => compileSchema(schema.body, resolver) as CompiledNode | CompiledNode[],
    [schema],
  );
  return (
    <ShenbiPage
      schema={schema}
      fileId={nativeFileId}
      resolver={resolver}
      runtime={runtime}
      compiledBody={body}
      gatewayExecutor={executeGateway}
      gatewayLoader={loadGateway}
      onRootReady={onRootReady}
    />
  );
}

/** Called only by an explicit test run. Opening/editing a page never mounts this runtime. */
export async function runMountedPageTestCase(
  context: PluginContext,
  testCase: TestCaseDraft,
  options: MountedPageRunOptions,
): Promise<TestRunResult> {
  const startedAt = Date.now();
  const backend = getPluginBackendAccess(context);
  let generation: string | undefined;
  try {
    generation = backend.captureProjectGeneration();
  } catch {
    /* Missing native epoch preserves ordinary UI execution only. */
  }
  const filesystem = getPluginStorageAccess(context).filesystem;
  const source = await filesystem?.readFile(options.targetFileId);
  if (!record(source) || (!record(source.body) && !Array.isArray(source.body)))
    throw new Error(i18n.t('errors.pageRuntimeUnavailable', { ns: 'pluginTestCenter' }));
  // The actual selected VFS source is immutable during this invocation; case snapshots are not runners.
  const schema = structuredClone(source) as unknown as PageSchema;
  const sourceFingerprint = await savedTestArtifactFingerprint(schema, {});
  const limitationCodes = runtimeLimitations(schema);
  if (resolvePageSchemaSurface(schema, options.targetFileType) === 'mobile')
    limitationCodes.push('mobile-runtime-resolver-unavailable');
  if (options.signal?.aborted) limitationCodes.push('page-run-cancelled');
  if (testCase.content.kind === 'page' && testCase.content.mockApiRoutes?.length)
    limitationCodes.push('mock-routes-cannot-provide-runtime-proof');
  const files = filesystem?.listTree ? allFiles(await filesystem.listTree()) : [];
  const owners = files.filter(
    (node) =>
      node.type === 'file' &&
      node.fileType === options.targetFileType &&
      (node.id === options.targetFileId || node.remoteId === options.targetFileId),
  );
  const nativeFileId = owners.length === 1 && owners[0]!.remoteId ? owners[0]!.remoteId : undefined;
  const executedTargetFileIds: string[] = [];
  let mounted = false;
  let result: TestRunResult | undefined;
  const observation = () => ({
    origin: 'platform-host' as const,
    applicationId: options.applicationId,
    nodeId: options.targetFileId,
    ...(nativeFileId ? { nativeFileId } : {}),
    fileType: options.targetFileType,
    sourceFingerprint,
    mounted,
    sourceBindingVerified: false as const,
    startedAt,
    completedAt: Date.now(),
    executedTargetFileIds: [...new Set(executedTargetFileIds)],
    limitationCodes: [...new Set(limitationCodes)],
  });
  if (limitationCodes.length) {
    result = await runPageTestCase(testCase);
    return {
      ...result,
      status: 'failed',
      error: 'page-runtime-unavailable',
      logs: [
        ...result.logs,
        {
          level: 'error',
          message: i18n.t('errors.pageRuntimeUnavailable', { ns: 'pluginTestCenter' }),
          timestamp: new Date().toISOString(),
        },
      ],
      pageRuntime: observation(),
    };
  }
  if (!nativeFileId) limitationCodes.push('native-page-owner-unavailable');
  if (!generation || backend.applicationId !== options.applicationId)
    limitationCodes.push('native-page-generation-unavailable');
  // Fresh native saved-source matching is checked by the shared acceptance service, never assumed here.
  limitationCodes.push('mounted-source-binding-unverified');
  const pending = new Set<string>();
  const requestLogs: TestRunResult['requestLogs'] = [];
  const gatewayFingerprints: Record<string, string> = {};
  let runtime: PageRuntime | undefined;
  let runtimeRoot: HTMLElement | null = null;
  let active = true;
  const engineContainer = document.createElement('div');
  engineContainer.className = 'test-center-mounted-page';
  options.root.append(engineContainer);
  const reactRoot = createRoot(engineContainer);
  const children = [...options.root.children].filter(
    (element) => element !== engineContainer,
  ) as HTMLElement[];
  const previousHidden = children.map((element) => element.hidden);
  children.forEach((element) => {
    element.hidden = true;
  });
  const activity = (event: RuntimeActionDebugEvent) => {
    const key = `${event.executionId}:${event.actionPath}`;
    if (event.phase === 'before') pending.add(key);
    if (event.phase === 'after' || event.phase === 'error') pending.delete(key);
    if (event.phase === 'error') limitationCodes.push('engine-action-failed');
  };
  const ready = (current: PageRuntime, root: HTMLDivElement | null) => {
    runtime = current;
    runtimeRoot = root;
    if (root && !mounted) {
      mounted = true;
      if (nativeFileId) executedTargetFileIds.push(nativeFileId);
    }
  };
  const executeGateway: GatewayExecutor = async (fileId, request) => {
    if (!active || options.signal?.aborted) {
      limitationCodes.push('page-run-cancelled');
      throw new Error('page-run-cancelled');
    }
    if (!filesystem?.executeFile) {
      limitationCodes.push('native-gateway-executor-unavailable');
      throw new Error('native-gateway-executor-unavailable');
    }
    const entry: TestRunResult['requestLogs'][number] = {
      method: request.method,
      path: request.path,
      request: {
        gatewayFileId: fileId,
        method: request.method,
        path: request.path,
        query: request.query,
        body: request.body,
        payload: request.body,
      },
    };
    requestLogs.push(entry);
    const beganAt = Date.now();
    try {
      const nativeResult = await filesystem.executeFile(
        fileId,
        request as unknown as Record<string, unknown>,
        { mode: 'debug' },
      );
      entry.status = nativeResult.status;
      entry.response = nativeResult.data;
      entry.duration = Date.now() - beganAt;
      const native = nativeResult.nativeExecution;
      const targets = files.filter(
        (node) =>
          node.type === 'file' &&
          node.fileType === 'api' &&
          (node.id === fileId || node.remoteId === fileId),
      );
      const expectedNativeId = targets.length === 1 ? targets[0]?.remoteId : undefined;
      if (
        native?.applicationId === options.applicationId &&
        native.executor === 'gateway-draft' &&
        expectedNativeId &&
        native.fileId === expectedNativeId
      ) {
        executedTargetFileIds.push(native.fileId);
        if (native.outcome !== 'completed') limitationCodes.push('native-gateway-outcome-unknown');
      } else limitationCodes.push('native-gateway-provenance-unavailable');
      return nativeResult;
    } catch (error) {
      limitationCodes.push('native-gateway-outcome-unknown');
      throw error;
    }
  };
  const loadGateway = async (fileId: string) => {
    const candidates = files.filter(
      (node) =>
        node.type === 'file' &&
        node.fileType === 'api' &&
        (node.id === fileId || node.remoteId === fileId),
    );
    const nativeOwner = candidates.length === 1 ? candidates[0]?.remoteId : undefined;
    if (!nativeOwner) limitationCodes.push('native-gateway-owner-unavailable');
    if (candidates.length > 1) {
      limitationCodes.push('native-gateway-definition-unavailable');
      throw new Error('native-gateway-definition-unavailable');
    }
    let document: unknown;
    try {
      document = await filesystem?.readFile(candidates[0]?.id ?? fileId);
    } catch (error) {
      limitationCodes.push('native-gateway-definition-unavailable');
      throw error;
    }
    if (
      !record(document) ||
      !validateGatewayApiStaticDocument(document, { checks: ['graph'] }).ok
    ) {
      limitationCodes.push('native-gateway-definition-unavailable');
      throw new Error('native-gateway-definition-unavailable');
    }
    if (nativeOwner) {
      const actualDigest = await savedTestArtifactFingerprint(document, {});
      if (gatewayFingerprints[nativeOwner] && gatewayFingerprints[nativeOwner] !== actualDigest)
        limitationCodes.push('gateway-definition-changed-during-run');
      gatewayFingerprints[nativeOwner] = actualDigest;
    }
    return structuredClone(document);
  };
  const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
  const settle = async () => {
    const deadline = Date.now() + 10_000;
    // Two host turns also include chained actions and React's committed state, not guessed responses.
    let quiet = 0;
    while (quiet < 2) {
      await tick();
      if (options.signal?.aborted) {
        limitationCodes.push('page-run-cancelled');
        throw new Error('page-run-cancelled');
      }
      if (Date.now() > deadline) {
        limitationCodes.push('engine-settle-timeout');
        throw new Error('engine-settle-timeout');
      }
      quiet = pending.size ? 0 : quiet + 1;
    }
  };
  try {
    flushSync(() =>
      reactRoot.render(
        <RuntimeSurface
          schema={schema}
          nativeFileId={nativeFileId}
          executeGateway={executeGateway}
          loadGateway={loadGateway}
          ready={ready}
          activity={activity}
          lifecycleError={() => {
            limitationCodes.push('engine-lifecycle-failed');
          }}
        />,
      ),
    );
    await settle();
    result = await runPageTestCase(testCase, {
      root: runtimeRoot ?? undefined,
      requestLogs,
      readState: () => runtime?.state ?? {},
      settle,
    });
  } catch (error) {
    result = {
      ...(result ?? (await runPageTestCase(testCase))),
      status: 'failed',
      error: error instanceof Error ? error.message : 'page-runtime-failed',
      requestLogs,
    };
  } finally {
    flushSync(() => reactRoot.unmount());
    try {
      await settle();
    } catch {
      /* No replay after cancellation, timeout or uncertain transport. */
    }
    active = false;
    engineContainer.remove();
    children.forEach((element, index) => {
      element.hidden = previousHidden[index]!;
    });
  }
  if (limitationCodes.some((code) => /failed|unknown|cancelled|timeout/.test(code)))
    result = { ...result!, status: 'failed', error: result!.error ?? 'page-runtime-incomplete' };
  // A cancelled native request may settle later. Preserve this observation without mutating a saved result.
  const finalResult = {
    ...result!,
    requestLogs: result!.requestLogs.map((entry) => ({ ...entry })),
    pageRuntime: observation(),
  };
  if (
    generation &&
    nativeFileId &&
    mounted &&
    !limitationCodes.some((code) => code !== 'mounted-source-binding-unverified')
  ) {
    let afterGeneration: string | undefined;
    try {
      afterGeneration = backend.captureProjectGeneration();
    } catch {
      /* no new evidence */
    }
    if (afterGeneration === generation && backend.applicationId === options.applicationId)
      pageHostCapture.observe(finalResult, {
        applicationId: options.applicationId,
        generation,
        nativeFileId,
        fileType: options.targetFileType,
        sourceFingerprint,
        definitionFingerprint: await savedTestCaseDefinitionFingerprint(testCase),
        gatewayFingerprints: { ...gatewayFingerprints },
        runId: options.runId ?? 0,
        startedAt,
        completedAt: finalResult.pageRuntime.completedAt,
      });
  }
  return finalResult;
}
