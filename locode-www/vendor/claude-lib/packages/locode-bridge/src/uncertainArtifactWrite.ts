import type { StorageAdapter } from '@local/claude-code-agent-core/browser';
import type { LocodeArtifactService } from '@local/claude-code-agent-locode-mcp/browser';

type Owner = { applicationId: string; topUnit: string; userCode: string };

/** Read only the retained reference to an already dispatched write; never schedule plan work. */
export async function readUncertainArtifactWrite(options: {
  storage: Pick<StorageAdapter, 'readAgentMetadata'>;
  service: Pick<LocodeArtifactService, 'readArtifactStageDispatchState' | 'readStagedWriteTargets'>;
  sessionId: string;
  engineId: string;
  owner: Owner;
}): Promise<{ fileId: string; stageId: string } | undefined> {
  const saved = await options.storage.readAgentMetadata('locode-plan-binding-' + options.sessionId);
  if (!saved || saved.version !== 1 || saved.detached || !isRecord(saved.binding)) return;
  const binding = saved.binding;
  const owner = binding.owner;
  if (
    binding.engineId !== options.engineId ||
    !isRecord(owner) ||
    !Object.entries(options.owner).every(([key, value]) => owner[key] === value) ||
    !isRecord(binding.pendingPlanSync) ||
    typeof binding.pendingPlanSync.stageId !== 'string' ||
    !binding.pendingPlanSync.stageId
  )
    return;
  const stageId = binding.pendingPlanSync.stageId;
  if ((await options.service.readArtifactStageDispatchState(stageId)) !== 'uncertain') return;
  const targets = await options.service.readStagedWriteTargets(stageId);
  if (targets.fileIds.length !== 1 || !targets.fileIds[0])
    throw new Error('The original uncertain artifact target is unavailable; retain its operation.');
  return { fileId: targets.fileIds[0], stageId };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
