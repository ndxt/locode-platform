import type {
  DatabaseResourceBatchBindFailure,
  DatabaseResourceDraftOpenResult,
  DatabaseResourceSummary,
} from '../types';

export interface DatabaseResourceReferenceBatchCommandAccess {
  execute: (command: string, payload?: unknown) => unknown;
}

export interface DatabaseResourceReferenceBatchExecutionResult {
  successes: DatabaseResourceDraftOpenResult[];
  failures: DatabaseResourceBatchBindFailure[];
}

export interface DatabaseResourceReferenceBatchProgress {
  resource: DatabaseResourceSummary;
  status: 'binding' | 'success' | 'failure';
  message?: string;
}

export interface DatabaseResourceReferenceBatchExecutionOptions {
  onProgress?: (progress: DatabaseResourceReferenceBatchProgress) => void;
}

function getBatchBindFailureMessage(error: unknown): string {
  return error instanceof Error && error.message ? error.message : '数据库资源引用失败。';
}

export async function bindDatabaseResourcesSequentially(
  commandAccess: DatabaseResourceReferenceBatchCommandAccess,
  resources: readonly DatabaseResourceSummary[],
  options: DatabaseResourceReferenceBatchExecutionOptions = {},
): Promise<DatabaseResourceReferenceBatchExecutionResult> {
  const successes: DatabaseResourceDraftOpenResult[] = [];
  const failures: DatabaseResourceBatchBindFailure[] = [];

  for (const resource of resources) {
    options.onProgress?.({
      resource,
      status: 'binding',
    });

    try {
      const result = (await commandAccess.execute('locode.database.bindResource', {
        resource,
        openTab: false,
      })) as DatabaseResourceDraftOpenResult | undefined;

      if (!result) {
        const failure = {
          resource,
          message: '数据库资源引用失败。',
        };
        failures.push(failure);
        options.onProgress?.({
          resource,
          status: 'failure',
          message: failure.message,
        });
        continue;
      }

      successes.push(result);
      options.onProgress?.({
        resource,
        status: 'success',
      });
    } catch (error) {
      const failure = {
        resource,
        message: getBatchBindFailureMessage(error),
      };
      failures.push(failure);
      options.onProgress?.({
        resource,
        status: 'failure',
        message: failure.message,
      });
    }
  }

  return {
    successes,
    failures,
  };
}
