import type { LocodeArtifactService } from './artifactService.js';
import type { LocodeArtifactInput, LocodeFileOperation, LocodeMenuOperation } from './types.js';
import {
  LOCODE_ARTIFACT_COMMIT_TOOL_NAME,
  LOCODE_ARTIFACT_STAGE_TOOL_NAME,
  LOCODE_ARTIFACT_VALIDATE_TOOL_NAME,
  LOCODE_CONTEXT_GET_TOOL_NAME,
  LOCODE_FILE_OPERATION_COMMIT_TOOL_NAME,
  LOCODE_FILE_OPERATION_STAGE_TOOL_NAME,
  LOCODE_FILE_OPERATION_VALIDATE_TOOL_NAME,
  LOCODE_FILE_READ_TOOL_NAME,
  LOCODE_FILE_TREE_LIST_TOOL_NAME,
  LOCODE_MENU_COMMIT_TOOL_NAME,
  LOCODE_MENU_LIST_TOOL_NAME,
  LOCODE_MENU_STAGE_TOOL_NAME,
  LOCODE_MENU_VALIDATE_TOOL_NAME,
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
  if (name === LOCODE_MENU_LIST_TOOL_NAME) return await service.listMenus();
  if (name === LOCODE_MENU_VALIDATE_TOOL_NAME) {
    return await service.validateMenuOperations(readMenuOperations(input));
  }
  if (name === LOCODE_MENU_STAGE_TOOL_NAME) {
    return await service.stageMenuOperations(readMenuOperations(input));
  }
  if (name === LOCODE_MENU_COMMIT_TOOL_NAME) {
    const parsed = isRecord(input) ? input : {};
    if (typeof parsed.stageId !== 'string' || !parsed.stageId.trim()) {
      throw new Error('stageId is required.');
    }
    return await service.commitMenuStage(parsed.stageId.trim());
  }
  if (name === LOCODE_FILE_TREE_LIST_TOOL_NAME) return await service.listFileTree();
  if (name === LOCODE_FILE_OPERATION_VALIDATE_TOOL_NAME) {
    return await service.validateFileOperations(readFileOperations(input));
  }
  if (name === LOCODE_FILE_OPERATION_STAGE_TOOL_NAME) {
    return await service.stageFileOperations(readFileOperations(input));
  }
  if (name === LOCODE_FILE_OPERATION_COMMIT_TOOL_NAME) {
    const parsed = isRecord(input) ? input : {};
    if (typeof parsed.stageId !== 'string' || !parsed.stageId.trim()) {
      throw new Error('stageId is required.');
    }
    return await service.commitFileOperationStage(parsed.stageId.trim());
  }
  throw new Error(`Unknown Locode tool: ${name}`);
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

function readMenuOperations(input: unknown): LocodeMenuOperation[] {
  const parsed = isRecord(input) ? input : {};
  if (!Array.isArray(parsed.operations)) return [];
  return parsed.operations.filter(isRecord).map((operation) => ({
    action:
      typeof operation.action === 'string'
        ? (operation.action as LocodeMenuOperation['action'])
        : ('' as LocodeMenuOperation['action']),
    ...(typeof operation.moduleId === 'string' ? { moduleId: operation.moduleId } : {}),
    ...(typeof operation.moduleName === 'string' ? { moduleName: operation.moduleName } : {}),
    ...(typeof operation.parentId === 'string' || operation.parentId === null
      ? { parentId: operation.parentId }
      : {}),
    ...(typeof operation.pageCode === 'string' ? { pageCode: operation.pageCode } : {}),
    ...(typeof operation.orderInd === 'number' ? { orderInd: operation.orderInd } : {}),
    ...(typeof operation.iconUri === 'string' ? { iconUri: operation.iconUri } : {}),
    ...(typeof operation.visible === 'boolean' ? { visible: operation.visible } : {}),
    ...(typeof operation.index === 'number' ? { index: operation.index } : {}),
    ...(Array.isArray(operation.orderedModuleIds)
      ? {
          orderedModuleIds: operation.orderedModuleIds.filter(
            (moduleId): moduleId is string => typeof moduleId === 'string',
          ),
        }
      : {}),
  }));
}

function readFileOperations(input: unknown): LocodeFileOperation[] {
  const parsed = isRecord(input) ? input : {};
  if (!Array.isArray(parsed.operations)) return [];
  return parsed.operations.filter(isRecord).map((operation) => ({
    action:
      typeof operation.action === 'string'
        ? (operation.action as LocodeFileOperation['action'])
        : ('' as LocodeFileOperation['action']),
    ...(typeof operation.nodeId === 'string' ? { nodeId: operation.nodeId } : {}),
    ...(typeof operation.path === 'string' ? { path: operation.path } : {}),
    ...(typeof operation.newName === 'string' ? { newName: operation.newName } : {}),
    ...(typeof operation.targetParentId === 'string' || operation.targetParentId === null
      ? { targetParentId: operation.targetParentId }
      : {}),
    ...(typeof operation.targetParentPath === 'string'
      ? { targetParentPath: operation.targetParentPath }
      : {}),
    ...(typeof operation.afterNodeId === 'string' || operation.afterNodeId === null
      ? { afterNodeId: operation.afterNodeId }
      : {}),
  }));
}
