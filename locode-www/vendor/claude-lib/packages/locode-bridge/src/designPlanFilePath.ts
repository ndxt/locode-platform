import type { WebSessionRecord } from '@local/claude-code-agent-web';
import type { LocodeRuntimeHost } from './runtimeHost.js';

export const LOCODE_AGENT_PLAN_FILE_PATH_METADATA_KEY = 'locodeAgentPlanFilePath';

/** Keep the tool's resolved path internal and persist the actual file reference in Locode metadata. */
export async function prepareLocodeDesignPlanFilePath(
  host: Pick<LocodeRuntimeHost, 'session' | 'workspace' | 'db'>,
  targetPath: string,
  record: Pick<WebSessionRecord, 'metadata'> | undefined,
): Promise<string> {
  const session = host.session;
  const resolvedPath = await session.updatePlanFilePath(targetPath);
  const path = host.workspace.toProjectRelativePath(resolvedPath);
  host.workspace.setPlanDocumentPath(resolvedPath);
  session.enterPlanMode();
  if (record?.metadata?.[LOCODE_AGENT_PLAN_FILE_PATH_METADATA_KEY] !== path) {
    await host.db.sessions.update(session.id, {
      updatedAt: new Date().toISOString(),
      metadata: { ...record?.metadata, [LOCODE_AGENT_PLAN_FILE_PATH_METADATA_KEY]: path },
    });
  }
  return path;
}
