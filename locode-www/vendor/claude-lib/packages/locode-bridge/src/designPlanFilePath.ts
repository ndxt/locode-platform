import type { WebSessionRecord } from '@local/claude-code-agent-web';
import type { LocodeRuntimeHost } from './runtimeHost.js';

export const LOCODE_AGENT_PLAN_FILE_PATH_METADATA_KEY = 'locodeAgentPlanFilePath';

/** Keep the tool's resolved path internal and persist the actual file reference in Locode metadata. */
export async function prepareLocodeDesignPlanFilePath(
  host: Pick<LocodeRuntimeHost, 'session' | 'workspace' | 'db'>,
  targetPath: string,
  record: Pick<WebSessionRecord, 'metadata'> | undefined,
  signal?: AbortSignal,
): Promise<string> {
  signal?.throwIfAborted();
  const session = host.session;
  const resolvedPath = await session.updatePlanFilePath(targetPath);
  signal?.throwIfAborted();
  const path = host.workspace.toProjectRelativePath(resolvedPath);
  host.workspace.setPlanDocumentPath(resolvedPath);
  session.enterPlanMode();
  if (record?.metadata?.[LOCODE_AGENT_PLAN_FILE_PATH_METADATA_KEY] !== path) {
    signal?.throwIfAborted();
    await host.db.updateSessionInfo(session.id, {
      updatedAt: new Date().toISOString(),
      metadata: { [LOCODE_AGENT_PLAN_FILE_PATH_METADATA_KEY]: path },
    });
  }
  return path;
}
