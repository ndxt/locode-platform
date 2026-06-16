import type { LocodeArtifactService } from './artifactService.js';
import type { LocodeArtifactInput } from './types.js';
import {
  LOCODE_ARTIFACT_COMMIT_TOOL_NAME,
  LOCODE_ARTIFACT_STAGE_TOOL_NAME,
  LOCODE_ARTIFACT_VALIDATE_TOOL_NAME,
  LOCODE_CONTEXT_GET_TOOL_NAME,
  LOCODE_FILE_READ_TOOL_NAME,
} from './toolDefinitions.js';
import { isRecord } from './utils.js';

export async function executeLocodeArtifactTool(
  service: LocodeArtifactService,
  name: string,
  input: unknown,
): Promise<unknown> {
  if (name === LOCODE_CONTEXT_GET_TOOL_NAME) return await service.getContext();
  if (name === LOCODE_FILE_READ_TOOL_NAME) {
    const parsed = isRecord(input) ? input : {};
    return await service.readFile({
      fileId: typeof parsed.fileId === 'string' ? parsed.fileId : undefined,
      path: typeof parsed.path === 'string' ? parsed.path : undefined,
      fileType: isArtifactType(parsed.fileType) ? parsed.fileType : undefined,
    });
  }
  if (name === LOCODE_ARTIFACT_VALIDATE_TOOL_NAME) {
    return service.validateArtifacts(readArtifacts(input));
  }
  if (name === LOCODE_ARTIFACT_STAGE_TOOL_NAME) {
    return await service.stageArtifacts(readArtifacts(input));
  }
  if (name === LOCODE_ARTIFACT_COMMIT_TOOL_NAME) {
    const parsed = isRecord(input) ? input : {};
    if (typeof parsed.stageId !== 'string' || !parsed.stageId.trim()) {
      throw new Error('stageId is required.');
    }
    return await service.commitStage(parsed.stageId.trim());
  }
  throw new Error(`Unknown Locode artifact tool: ${name}`);
}

function readArtifacts(input: unknown): LocodeArtifactInput[] {
  const parsed = isRecord(input) ? input : {};
  if (!Array.isArray(parsed.artifacts)) return [];
  return parsed.artifacts.filter(isRecord).map((artifact) => ({
    fileType: isArtifactType(artifact.fileType) ? artifact.fileType : ('page' as const),
    content: isRecord(artifact.content) ? artifact.content : {},
    ...(typeof artifact.fileId === 'string' ? { fileId: artifact.fileId } : {}),
    ...(typeof artifact.name === 'string' ? { name: artifact.name } : {}),
    ...(typeof artifact.moduleId === 'string' ? { moduleId: artifact.moduleId } : {}),
    ...(typeof artifact.path === 'string' ? { path: artifact.path } : {}),
  }));
}

function isArtifactType(value: unknown): value is LocodeArtifactInput['fileType'] {
  return value === 'page' || value === 'mobile' || value === 'api' || value === 'flow';
}
