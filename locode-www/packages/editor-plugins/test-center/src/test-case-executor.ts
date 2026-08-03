import { getPluginStorageAccess, type PluginContext } from '@shenbi/editor-plugin-api';
import { runApiTestCase } from './api-runner';
import { runApiStaticTestCase } from './api-static-runner';
import { runPageTestCase } from './page-runner';
import { runPageStaticTestCase } from './page-static-runner';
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
}

export async function executeTestCase({
  context,
  testCase,
  previewRoot,
}: ExecuteTestCaseOptions): Promise<TestRunResult> {
  const storage = getPluginStorageAccess(context);
  if (isApiTestCaseContent(testCase.content)) {
    return runApiTestCase(testCase, {
      remoteExecutor: storage.filesystem?.executeFile
        ? { executeFile: storage.filesystem.executeFile }
        : undefined,
    });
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
  return runPageTestCase(testCase, {
    root: previewRoot,
  });
}
