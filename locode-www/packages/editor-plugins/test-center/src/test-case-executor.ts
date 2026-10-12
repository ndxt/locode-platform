import { getPluginStorageAccess, type PluginContext } from '@shenbi/editor-plugin-api';
import {
  captureBusinessProgressRuntimeCase,
  type BusinessProgressRuntimeCase,
} from '@local/claude-code-agent-core/browser';
import { runApiTestCase } from './api-runner';
import { runApiStaticTestCase } from './api-static-runner';
import { runPageTestCase } from './page-runner';
import { runMountedPageTestCase, type MountedPageRunOptions } from './mounted-page-runner';
import { runPageStaticTestCase } from './page-static-runner';
import { pageHostCapture } from './page-host-capture';
import type { TestCaseDraft, TestRunResult } from './types';
import {
  isApiStaticTestCaseContent,
  isApiTestCaseContent,
  isPageStaticTestCaseContent,
} from './types';

export interface ExecuteTestCaseOptions {
  context: PluginContext;
  testCase: TestCaseDraft;
  previewRoot?: HTMLElement | undefined;
  /** Explicit host run only; metadata in the case never chooses the mounted source. */
  pageRuntime?: Omit<MountedPageRunOptions, 'root'> | undefined;
  capture?:
    | {
        applicationId: string;
        targetFileId: string;
        targetFileType: 'api' | 'page' | 'mobile';
        runId: number;
        record(receipt: BusinessProgressRuntimeCase): void;
      }
    | undefined;
}

export async function executeTestCase({
  context,
  testCase,
  previewRoot,
  pageRuntime,
  capture,
}: ExecuteTestCaseOptions): Promise<TestRunResult> {
  const storage = getPluginStorageAccess(context);
  const startedAt = Date.now();
  const executedTargetFileIds: string[] = [];
  let nativeTarget = capture?.targetFileId ?? '';
  let outcome: BusinessProgressRuntimeCase['outcome'] = 'completed';
  const finish = (result: TestRunResult, executor: BusinessProgressRuntimeCase['executor']) => {
    const receipt =
      capture &&
      captureBusinessProgressRuntimeCase({
        definition: testCase,
        applicationId: capture.applicationId,
        targetFileId: nativeTarget,
        targetFileType: capture.targetFileType,
        runId: capture.runId,
        startedAt,
        completedAt: Date.now(),
        executor,
        outcome,
        executedTargetFileIds,
        result,
      });
    if (receipt) capture!.record(pageHostCapture.capture(result, receipt));
    return result;
  };
  if (isApiTestCaseContent(testCase.content)) {
    const remote =
      !!testCase.content.steps?.length || testCase.content.executionMode === 'remoteDebug';
    const result = await runApiTestCase(testCase, {
      remoteExecutor: storage.filesystem?.executeFile
        ? {
            executeFile: async (fileId, request, options) => {
              try {
                const result = await storage.filesystem!.executeFile!(fileId, request, options);
                const native = result.nativeExecution;
                if (
                  native &&
                  native.applicationId === capture?.applicationId &&
                  native.executor === 'gateway-draft'
                ) {
                  executedTargetFileIds.push(native.fileId);
                  if (fileId === capture.targetFileId) nativeTarget = native.fileId;
                  if (native.outcome === 'unknown') outcome = 'unknown';
                } else outcome = 'unavailable';
                return result;
              } catch (error) {
                outcome = 'unknown';
                throw error;
              }
            },
          }
        : undefined,
    });
    if (remote && !storage.filesystem?.executeFile) outcome = 'unavailable';
    return finish(result, remote ? 'api-remote' : 'api-sandbox');
  }
  if (isApiStaticTestCaseContent(testCase.content)) {
    return runApiStaticTestCase(testCase, {
      loadApiDocument: async (fileId) => storage.filesystem?.readFile?.(fileId),
    });
  }
  if (isPageStaticTestCaseContent(testCase.content)) {
    return runPageStaticTestCase(testCase, {
      loadPageDocument: async (fileId) => storage.filesystem?.readFile?.(fileId),
    });
  }
  if (pageRuntime && previewRoot) {
    const result = await runMountedPageTestCase(context, testCase, {
      ...pageRuntime,
      runId: capture?.runId ?? pageRuntime.runId,
      root: previewRoot,
    });
    const observation = result.pageRuntime;
    if (observation?.nativeFileId) nativeTarget = observation.nativeFileId;
    executedTargetFileIds.push(...(observation?.executedTargetFileIds ?? []));
    // Only the private current host observation can become a completed page receipt below.
    outcome = observation?.limitationCodes.some((code) => code.includes('unknown')) ? 'unknown' : 'completed';
    return finish(result, observation?.mounted ? 'page-host' : 'static');
  }
  const result = await runPageTestCase(testCase, {
    root: previewRoot,
  });
  // This view mounts SchemaPreview's local renderNode surface, not the application engine.
  return finish(result, 'static');
}
