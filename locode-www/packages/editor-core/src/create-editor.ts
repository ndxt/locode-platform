import {
  createEditorCoreDisplayError,
  copyEditorCoreDisplayMessage,
  getEditorCoreDisplayMessage,
  withEditorCoreDisplayMessage,
} from './i18n';
import {
  createEmptyTableDesignContent,
  createRootContainerPageSchema,
  type PageSchema,
  type SchemaNode,
} from '@shenbi/schema';
import { i18n } from '@shenbi/i18n/core';
import { CommandManager } from './command';
import { DocumentSessionManager } from './document-session';
import {
  createFileSaveConflict,
  getFileSaveAction,
  isFileSaveConflict,
  sameFileContent as sameContent,
} from './file-save';
import { EditorState } from './editor-state';
import { EventBus } from './event-bus';
import { History } from './history';
import type { EditorEventMap, EditorStateSnapshot } from './types';
import {
  MemoryFileStorageAdapter,
  isPageSchemaDocType,
  isMarkdownDocType,
  isDocType,
  type FileContent,
  type FileStorageAdapter,
  type DocType,
} from './adapters/file-storage';
import type {
  DeleteNodesResult,
  RecycleFileTarget,
  RecycleDocType,
  RemoteFileRecoveryRequest,
  SharedFileTreeSyncMode,
  VirtualFileSystemAdapter,
} from './adapters/virtual-fs';
import {
  createWorkbenchTabId,
  isFileTabState,
  isFileTabUnavailable,
  isWorkbenchTabState,
  TabManager,
  type TabState,
  type TabStatePatch,
} from './tab-manager';
import {
  appendSchemaNode,
  insertSchemaNodeAt,
  moveSchemaNode,
  normalizePageSchemaNodeIds,
  patchSchemaNodeColumns,
  patchSchemaNodeChildren,
  patchSchemaNodeEventMeta,
  patchSchemaNodeEvents,
  patchSchemaNodeLogic,
  patchSchemaNodeProps,
  removeSchemaNode,
  patchSchemaNodeStyle,
} from './schema-editor';

export interface CreateEditorOptions {
  initialSchema?: PageSchema;
  historyMaxSize?: number;
  fileStorage?: FileStorageAdapter;
  vfs?: VirtualFileSystemAdapter;
  tabManager?: TabManager;
  projectId?: string;
  /** UI hosts may yield a paint before hydrating a newly opened file. */
  beforeFileLoad?: (() => Promise<void>) | undefined;
}

export interface EditorInstance {
  state: EditorState;
  history: History<EditorStateSnapshot>;
  commands: CommandManager;
  eventBus: EventBus<EditorEventMap>;
  tabManager?: TabManager | undefined;
  sessions: DocumentSessionManager;
  destroy(): void;
}

function createEmptySchema(): PageSchema {
  return createRootContainerPageSchema({ id: 'page', name: 'page' });
}

function createDefaultPageFileContent(docType: DocType, name: string): PageSchema {
  const schema = createRootContainerPageSchema({ id: 'page', name });
  if (docType === 'mobile') {
    return {
      ...schema,
      surface: 'mobile',
      viewport: {
        mode: 'fixed',
        width: 375,
        height: 667,
      },
    };
  }
  return schema;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

const RECYCLE_DOC_TYPES = new Set<RecycleDocType>([
  'page',
  'mobile',
  'react-page',
  'api',
  'flow',
  'requirement',
  'tableDesign',
  'ontology',
  'ontoCandidate',
  'plan',
]);

function isRecycleDocType(value: unknown): value is RecycleDocType {
  return typeof value === 'string' && RECYCLE_DOC_TYPES.has(value as RecycleDocType);
}

function readRecycleTargets(args: unknown, commandId: string): RecycleFileTarget[] {
  if (!isRecord(args) || !Array.isArray(args.targets)) {
    throw new Error(`${commandId} expects args: { targets }`);
  }
  return args.targets.map((target) => {
    if (!isRecord(target) || typeof target.id !== 'string' || !isRecycleDocType(target.docType)) {
      throw new Error(`${commandId} expects targets: { id, docType }[]`);
    }
    return {
      id: target.id,
      docType: target.docType,
    };
  });
}

function readSharedFileTreeSyncMode(args: unknown): SharedFileTreeSyncMode {
  if (!isRecord(args) || typeof args.mode !== 'string') {
    throw new Error('fs.syncSharedFileTree expects args: { mode }');
  }
  if (args.mode !== 'merge' && args.mode !== 'pullManifest' && args.mode !== 'pushLocal') {
    throw new Error('fs.syncSharedFileTree expects mode: merge | pullManifest | pushLocal');
  }
  return args.mode;
}

function readRemoteFileRecoveryRequest(
  args: unknown,
  projectId: string,
): RemoteFileRecoveryRequest {
  const nonEmptyString = (value: unknown): value is string =>
    typeof value === 'string' && value.trim().length > 0;
  if (
    !isRecord(args) ||
    !nonEmptyString(args.previewRevision) ||
    !nonEmptyString(args.idempotencyKey) ||
    (args.expectedGeneration !== undefined && !nonEmptyString(args.expectedGeneration)) ||
    (args.parentId !== null && !nonEmptyString(args.parentId)) ||
    !Array.isArray(args.targets) ||
    args.targets.length === 0
  ) {
    throw new Error(
      'fs.recoverRemoteFiles expects previewRevision, idempotencyKey, parentId and targets',
    );
  }
  if (args.projectId !== undefined && args.projectId !== projectId) {
    throw createEditorCoreDisplayError(
      'File recovery workspace has changed; inspect the current workspace again',
      'recovery.workspaceChanged',
      {},
    );
  }
  const identities = new Set<string>();
  const targets = args.targets.map((target) => {
    if (
      !isRecord(target) ||
      !nonEmptyString(target.identity) ||
      !nonEmptyString(target.fingerprint) ||
      identities.has(target.identity)
    ) {
      throw new Error('fs.recoverRemoteFiles expects unique targets with identity and fingerprint');
    }
    identities.add(target.identity);
    return { identity: target.identity, fingerprint: target.fingerprint };
  });
  return {
    ...(args.scope === 'consistency' ? { scope: 'consistency' as const } : {}),
    previewRevision: args.previewRevision,
    ...(args.expectedGeneration !== undefined
      ? { expectedGeneration: args.expectedGeneration }
      : {}),
    idempotencyKey: args.idempotencyKey,
    parentId: args.parentId,
    targets,
  };
}

function isSchemaNode(value: unknown): boolean {
  return isRecord(value) && typeof value.component === 'string';
}

function assertSchemaObject(schema: unknown): asserts schema is PageSchema {
  if (!isRecord(schema)) {
    throw new Error('schema must be an object');
  }
}

function validateFileContent(docType: DocType, content: unknown): asserts content is FileContent {
  if (isMarkdownDocType(docType) || docType === 'react-page' || docType === 'react-page-module') {
    if (typeof content !== 'string') {
      throw new Error(`${docType} file content must be a string`);
    }
    return;
  }
  if (isPageSchemaDocType(docType)) {
    assertSchemaObject(content);
    return;
  }
  if (!isRecord(content)) {
    throw new Error(`${docType} file content must be an object`);
  }
}

function normalizePageFileContent(docType: DocType, content: FileContent): FileContent {
  if (!isPageSchemaDocType(docType)) {
    return content;
  }
  const schema = normalizePageSchemaNodeIds(content as PageSchema);
  return docType === 'mobile' && schema.surface !== 'mobile'
    ? { ...schema, surface: 'mobile' }
    : schema;
}

function extractSchemaFromArgs(args: unknown): PageSchema {
  if (!isRecord(args) || !('schema' in args)) {
    throw new Error('schema.replace expects args: { schema }');
  }
  const schema = args.schema;
  assertSchemaObject(schema);
  return normalizePageSchemaNodeIds(schema);
}

function extractRestoreArgs(args: unknown): { schema: PageSchema; isDirty?: boolean } {
  if (!isRecord(args) || !('schema' in args)) {
    throw new Error('schema.restore expects args: { schema, isDirty?: boolean }');
  }
  const schema = args.schema;
  assertSchemaObject(schema);
  const normalizedSchema = normalizePageSchemaNodeIds(schema);
  if (Object.prototype.hasOwnProperty.call(args, 'isDirty')) {
    if (typeof args.isDirty !== 'boolean') {
      throw new Error('schema.restore expects args: { schema, isDirty?: boolean }');
    }
    return { schema: normalizedSchema, isDirty: args.isDirty };
  }
  return { schema: normalizedSchema };
}

function extractEditorSnapshotArgs(args: unknown): EditorStateSnapshot {
  if (!isRecord(args) || !isRecord(args.snapshot)) {
    throw new Error('editor.restoreSnapshot expects args: { snapshot }');
  }
  const snapshot = args.snapshot;
  if (!('schema' in snapshot)) {
    throw new Error('editor.restoreSnapshot expects args: { snapshot }');
  }

  const schema = snapshot.schema;
  assertSchemaObject(schema);
  const normalizedSchema = normalizePageSchemaNodeIds(schema);

  if (snapshot.selectedNodeId !== undefined && typeof snapshot.selectedNodeId !== 'string') {
    throw new Error('editor.restoreSnapshot expects snapshot.selectedNodeId to be a string');
  }

  if (snapshot.currentFileId !== undefined && typeof snapshot.currentFileId !== 'string') {
    throw new Error('editor.restoreSnapshot expects snapshot.currentFileId to be a string');
  }

  if (typeof snapshot.isDirty !== 'boolean') {
    throw new Error('editor.restoreSnapshot expects snapshot.isDirty to be a boolean');
  }

  return {
    schema: normalizedSchema,
    ...(typeof snapshot.selectedNodeId === 'string'
      ? { selectedNodeId: snapshot.selectedNodeId }
      : {}),
    ...(typeof snapshot.currentFileId === 'string'
      ? { currentFileId: snapshot.currentFileId }
      : {}),
    isDirty: snapshot.isDirty,
    canUndo: false,
    canRedo: false,
  };
}

function extractFileIdFromArgs(args: unknown): string {
  if (!isRecord(args) || typeof args.fileId !== 'string' || args.fileId.trim().length === 0) {
    throw new Error('file command expects args: { fileId: string }');
  }
  return args.fileId.trim();
}

function extractTabOpenArgs(args: unknown): {
  fileId: string;
  activate: boolean;
  preview: boolean;
  replacePreviewFileId?: string | undefined;
} {
  if (!isRecord(args) || typeof args.fileId !== 'string' || args.fileId.trim().length === 0) {
    throw new Error(
      'tab.open expects args: { fileId: string, activate?: boolean, preview?: boolean, replacePreviewFileId?: string }',
    );
  }
  if (
    Object.prototype.hasOwnProperty.call(args, 'activate') &&
    typeof args.activate !== 'boolean'
  ) {
    throw new Error(
      'tab.open expects args: { fileId: string, activate?: boolean, preview?: boolean, replacePreviewFileId?: string }',
    );
  }
  if (Object.prototype.hasOwnProperty.call(args, 'preview') && typeof args.preview !== 'boolean') {
    throw new Error(
      'tab.open expects args: { fileId: string, activate?: boolean, preview?: boolean, replacePreviewFileId?: string }',
    );
  }
  if (
    Object.prototype.hasOwnProperty.call(args, 'replacePreviewFileId') &&
    (typeof args.replacePreviewFileId !== 'string' || args.replacePreviewFileId.trim().length === 0)
  ) {
    throw new Error(
      'tab.open expects args: { fileId: string, activate?: boolean, preview?: boolean, replacePreviewFileId?: string }',
    );
  }
  return {
    fileId: args.fileId.trim(),
    activate: typeof args.activate === 'boolean' ? args.activate : true,
    preview: typeof args.preview === 'boolean' ? args.preview : true,
    ...(typeof args.replacePreviewFileId === 'string'
      ? { replacePreviewFileId: args.replacePreviewFileId.trim() }
      : {}),
  };
}

function extractStreamingDocumentOpenArgs(args: unknown): {
  fileId: string;
  filePath: string;
  fileName: string;
  docType: DocType;
  content: FileContent;
  activate: boolean;
  preview: boolean;
  isGenerating: boolean;
  readOnlyReason?: string | undefined;
  generationUpdatedAt?: number;
} {
  if (
    !isRecord(args) ||
    typeof args.fileId !== 'string' ||
    args.fileId.trim().length === 0 ||
    typeof args.filePath !== 'string' ||
    args.filePath.trim().length === 0 ||
    typeof args.fileName !== 'string' ||
    args.fileName.trim().length === 0 ||
    typeof args.docType !== 'string' ||
    !('content' in args)
  ) {
    throw new Error(
      'tab.openStreamingDocument expects args: { fileId, filePath, fileName, docType, content }',
    );
  }
  const docType = args.docType as DocType;
  validateFileContent(docType, args.content);
  if (
    Object.prototype.hasOwnProperty.call(args, 'activate') &&
    typeof args.activate !== 'boolean'
  ) {
    throw new Error('tab.openStreamingDocument expects activate to be a boolean');
  }
  if (Object.prototype.hasOwnProperty.call(args, 'preview') && typeof args.preview !== 'boolean') {
    throw new Error('tab.openStreamingDocument expects preview to be a boolean');
  }
  if (
    Object.prototype.hasOwnProperty.call(args, 'isGenerating') &&
    typeof args.isGenerating !== 'boolean'
  ) {
    throw new Error('tab.openStreamingDocument expects isGenerating to be a boolean');
  }
  if (
    Object.prototype.hasOwnProperty.call(args, 'readOnlyReason') &&
    args.readOnlyReason !== undefined &&
    args.readOnlyReason !== null &&
    typeof args.readOnlyReason !== 'string'
  ) {
    throw new Error('tab.openStreamingDocument expects readOnlyReason to be a string');
  }
  if (
    Object.prototype.hasOwnProperty.call(args, 'generationUpdatedAt') &&
    !Number.isFinite(args.generationUpdatedAt)
  ) {
    throw new Error('tab.openStreamingDocument expects generationUpdatedAt to be a finite number');
  }
  return {
    fileId: args.fileId.trim(),
    filePath: args.filePath.trim(),
    fileName: args.fileName.trim(),
    docType,
    content: normalizePageFileContent(docType, args.content),
    activate: typeof args.activate === 'boolean' ? args.activate : true,
    preview: typeof args.preview === 'boolean' ? args.preview : true,
    isGenerating: typeof args.isGenerating === 'boolean' ? args.isGenerating : true,
    ...(typeof args.readOnlyReason === 'string' ? { readOnlyReason: args.readOnlyReason } : {}),
    ...(Number.isFinite(args.generationUpdatedAt)
      ? { generationUpdatedAt: Number(args.generationUpdatedAt) }
      : {}),
  };
}

function extractOptionalTabFileIdFromArgs(
  args: unknown,
  fallbackFileId: string | undefined,
): string | undefined {
  if (args === undefined) {
    return fallbackFileId;
  }
  if (!isRecord(args)) {
    throw new Error('tab.pin expects args: { fileId?: string }');
  }
  if (args.fileId === undefined) {
    return fallbackFileId;
  }
  if (typeof args.fileId !== 'string' || args.fileId.trim().length === 0) {
    throw new Error('tab.pin expects args: { fileId?: string }');
  }
  return args.fileId.trim();
}

function extractWorkbenchOpenArgs(args: unknown): {
  viewId: string;
  label: string;
  activate: boolean;
  preview: boolean;
  instanceId?: string;
  params?: Record<string, unknown>;
} {
  if (!isRecord(args) || typeof args.viewId !== 'string' || args.viewId.trim().length === 0) {
    throw new Error(
      'workbench.openView expects args: { viewId: string, label?: string, activate?: boolean, instanceId?: string, params?: object }',
    );
  }
  if (
    Object.prototype.hasOwnProperty.call(args, 'label') &&
    args.label !== undefined &&
    (typeof args.label !== 'string' || args.label.trim().length === 0)
  ) {
    throw new Error(
      'workbench.openView expects args: { viewId: string, label?: string, activate?: boolean, instanceId?: string, params?: object }',
    );
  }
  if (
    Object.prototype.hasOwnProperty.call(args, 'activate') &&
    typeof args.activate !== 'boolean'
  ) {
    throw new Error(
      'workbench.openView expects args: { viewId: string, label?: string, activate?: boolean, instanceId?: string, params?: object }',
    );
  }
  if (Object.prototype.hasOwnProperty.call(args, 'preview') && typeof args.preview !== 'boolean') {
    throw new Error(
      'workbench.openView expects args: { viewId: string, label?: string, activate?: boolean, preview?: boolean, instanceId?: string, params?: object }',
    );
  }
  if (
    Object.prototype.hasOwnProperty.call(args, 'instanceId') &&
    args.instanceId !== undefined &&
    (typeof args.instanceId !== 'string' || args.instanceId.trim().length === 0)
  ) {
    throw new Error(
      'workbench.openView expects args: { viewId: string, label?: string, activate?: boolean, instanceId?: string, params?: object }',
    );
  }
  if (
    Object.prototype.hasOwnProperty.call(args, 'params') &&
    args.params !== undefined &&
    !isRecord(args.params)
  ) {
    throw new Error(
      'workbench.openView expects args: { viewId: string, label?: string, activate?: boolean, instanceId?: string, params?: object }',
    );
  }
  return {
    viewId: args.viewId.trim(),
    label: typeof args.label === 'string' ? args.label.trim() : args.viewId.trim(),
    activate: typeof args.activate === 'boolean' ? args.activate : true,
    preview: typeof args.preview === 'boolean' ? args.preview : true,
    ...(typeof args.instanceId === 'string' ? { instanceId: args.instanceId.trim() } : {}),
    ...(isRecord(args.params) ? { params: args.params } : {}),
  };
}

function extractOptionalFileIdFromArgs(args: unknown): string | undefined {
  if (!isRecord(args) || args.fileId === undefined) {
    return undefined;
  }
  if (typeof args.fileId !== 'string' || args.fileId.trim().length === 0) {
    throw new Error('file.saveSchema expects args: { fileId?: string }');
  }
  return args.fileId.trim();
}

function extractFileNameFromArgs(args: unknown): string {
  if (!isRecord(args) || typeof args.name !== 'string' || args.name.trim().length === 0) {
    throw new Error('file.saveAs expects args: { name: string }');
  }
  return args.name.trim();
}

function extractWriteSchemaArgs(args: unknown): { fileId: string; schema: PageSchema } {
  if (
    !isRecord(args) ||
    typeof args.fileId !== 'string' ||
    args.fileId.trim().length === 0 ||
    !('schema' in args)
  ) {
    throw new Error('file.writeSchema expects args: { fileId: string, schema: PageSchema }');
  }
  const schema = args.schema;
  assertSchemaObject(schema);
  return {
    fileId: args.fileId.trim(),
    schema: normalizePageSchemaNodeIds(schema),
  };
}

function extractTabSyncStateArgs(
  args: unknown,
  docType: DocType,
): {
  fileId: string;
  schema?: FileContent;
  selectedNodeId?: string;
  isDirty?: boolean;
  isGenerating?: boolean;
  readOnlyReason?: string | undefined;
  generationUpdatedAt?: number;
} {
  if (!isRecord(args) || typeof args.fileId !== 'string' || args.fileId.trim().length === 0) {
    throw new Error('tab.syncState expects args: { fileId: string, ... }');
  }

  const result: {
    fileId: string;
    schema?: FileContent;
    selectedNodeId?: string;
    isDirty?: boolean;
    isGenerating?: boolean;
    readOnlyReason?: string | undefined;
    generationUpdatedAt?: number;
  } = {
    fileId: args.fileId.trim(),
  };

  if (Object.prototype.hasOwnProperty.call(args, 'schema')) {
    validateFileContent(docType, args.schema);
    result.schema = normalizePageFileContent(docType, args.schema);
  }
  if (Object.prototype.hasOwnProperty.call(args, 'selectedNodeId')) {
    if (args.selectedNodeId !== undefined && typeof args.selectedNodeId !== 'string') {
      throw new Error('tab.syncState expects selectedNodeId to be a string');
    }
    if (typeof args.selectedNodeId === 'string') {
      result.selectedNodeId = args.selectedNodeId;
    }
  }
  if (Object.prototype.hasOwnProperty.call(args, 'isDirty')) {
    if (typeof args.isDirty !== 'boolean') {
      throw new Error('tab.syncState expects isDirty to be a boolean');
    }
    result.isDirty = args.isDirty;
  }
  if (Object.prototype.hasOwnProperty.call(args, 'isGenerating')) {
    if (typeof args.isGenerating !== 'boolean') {
      throw new Error('tab.syncState expects isGenerating to be a boolean');
    }
    result.isGenerating = args.isGenerating;
  }
  if (Object.prototype.hasOwnProperty.call(args, 'readOnlyReason')) {
    if (
      args.readOnlyReason !== undefined &&
      args.readOnlyReason !== null &&
      typeof args.readOnlyReason !== 'string'
    ) {
      throw new Error('tab.syncState expects readOnlyReason to be a string');
    }
    if (typeof args.readOnlyReason === 'string') {
      result.readOnlyReason = args.readOnlyReason;
    }
  }
  if (Object.prototype.hasOwnProperty.call(args, 'generationUpdatedAt')) {
    if (!Number.isFinite(args.generationUpdatedAt)) {
      throw new Error('tab.syncState expects generationUpdatedAt to be a finite number');
    }
    result.generationUpdatedAt = Number(args.generationUpdatedAt);
  }

  return result;
}

function extractExpectedSessionContent(args: Record<string, unknown>): FileContent | undefined {
  const content = args.expectedSessionContent;
  if (content === undefined) return undefined;
  if (typeof content !== 'string' && !isRecord(content))
    throw new Error('expectedSessionContent must be file content');
  return structuredClone(content) as FileContent;
}

function extractTabReloadFromVfsArgs(args: unknown): {
  fileId: string;
  content?: FileContent;
  source?: 'agent' | 'external';
  force: boolean;
  expectedSessionContent?: FileContent;
} {
  const fileId = extractFileIdFromArgs(args);
  if (!isRecord(args)) {
    throw new Error('tab.reloadFromVfs expects args: { fileId, content?, source?, force? }');
  }
  if (
    Object.prototype.hasOwnProperty.call(args, 'source') &&
    args.source !== 'agent' &&
    args.source !== 'external'
  ) {
    throw new Error('tab.reloadFromVfs source must be "agent" or "external"');
  }
  if (Object.prototype.hasOwnProperty.call(args, 'force') && typeof args.force !== 'boolean') {
    throw new Error('tab.reloadFromVfs force must be a boolean');
  }
  const expectedSessionContent = extractExpectedSessionContent(args);
  return {
    fileId,
    ...(isRecord(args.content) || typeof args.content === 'string'
      ? { content: args.content as FileContent }
      : {}),
    ...(args.source === 'agent' || args.source === 'external' ? { source: args.source } : {}),
    force: args.force === true,
    ...(expectedSessionContent !== undefined ? { expectedSessionContent } : {}),
  };
}

function extractTabSaveSource(args: unknown): NonNullable<EditorEventMap['file:saved']['source']> {
  if (!isRecord(args) || !Object.prototype.hasOwnProperty.call(args, 'source')) {
    return 'manual';
  }
  if (
    args.source === 'manual' ||
    args.source === 'auto' ||
    args.source === 'agent' ||
    args.source === 'external'
  ) {
    return args.source;
  }
  throw new Error('tab.save source must be one of manual, auto, agent, external');
}

function extractTabSaveFileArgs(args: unknown): {
  fileId: string;
  source: NonNullable<EditorEventMap['file:saved']['source']>;
} {
  const fileId = extractFileIdFromArgs(args);
  return {
    fileId,
    source: extractTabSaveSource(args),
  };
}

function createVFSFileStorageAdapter(
  vfs: VirtualFileSystemAdapter,
  projectId: string,
): FileStorageAdapter {
  return {
    async list() {
      const nodes = await vfs.listTree(projectId);
      return nodes
        .filter((node) => node.type === 'file')
        .map((node) => ({
          id: node.id,
          name: node.name,
          updatedAt: node.updatedAt,
          ...(node.size !== undefined ? { size: node.size } : {}),
        }));
    },
    async read(fileId) {
      return (await vfs.readFile(projectId, fileId)) as PageSchema;
    },
    async write(fileId, schema) {
      const existingNode = await vfs.getNode(projectId, fileId);
      if (!existingNode || existingNode.type !== 'file') {
        throw createEditorCoreDisplayError(`File not found: ${fileId}`, 'fs.fileNotFound', {
          fileId: fileId,
        });
      }
      await vfs.writeFile(projectId, fileId, schema);
    },
    async saveAs(name, schema) {
      const node = await vfs.createFile(projectId, null, name, 'page', {
        ...schema,
        name,
      });
      return node.id;
    },
    async delete(fileId) {
      await vfs.deleteFile(projectId, fileId);
    },
  };
}

function extractTreeIdFromArgs(args: unknown, commandId: string): string {
  if (!isRecord(args) || typeof args.treeId !== 'string' || args.treeId.trim().length === 0) {
    throw new Error(`${commandId} expects args: { treeId: string, ... }`);
  }
  return args.treeId.trim();
}

function extractPatchFromArgs(args: unknown, commandId: string): Record<string, unknown> {
  if (!isRecord(args) || !isRecord(args.patch)) {
    throw new Error(`${commandId} expects args: { treeId: string, patch: object }`);
  }
  return args.patch;
}

function extractColumnsFromArgs(args: unknown): unknown {
  if (!isRecord(args) || !Object.prototype.hasOwnProperty.call(args, 'columns')) {
    throw new Error('node.patchColumns expects args: { treeId: string, columns: unknown }');
  }
  return args.columns;
}

function extractSchemaNodeFromArgs(args: unknown, commandId: string): SchemaNode {
  if (!isRecord(args) || !isSchemaNode(args.node)) {
    throw new Error(`${commandId} expects args: { node: SchemaNode, ... }`);
  }
  return args.node as SchemaNode;
}

function extractOptionalParentTreeIdFromArgs(args: unknown, commandId: string): string | undefined {
  if (!isRecord(args) || args.parentTreeId === undefined) {
    return undefined;
  }
  if (typeof args.parentTreeId !== 'string' || args.parentTreeId.trim().length === 0) {
    throw new Error(`${commandId} expects args: { parentTreeId?: string, ... }`);
  }
  return args.parentTreeId.trim();
}

function extractIndexFromArgs(args: unknown, commandId: string): number {
  if (!isRecord(args) || !Number.isInteger(args.index)) {
    throw new Error(`${commandId} expects args: { index: number, ... }`);
  }
  return Number(args.index);
}

function extractMoveNodeArgs(args: unknown): {
  sourceTreeId: string;
  targetParentTreeId?: string;
  index: number;
} {
  if (!isRecord(args) || typeof args.sourceTreeId !== 'string' || !Number.isInteger(args.index)) {
    throw new Error(
      'node.move expects args: { sourceTreeId: string, targetParentTreeId?: string, index: number }',
    );
  }
  if (
    Object.prototype.hasOwnProperty.call(args, 'targetParentTreeId') &&
    args.targetParentTreeId !== undefined &&
    args.targetParentTreeId !== 'dialogs' &&
    (typeof args.targetParentTreeId !== 'string' || args.targetParentTreeId.trim().length === 0)
  ) {
    throw new Error(
      'node.move expects args: { sourceTreeId: string, targetParentTreeId?: string, index: number }',
    );
  }
  return {
    sourceTreeId: args.sourceTreeId.trim(),
    ...(typeof args.targetParentTreeId === 'string' || args.targetParentTreeId === 'dialogs'
      ? { targetParentTreeId: args.targetParentTreeId }
      : {}),
    index: Number(args.index),
  };
}

function registerBuiltinCommands(
  state: EditorState,
  history: History<EditorStateSnapshot>,
  commands: CommandManager,
  eventBus: EventBus<EditorEventMap>,
  fileStorage: FileStorageAdapter,
): void {
  const updateCurrentFileId = (currentState: EditorState, fileId: string | undefined): void => {
    if (currentState.getCurrentFileId() === fileId) {
      return;
    }
    currentState.setCurrentFileId(fileId);
    eventBus.emit('file:currentChanged', fileId ? { fileId } : {});
  };

  commands.register({
    id: 'schema.replace',
    label: 'Replace Schema',
    execute(currentState, args) {
      const schema = extractSchemaFromArgs(args);
      currentState.setSchema(schema);
      currentState.setDirty(true);
      eventBus.emit('schema:changed', { schema });
    },
  });

  commands.register({
    id: 'schema.restore',
    label: 'Restore Schema',
    recordHistory: false,
    execute(currentState, args) {
      const { schema, isDirty } = extractRestoreArgs(args);
      const currentSnapshot = currentState.getSnapshot();
      const restoredSnapshot = {
        ...currentSnapshot,
        schema,
        isDirty: typeof isDirty === 'boolean' ? isDirty : false,
        canUndo: false,
        canRedo: false,
      };
      currentState.restoreSnapshot(restoredSnapshot);
      history.clear(restoredSnapshot);
      eventBus.emit('schema:changed', { schema });
    },
  });

  commands.register({
    id: 'editor.restoreSnapshot',
    label: 'Restore Editor Snapshot',
    recordHistory: false,
    execute(currentState, args) {
      const snapshot = extractEditorSnapshotArgs(args);
      const previousFileId = currentState.getCurrentFileId();
      currentState.restoreSnapshot(snapshot);
      history.clear(currentState.getSnapshot());
      currentState.setHistoryFlags(history.canUndo(), history.canRedo());
      if (previousFileId !== snapshot.currentFileId) {
        eventBus.emit(
          'file:currentChanged',
          snapshot.currentFileId ? { fileId: snapshot.currentFileId } : {},
        );
      }
      eventBus.emit('schema:changed', { schema: snapshot.schema });
    },
  });

  commands.register({
    id: 'node.append',
    label: 'Append Node',
    execute(currentState, args) {
      const node = extractSchemaNodeFromArgs(args, 'node.append');
      const parentTreeId = extractOptionalParentTreeIdFromArgs(args, 'node.append');
      const previousSchema = currentState.getSchema();
      const nextSchema = appendSchemaNode(previousSchema, node, parentTreeId);
      if (nextSchema === previousSchema) {
        return;
      }
      currentState.setSchema(nextSchema);
      currentState.setDirty(true);
      eventBus.emit('schema:changed', { schema: nextSchema });
    },
  });

  commands.register({
    id: 'node.insertAt',
    label: 'Insert Node At',
    execute(currentState, args) {
      const node = extractSchemaNodeFromArgs(args, 'node.insertAt');
      const index = extractIndexFromArgs(args, 'node.insertAt');
      const parentTreeId = extractOptionalParentTreeIdFromArgs(args, 'node.insertAt');
      const previousSchema = currentState.getSchema();
      const nextSchema = insertSchemaNodeAt(previousSchema, node, index, parentTreeId);
      if (nextSchema === previousSchema) {
        return;
      }
      currentState.setSchema(nextSchema);
      currentState.setDirty(true);
      eventBus.emit('schema:changed', { schema: nextSchema });
    },
  });

  commands.register({
    id: 'node.remove',
    label: 'Remove Node',
    execute(currentState, args) {
      const treeId = extractTreeIdFromArgs(args, 'node.remove');
      const previousSchema = currentState.getSchema();
      const nextSchema = removeSchemaNode(previousSchema, treeId);
      if (nextSchema === previousSchema) {
        return;
      }
      currentState.setSchema(nextSchema);
      currentState.setDirty(true);
      eventBus.emit('schema:changed', { schema: nextSchema });
    },
  });

  commands.register({
    id: 'node.move',
    label: 'Move Node',
    execute(currentState, args) {
      const { sourceTreeId, targetParentTreeId, index } = extractMoveNodeArgs(args);
      const previousSchema = currentState.getSchema();
      const nextSchema = moveSchemaNode(previousSchema, sourceTreeId, targetParentTreeId, index);
      if (nextSchema === previousSchema) {
        return;
      }
      currentState.setSchema(nextSchema);
      currentState.setDirty(true);
      eventBus.emit('schema:changed', { schema: nextSchema });
    },
  });

  commands.register({
    id: 'node.patchProps',
    label: 'Patch Node Props',
    execute(currentState, args) {
      const treeId = extractTreeIdFromArgs(args, 'node.patchProps');
      const patch = extractPatchFromArgs(args, 'node.patchProps');
      const previousSchema = currentState.getSchema();
      const nextSchema = patchSchemaNodeProps(previousSchema, treeId, patch);
      if (nextSchema === previousSchema) {
        return;
      }
      currentState.setSchema(nextSchema);
      currentState.setDirty(true);
      eventBus.emit('schema:changed', { schema: nextSchema });
    },
  });

  commands.register({
    id: 'node.patchChildren',
    label: 'Patch Node Children',
    execute(currentState, args) {
      const treeId = extractTreeIdFromArgs(args, 'node.patchChildren');
      if (!isRecord(args) || !Object.prototype.hasOwnProperty.call(args, 'children')) {
        throw new Error('node.patchChildren expects args: { treeId: string, children: unknown }');
      }
      const previousSchema = currentState.getSchema();
      const nextSchema = patchSchemaNodeChildren(previousSchema, treeId, args.children);
      if (nextSchema === previousSchema) {
        return;
      }
      currentState.setSchema(nextSchema);
      currentState.setDirty(true);
      eventBus.emit('schema:changed', { schema: nextSchema });
    },
  });

  commands.register({
    id: 'node.patchEvents',
    label: 'Patch Node Events',
    execute(currentState, args) {
      const treeId = extractTreeIdFromArgs(args, 'node.patchEvents');
      const patch = extractPatchFromArgs(args, 'node.patchEvents');
      const previousSchema = currentState.getSchema();
      const nextSchema = patchSchemaNodeEvents(previousSchema, treeId, patch);
      if (nextSchema === previousSchema) {
        return;
      }
      currentState.setSchema(nextSchema);
      currentState.setDirty(true);
      eventBus.emit('schema:changed', { schema: nextSchema });
    },
  });

  commands.register({
    id: 'node.patchEventMeta',
    label: 'Patch Node Event Meta',
    execute(currentState, args) {
      const treeId = extractTreeIdFromArgs(args, 'node.patchEventMeta');
      const patch = extractPatchFromArgs(args, 'node.patchEventMeta');
      const previousSchema = currentState.getSchema();
      const nextSchema = patchSchemaNodeEventMeta(previousSchema, treeId, patch);
      if (nextSchema === previousSchema) {
        return;
      }
      currentState.setSchema(nextSchema);
      currentState.setDirty(true);
      eventBus.emit('schema:changed', { schema: nextSchema });
    },
  });

  commands.register({
    id: 'node.patchStyle',
    label: 'Patch Node Style',
    execute(currentState, args) {
      const treeId = extractTreeIdFromArgs(args, 'node.patchStyle');
      const patch = extractPatchFromArgs(args, 'node.patchStyle');
      const previousSchema = currentState.getSchema();
      const nextSchema = patchSchemaNodeStyle(previousSchema, treeId, patch);
      if (nextSchema === previousSchema) {
        return;
      }
      currentState.setSchema(nextSchema);
      currentState.setDirty(true);
      eventBus.emit('schema:changed', { schema: nextSchema });
    },
  });

  commands.register({
    id: 'node.patchLogic',
    label: 'Patch Node Logic',
    execute(currentState, args) {
      const treeId = extractTreeIdFromArgs(args, 'node.patchLogic');
      const patch = extractPatchFromArgs(args, 'node.patchLogic');
      const previousSchema = currentState.getSchema();
      const nextSchema = patchSchemaNodeLogic(previousSchema, treeId, patch);
      if (nextSchema === previousSchema) {
        return;
      }
      currentState.setSchema(nextSchema);
      currentState.setDirty(true);
      eventBus.emit('schema:changed', { schema: nextSchema });
    },
  });

  commands.register({
    id: 'node.patchColumns',
    label: 'Patch Node Columns',
    execute(currentState, args) {
      const treeId = extractTreeIdFromArgs(args, 'node.patchColumns');
      const columns = extractColumnsFromArgs(args);
      const previousSchema = currentState.getSchema();
      const nextSchema = patchSchemaNodeColumns(previousSchema, treeId, columns);
      if (nextSchema === previousSchema) {
        return;
      }
      currentState.setSchema(nextSchema);
      currentState.setDirty(true);
      eventBus.emit('schema:changed', { schema: nextSchema });
    },
  });

  commands.register({
    id: 'history.beginBatch',
    label: 'Begin History Batch',
    recordHistory: false,
    execute() {
      history.lock();
    },
  });

  commands.register({
    id: 'history.commitBatch',
    label: 'Commit History Batch',
    recordHistory: false,
    execute(currentState) {
      const didCommit = history.commit();
      currentState.setHistoryFlags(history.canUndo(), history.canRedo());
      if (didCommit) {
        eventBus.emit('history:pushed', undefined);
      }
    },
  });

  commands.register({
    id: 'history.discardBatch',
    label: 'Discard History Batch',
    recordHistory: false,
    execute(currentState) {
      const restoredSnapshot = history.discard();
      if (!restoredSnapshot) {
        currentState.setHistoryFlags(history.canUndo(), history.canRedo());
        return;
      }
      currentState.restoreSnapshot({
        ...restoredSnapshot,
        canUndo: history.canUndo(),
        canRedo: history.canRedo(),
      });
    },
  });

  commands.register({
    id: 'editor.undo',
    label: 'Undo',
    recordHistory: false,
    canExecute: () => !history.isLocked() && history.canUndo(),
    execute(currentState) {
      const snapshot = history.undo();
      if (!snapshot) {
        return;
      }
      currentState.restoreSnapshot({
        ...snapshot,
        canUndo: history.canUndo(),
        canRedo: history.canRedo(),
      });
      eventBus.emit('history:undo', undefined);
    },
  });

  commands.register({
    id: 'editor.redo',
    label: 'Redo',
    recordHistory: false,
    canExecute: () => !history.isLocked() && history.canRedo(),
    execute(currentState) {
      const snapshot = history.redo();
      if (!snapshot) {
        return;
      }
      currentState.restoreSnapshot({
        ...snapshot,
        canUndo: history.canUndo(),
        canRedo: history.canRedo(),
      });
      eventBus.emit('history:redo', undefined);
    },
  });

  commands.register({
    id: 'file.listSchemas',
    label: 'List Files',
    recordHistory: false,
    async execute() {
      return fileStorage.list();
    },
  });

  commands.register({
    id: 'file.openSchema',
    label: 'Open File',
    async execute(currentState, args) {
      const fileId = extractFileIdFromArgs(args);
      const schema = await fileStorage.read(fileId);
      await commands.execute('schema.replace', { schema });
      updateCurrentFileId(currentState, fileId);
      currentState.setDirty(false);
      eventBus.emit('file:opened', { fileId });
    },
  });

  commands.register({
    id: 'file.readSchema',
    label: 'Read File',
    recordHistory: false,
    async execute(_currentState, args) {
      const fileId = extractFileIdFromArgs(args);
      const schema = await fileStorage.read(fileId);
      return normalizePageSchemaNodeIds(schema);
    },
  });

  commands.register({
    id: 'file.saveSchema',
    label: 'Save File',
    recordHistory: false,
    async execute(currentState, args) {
      const fileIdFromArgs = extractOptionalFileIdFromArgs(args);
      const fileId = fileIdFromArgs ?? currentState.getCurrentFileId();
      if (!fileId) {
        throw createEditorCoreDisplayError(
          'file.saveSchema requires current file, please open or saveAs first',
          'save.currentFileRequired',
          {},
        );
      }
      await fileStorage.write(fileId, currentState.getSchema());
      updateCurrentFileId(currentState, fileId);
      currentState.setDirty(false);
      eventBus.emit('file:saved', { fileId });
    },
  });

  commands.register({
    id: 'file.writeSchema',
    label: 'Write File',
    recordHistory: false,
    async execute(_currentState, args) {
      const { fileId, schema } = extractWriteSchemaArgs(args);
      await fileStorage.write(fileId, schema);
      eventBus.emit('file:saved', { fileId, source: 'auto' });
      eventBus.emit('fs:treeChanged', undefined);
    },
  });

  commands.register({
    id: 'file.saveAs',
    label: 'Save As',
    recordHistory: false,
    async execute(currentState, args) {
      const name = extractFileNameFromArgs(args);
      if (!fileStorage.saveAs) {
        throw createEditorCoreDisplayError(
          'saveAs is not supported by current adapter',
          'save.saveAsUnsupported',
          {},
        );
      }
      const fileId = await fileStorage.saveAs(name, currentState.getSchema());
      updateCurrentFileId(currentState, fileId);
      currentState.setDirty(false);
      eventBus.emit('file:saved', { fileId });
      return fileId;
    },
  });

  commands.register({
    id: 'file.deleteSchema',
    label: 'Delete File',
    recordHistory: false,
    async execute(currentState, args) {
      const fileId = extractFileIdFromArgs(args);
      if (!fileStorage.delete) {
        throw createEditorCoreDisplayError(
          'delete is not supported by current adapter',
          'fs.deleteUnsupported',
          {},
        );
      }
      await fileStorage.delete(fileId);
      if (currentState.getCurrentFileId() === fileId) {
        updateCurrentFileId(currentState, undefined);
      }
      eventBus.emit('file:deleted', { fileId });
    },
  });
}

function createDefaultApiContent(name: string): Record<string, unknown> {
  return {
    id: `gateway-${Date.now()}`,
    name,
    type: 'api-gateway',
    nodes: [
      { id: 'start-1', kind: 'start', label: '开始', position: { x: 100, y: 200 }, config: {} },
      { id: 'end-1', kind: 'end', label: '返回结果', position: { x: 600, y: 200 }, config: {} },
    ],
    edges: [
      {
        id: 'edge_default',
        source: 'start-1',
        sourceHandle: 'request',
        target: 'end-1',
        targetHandle: 'result',
      },
    ],
  };
}

function createDefaultFlowContent(name: string): Record<string, unknown> {
  return {
    id: `flow-${Date.now()}`,
    name,
    type: 'workflow-flow',
    attrs: {
      flowName: name,
      expireOpt: 'O',
      flowDesc: '',
    },
    nodes: [
      {
        id: 'start-1',
        type: 'start',
        x: 120,
        y: 120,
        properties: {
          label: '开始',
          nodeName: '开始',
          nodeType: 'A',
        },
      },
      {
        id: 'end-1',
        type: 'end',
        x: 120,
        y: 420,
        properties: {
          label: '结束',
          nodeName: '结束',
          nodeType: 'F',
        },
      },
    ],
    edges: [],
  };
}

function createDefaultMenuContent(name: string): Record<string, unknown> {
  return {
    id: (Date.now() >>> 0).toString(16).padStart(8, '0'),
    name,
    type: 'permission-menu',
    menus: [],
    menuRoleGrants: [],
  };
}

function createDefaultMarkdownContent(name: string, docType?: string | undefined): string {
  if (docType === 'plan') {
    return `# ${name}

## 目标与范围

说明本次目标、边界与预期成果。章节与建议步骤可按项目情况增删。

总体计划：可选，填写实际文档 ID 或文档链接；本计划为总体计划时可省略。

## 项目认识与开发约定

- 开发意向与规模：待明确
- 行业与已有业务认识：待补充
- 熟悉程度与需求确定程度：待明确
- 本次工作的具体风险：待识别
- 指导偏好：按需帮助 / 关键节点提醒 / 关闭指导

## 当前安排

记录当前任务、近期目标、下一步及继续工作的依据。

## 工作清单

### T01 第一项工作

- 完成条件：待明确
- 核对：T01-A01 待明确可观察的预期结果和核对方式
- 负责人：可省略
- 依赖：无
- 状态：待开始

开始执行前完善对应任务的完成条件与核对内容；调整顺序时保留任务和核对编号。

## 风险与待决问题

记录具体问题、受影响工作和后续处理；没有待决问题时可省略。

## 成果与验证记录

按任务编号记录实际工件及证据引用，分别说明保存、结构检查、运行验证和业务验收。
尚未执行的核对记为未验证。

## 调整记录

记录有助于继续工作的范围变更、采纳或暂缓决定及原因。
`;
  }
  return `# ${name}\n`;
}

/**
 * Persisted tableDesign document. No database is selected until the user adds one.
 */
function createDefaultDbContent(name: string): Record<string, unknown> {
  return createEmptyTableDesignContent({
    id: crypto.randomUUID(),
    name,
    defaultGroupName: i18n.t('db.defaultGroup', { ns: 'editorCore' }),
  });
}

function createDefaultReactPageContent(name: string): string {
  return `type ReactPageProps = {
  React: typeof import('react');
  antd: typeof import('antd');
  icons: typeof import('lucide-react');
  locode: { pageId?: string; appId?: string };
};

export default function Page({ React, antd }: ReactPageProps) {
  const { Button, Card, Typography } = antd;
  const [count, setCount] = React.useState(0);

  return (
    <main style={{ padding: 24 }}>
      <Card title="${name}">
        <Typography.Text>Count: {count}</Typography.Text>
        <div style={{ marginTop: 16 }}>
          <Button type="primary" onClick={() => setCount(count + 1)}>
            Add
          </Button>
        </div>
      </Card>
    </main>
  );
}
`;
}

function registerVFSCommands(
  commands: CommandManager,
  eventBus: EventBus<EditorEventMap>,
  vfs: VirtualFileSystemAdapter,
  projectId: string,
  tabManager?: TabManager,
): void {
  const deleteNodes = async (args: unknown): Promise<DeleteNodesResult> => {
    if (!isRecord(args) || !Array.isArray(args.nodeIds)) {
      throw new Error('fs.deleteNodes expects args: { nodeIds: string[] }');
    }

    const requestedNodeIds = [
      ...new Set(
        args.nodeIds
          .filter((nodeId): nodeId is string => typeof nodeId === 'string')
          .map((nodeId) => nodeId.trim())
          .filter(Boolean),
      ),
    ];
    if (requestedNodeIds.length === 0) {
      return { deletedNodeIds: [], failures: [] };
    }

    const allNodes = await vfs.listTree(projectId);
    const nodeById = new Map(allNodes.map((node) => [node.id, node]));
    const requestedSet = new Set(requestedNodeIds);
    const rootNodeIds = requestedNodeIds.filter((nodeId) => {
      let current = nodeById.get(nodeId);
      while (current?.parentId) {
        if (requestedSet.has(current.parentId)) {
          return false;
        }
        current = nodeById.get(current.parentId);
      }
      return true;
    });
    const missingFailures = requestedNodeIds
      .filter((nodeId) => !nodeById.has(nodeId))
      .map((nodeId) =>
        withEditorCoreDisplayMessage(
          { nodeId, message: `Node not found: ${nodeId}` },
          'fs.nodeNotFound',
          { nodeId },
        ),
      );
    const existingRootNodeIds = rootNodeIds.filter((nodeId) => nodeById.has(nodeId));

    const affectedNodeIds = new Set<string>();
    const collectDescendants = (parentId: string): void => {
      for (const node of allNodes) {
        if (node.parentId !== parentId || affectedNodeIds.has(node.id)) {
          continue;
        }
        affectedNodeIds.add(node.id);
        if (node.type === 'directory') {
          collectDescendants(node.id);
        }
      }
    };
    for (const nodeId of existingRootNodeIds) {
      affectedNodeIds.add(nodeId);
      if (nodeById.get(nodeId)?.type === 'directory') {
        collectDescendants(nodeId);
      }
    }

    let result: DeleteNodesResult;
    if (vfs.deleteNodes) {
      result = await vfs.deleteNodes(projectId, existingRootNodeIds);
    } else {
      const deletedNodeIds: string[] = [];
      const failures: DeleteNodesResult['failures'] = [];
      for (const nodeId of existingRootNodeIds) {
        const node = nodeById.get(nodeId);
        if (!node) {
          continue;
        }
        try {
          if (node.type === 'directory') {
            await vfs.deleteDirectory(projectId, nodeId, true);
            for (const affectedNodeId of affectedNodeIds) {
              let current = nodeById.get(affectedNodeId);
              while (current) {
                if (current.id === nodeId) {
                  deletedNodeIds.push(affectedNodeId);
                  break;
                }
                current = current.parentId ? nodeById.get(current.parentId) : undefined;
              }
            }
          } else {
            await vfs.deleteFile(projectId, nodeId);
            deletedNodeIds.push(nodeId);
          }
        } catch (error) {
          failures.push(
            copyEditorCoreDisplayMessage(
              {
                nodeId,
                message: error instanceof Error ? error.message : String(error),
              },
              error,
            ),
          );
        }
      }
      result = { deletedNodeIds: [...new Set(deletedNodeIds)], failures };
    }

    const normalizedResult: DeleteNodesResult = {
      deletedNodeIds: [...new Set(result.deletedNodeIds)],
      failures: [...missingFailures, ...result.failures],
      ...(result.recycleRefreshDeferred ? { recycleRefreshDeferred: true } : {}),
    };
    if (tabManager) {
      for (const nodeId of normalizedResult.deletedNodeIds) {
        const node = nodeById.get(nodeId);
        if (node?.type === 'file' && tabManager.getTab(nodeId)) {
          await commands.execute('tab.close', { fileId: nodeId });
        }
      }
    }
    for (const nodeId of normalizedResult.deletedNodeIds) {
      const node = nodeById.get(nodeId);
      if (node) {
        eventBus.emit('fs:nodeDeleted', { nodeId, path: node.path });
      }
    }
    if (normalizedResult.deletedNodeIds.length > 0 && args.suppressTreeChanged !== true) {
      eventBus.emit('fs:treeChanged', undefined);
      if (!normalizedResult.recycleRefreshDeferred) {
        eventBus.emit('fs:recycleChanged', undefined);
      }
    }
    return normalizedResult;
  };

  commands.register({
    id: 'fs.createFile',
    label: 'Create File',
    recordHistory: false,
    async execute(_currentState, args) {
      if (!isRecord(args) || typeof args.name !== 'string') {
        throw new Error('fs.createFile expects args: { name, docType, parentId?, id? }');
      }
      const parentId = typeof args.parentId === 'string' ? args.parentId : null;
      const docType = args.docType ?? 'page';
      if (!isDocType(docType)) throw new Error(`Unknown document type: ${String(docType)}`);
      const requestedId =
        typeof args.id === 'string' && args.id.trim() ? args.id.trim() : undefined;
      const content =
        isRecord(args.content) ||
        ((isMarkdownDocType(docType) ||
          docType === 'react-page' ||
          docType === 'react-page-module') &&
          typeof args.content === 'string')
          ? args.content
          : isMarkdownDocType(docType)
            ? createDefaultMarkdownContent(args.name, docType)
            : docType === 'react-page'
              ? createDefaultReactPageContent(args.name)
              : docType === 'react-page-module'
                ? 'export {};\n'
                : docType === 'api'
                  ? createDefaultApiContent(args.name)
                  : docType === 'flow'
                    ? createDefaultFlowContent(args.name)
                    : docType === 'ontology'
                      ? {
                          $schema: 'locode.business-ontology/v1',
                          ontologyId: 'model',
                          displayName: args.name,
                          version: { number: 1, baseVersion: 0, state: 'draft' },
                          scope: {},
                          objects: [],
                          links: [],
                          actions: [],
                          groups: [],
                        }
                      : docType === 'menu'
                        ? createDefaultMenuContent(args.name)
                        : docType === 'tableDesign'
                          ? createDefaultDbContent(args.name)
                          : createDefaultPageFileContent(docType, args.name);
      const node = await vfs.createFile(
        projectId,
        parentId,
        args.name,
        docType,
        content,
        requestedId ? { id: requestedId } : undefined,
      );
      eventBus.emit('fs:nodeCreated', { node });
      eventBus.emit('fs:treeChanged', undefined);
      return node;
    },
  });

  commands.register({
    id: 'fs.createDirectory',
    label: 'Create Directory',
    recordHistory: false,
    async execute(_currentState, args) {
      if (!isRecord(args) || typeof args.name !== 'string') {
        throw new Error('fs.createDirectory expects args: { name, parentId?, id? }');
      }
      const parentId = typeof args.parentId === 'string' ? args.parentId : null;
      const requestedId =
        typeof args.id === 'string' && args.id.trim() ? args.id.trim() : undefined;
      const node = await vfs.createDirectory(
        projectId,
        parentId,
        args.name,
        requestedId ? { id: requestedId } : undefined,
      );
      eventBus.emit('fs:nodeCreated', { node });
      eventBus.emit('fs:treeChanged', undefined);
      return node;
    },
  });

  commands.register({
    id: 'fs.deleteNodes',
    label: 'Delete Nodes',
    recordHistory: false,
    async execute(_currentState, args) {
      return deleteNodes(args);
    },
  });

  commands.register({
    id: 'fs.deleteNode',
    label: 'Delete Node',
    recordHistory: false,
    async execute(_currentState, args) {
      if (!isRecord(args) || typeof args.nodeId !== 'string') {
        throw new Error('fs.deleteNode expects args: { nodeId }');
      }
      const result = await deleteNodes({
        nodeIds: [args.nodeId],
        ...(args.suppressTreeChanged === true ? { suppressTreeChanged: true } : {}),
      });
      if (result.failures.length > 0) {
        throw createEditorCoreDisplayError(
          result.failures.map((failure) => failure.message).join('; '),
          'fs.deleteFailed',
          {
            get details() {
              return result.failures
                .map((failure) => getEditorCoreDisplayMessage(failure) ?? failure.message)
                .join('; ');
            },
          },
        );
      }
      return result;
    },
  });

  commands.register({
    id: 'fs.rename',
    label: 'Rename Node',
    recordHistory: false,
    async execute(_currentState, args) {
      if (!isRecord(args) || typeof args.nodeId !== 'string' || typeof args.newName !== 'string') {
        throw new Error('fs.rename expects args: { nodeId, newName }');
      }
      const oldNode = await vfs.getNode(projectId, args.nodeId);
      const oldName = oldNode?.name ?? '';
      const oldPath = oldNode?.path;
      const node = await vfs.rename(projectId, args.nodeId, args.newName);
      eventBus.emit('fs:nodeRenamed', {
        nodeId: args.nodeId,
        oldName,
        newName: args.newName,
        ...(oldPath ? { oldPath } : {}),
        node,
      });
      return node;
    },
  });

  commands.register({
    id: 'fs.move',
    label: 'Move Node',
    recordHistory: false,
    async execute(_currentState, args) {
      if (!isRecord(args) || typeof args.nodeId !== 'string') {
        throw new Error('fs.move expects args: { nodeId, newParentId }');
      }
      const oldNode = await vfs.getNode(projectId, args.nodeId);
      const oldParentId = oldNode?.parentId ?? null;
      const oldPath = oldNode?.path;
      const newParentId = typeof args.newParentId === 'string' ? args.newParentId : null;
      const afterNodeId = 'afterNodeId' in args ? (args.afterNodeId as string | null) : undefined;
      const node = await vfs.move(projectId, args.nodeId, newParentId, afterNodeId);
      eventBus.emit('fs:nodeMoved', {
        nodeId: args.nodeId,
        oldParentId,
        newParentId,
        ...(oldPath ? { oldPath } : {}),
        node,
      });
      return node;
    },
  });

  commands.register({
    id: 'fs.copy',
    label: 'Copy Node',
    recordHistory: false,
    async execute(_currentState, args) {
      if (!vfs.copy) {
        throw createEditorCoreDisplayError('VFS copy is not supported', 'fs.copyUnsupported', {});
      }
      if (!isRecord(args) || typeof args.nodeId !== 'string') {
        throw new Error('fs.copy expects args: { nodeId, targetParentId, newName? }');
      }
      const targetParentId = typeof args.targetParentId === 'string' ? args.targetParentId : null;
      const result = await vfs.copy(projectId, args.nodeId, targetParentId, {
        ...(typeof args.newName === 'string' && args.newName.trim()
          ? { newName: args.newName.trim() }
          : {}),
      });
      eventBus.emit('fs:nodeCopied', {
        sourceNodeId: args.nodeId,
        targetParentId,
        root: result.root,
        nodes: result.nodes,
      });
      return result;
    },
  });

  commands.register({
    id: 'fs.refreshTree',
    label: 'Refresh File Tree',
    recordHistory: false,
    async execute() {
      const nodes = await vfs.listTree(projectId);
      eventBus.emit('fs:treeChanged', undefined);
      return nodes;
    },
  });

  commands.register({
    id: 'fs.syncSharedFileTree',
    label: 'Sync Shared File Tree',
    recordHistory: false,
    async execute(_currentState, args) {
      if (!vfs.syncSharedFileTree) {
        throw createEditorCoreDisplayError(
          'VFS shared file tree sync is not supported',
          'fs.sharedSyncUnsupported',
          {},
        );
      }
      const mode = readSharedFileTreeSyncMode(args);
      const result = await vfs.syncSharedFileTree(projectId, mode);
      eventBus.emit('fs:treeChanged', undefined);
      return result;
    },
  });

  commands.register({
    id: 'fs.recoverRemoteFiles',
    label: 'Recover Remote Files',
    recordHistory: false,
    async execute(_currentState, args) {
      if (!vfs.recoverRemoteFiles) {
        throw createEditorCoreDisplayError(
          'VFS remote file recovery is not supported',
          'fs.recoveryUnsupported',
          {},
        );
      }
      const request = readRemoteFileRecoveryRequest(args, projectId);
      const result = await vfs.recoverRemoteFiles(projectId, request);
      eventBus.emit('fs:treeChanged', undefined);
      return result;
    },
  });

  commands.register({
    id: 'fs.readFile',
    label: 'Read File',
    recordHistory: false,
    async execute(_currentState, args) {
      if (!isRecord(args) || typeof args.fileId !== 'string') {
        throw new Error('fs.readFile expects args: { fileId }');
      }
      return vfs.readFile(projectId, args.fileId);
    },
  });

  commands.register({
    id: 'fs.writeFile',
    label: 'Write File',
    recordHistory: false,
    async execute(_currentState, args) {
      if (
        !isRecord(args) ||
        typeof args.fileId !== 'string' ||
        (!isRecord(args.content) && typeof args.content !== 'string')
      ) {
        throw new Error('fs.writeFile expects args: { fileId, content }');
      }
      await vfs.writeFile(projectId, args.fileId, args.content);
    },
  });

  commands.register({
    id: 'fs.listRecycleFiles',
    label: 'List Recycle Files',
    recordHistory: false,
    async execute() {
      return vfs.listRecycleFiles ? vfs.listRecycleFiles(projectId) : [];
    },
  });

  commands.register({
    id: 'fs.restoreRecycleFiles',
    label: 'Restore Recycle Files',
    recordHistory: false,
    async execute(_currentState, args) {
      if (!vfs.restoreRecycleFiles) {
        throw createEditorCoreDisplayError(
          'VFS recycle bin is not supported',
          'fs.recycleBinUnsupported',
          {},
        );
      }
      const targets = readRecycleTargets(args, 'fs.restoreRecycleFiles');
      await vfs.restoreRecycleFiles(projectId, targets);
      eventBus.emit('fs:recycleChanged', undefined);
      eventBus.emit('fs:treeChanged', undefined);
    },
  });

  commands.register({
    id: 'fs.deleteRecycleFiles',
    label: 'Delete Recycle Files',
    recordHistory: false,
    async execute(_currentState, args) {
      if (!vfs.deleteRecycleFiles) {
        throw createEditorCoreDisplayError(
          'VFS recycle bin is not supported',
          'fs.recycleBinUnsupported',
          {},
        );
      }
      const targets = readRecycleTargets(args, 'fs.deleteRecycleFiles');
      await vfs.deleteRecycleFiles(projectId, targets);
      eventBus.emit('fs:recycleChanged', undefined);
      eventBus.emit('fs:treeChanged', undefined);
    },
  });

  commands.register({
    id: 'fs.clearRecycleBin',
    label: 'Clear Recycle Bin',
    recordHistory: false,
    async execute() {
      if (!vfs.clearRecycleBin) {
        throw createEditorCoreDisplayError(
          'VFS recycle bin is not supported',
          'fs.recycleBinUnsupported',
          {},
        );
      }
      await vfs.clearRecycleBin(projectId);
      eventBus.emit('fs:recycleChanged', undefined);
      eventBus.emit('fs:treeChanged', undefined);
    },
  });

  commands.register({
    id: 'fs.listTree',
    label: 'List File Tree',
    recordHistory: false,
    async execute() {
      return vfs.listTree(projectId);
    },
  });
}

function registerTabCommands(
  state: EditorState,
  history: History<EditorStateSnapshot>,
  commands: CommandManager,
  eventBus: EventBus<EditorEventMap>,
  tabManager: TabManager,
  sessions: DocumentSessionManager,
  vfs?: VirtualFileSystemAdapter,
  projectId?: string,
  beforeFileLoad?: () => Promise<void>,
): () => void {
  let disposed = false;
  let activationVersion = 0;
  const loads = new Map<
    string,
    { promise: Promise<unknown>; version: number; activate: boolean; preview: boolean }
  >();
  const resolvers = new Map<string, () => Promise<{ fileId: string; content?: FileContent }>>();
  const writingContent = new Map<string, FileContent>();
  const saves = new Map<string, Promise<{ saved: boolean; fileId?: string }>>();
  const fileConflict = (fileId: string) => {
    const tab = tabManager.getTab(fileId);
    const file = tab && isFileTabState(tab) ? tab.filePath || tab.fileName || fileId : fileId;
    return createFileSaveConflict(fileId, file);
  };
  const externalConflict = (fileId: string): Error & { code: string; fileId: string } => {
    const error = fileConflict(fileId);
    eventBus.emit(
      'file:externalConflict',
      copyEditorCoreDisplayMessage({ fileId, message: error.message }, error),
    );
    return error;
  };
  const releaseClosedFile = (fileId: string): void => {
    loads.delete(fileId);
    resolvers.delete(fileId);
    tabManager.clearHistorySnapshot(fileId);
    sessions.removeSession(fileId);
    eventBus.emit('tab:closed', { fileId });
  };
  const ensureSessionForTab = (tab: TabState) => {
    if (!isFileTabState(tab)) {
      return undefined;
    }
    const existing = sessions.getSession(tab.fileId);
    if (existing) return existing;
    // Session not yet initialised — this should only happen during
    // workspace hydration where content is loaded separately.
    if (typeof console !== 'undefined') {
      console.warn(
        `[editor] ensureSessionForTab: no session for "${tab.fileId}". ` +
          'Ensure tab.open command or sessions.ensureSession was called first.',
      );
    }
    return undefined;
  };
  const getSessionSnapshot = (fileId: string) => {
    const tab = tabManager.getTab(fileId);
    if (tab) {
      ensureSessionForTab(tab);
    }
    return sessions.getSession(fileId);
  };

  const syncRendererTabCache = (fileId: string): void => {
    const session = sessions.getSession(fileId);
    if (!session) {
      return;
    }
    tabManager.updateTab(fileId, {
      isDirty: session.dirty,
    });
  };

  const restoreEditorForTab = async (tab: TabState): Promise<void> => {
    if (isFileTabUnavailable(tab)) {
      const previousFileId = state.getCurrentFileId();
      const snapshot: EditorStateSnapshot = {
        schema: createEmptySchema(),
        currentFileId: tab.fileId,
        isDirty: false,
        canUndo: false,
        canRedo: false,
      };
      state.restoreSnapshot(snapshot);
      history.clear(snapshot);
      if (previousFileId !== tab.fileId)
        eventBus.emit('file:currentChanged', { fileId: tab.fileId });
      eventBus.emit('schema:changed', { schema: snapshot.schema });
      return;
    }
    if (isWorkbenchTabState(tab)) {
      await restoreEmptyEditor();
      return;
    }
    const session = getSessionSnapshot(tab.fileId);
    if (!session) {
      throw createEditorCoreDisplayError(
        `Document session not found: ${tab.fileId}`,
        'fs.sessionNotFound',
        { fileId: tab.fileId },
      );
    }

    // Restore per-tab history snapshot if available
    const savedHistory = tabManager.getHistorySnapshot(tab.fileId);
    const previousFileId = state.getCurrentFileId();

    if (session.owner === 'renderer') {
      const snapshot: EditorStateSnapshot = {
        schema: createEmptySchema(),
        currentFileId: tab.fileId,
        isDirty: session.dirty,
        canUndo: false,
        canRedo: false,
      };
      state.restoreSnapshot(snapshot);
      if (savedHistory) {
        history.importSnapshot(savedHistory as ReturnType<typeof history.exportSnapshot>);
      } else {
        history.clear(state.getSnapshot());
      }
      state.setHistoryFlags(history.canUndo(), history.canRedo());
      if (previousFileId !== tab.fileId) {
        eventBus.emit('file:currentChanged', { fileId: tab.fileId });
      }
      eventBus.emit('schema:changed', { schema: snapshot.schema });
      return;
    }

    assertSchemaObject(session.workingContent);
    const snapshot: EditorStateSnapshot = {
      schema: session.workingContent as PageSchema,
      currentFileId: tab.fileId,
      isDirty: session.dirty,
      ...(tab.selectedNodeId ? { selectedNodeId: tab.selectedNodeId } : {}),
      canUndo: false,
      canRedo: false,
    };
    state.restoreSnapshot(snapshot);
    if (savedHistory) {
      history.importSnapshot(savedHistory as ReturnType<typeof history.exportSnapshot>);
    } else {
      history.clear(state.getSnapshot());
    }
    state.setHistoryFlags(history.canUndo(), history.canRedo());
    if (previousFileId !== tab.fileId) {
      eventBus.emit('file:currentChanged', { fileId: tab.fileId });
    }
    eventBus.emit('schema:changed', { schema: snapshot.schema });
  };

  const syncEditorStateToTab = (tab: TabState, currentState: EditorState): void => {
    if (
      !isFileTabState(tab) ||
      isFileTabUnavailable(tab) ||
      currentState.getCurrentFileId() !== tab.fileId
    ) {
      return;
    }
    const snapshot = currentState.getSnapshot();
    const session = getSessionSnapshot(tab.fileId);
    if (!session) {
      return;
    }

    // Save per-tab history snapshot before switching away
    tabManager.saveHistorySnapshot(tab.fileId, history.exportSnapshot());

    if (session.owner === 'renderer') {
      sessions.markDirty(tab.fileId, snapshot.isDirty);
      tabManager.updateTab(tab.fileId, {
        isDirty: snapshot.isDirty,
      });
      return;
    }
    const schema = currentState.getSchema();
    sessions.updateWorkingContent(tab.fileId, schema, snapshot.isDirty);
    tabManager.updateTab(tab.fileId, {
      selectedNodeId: snapshot.selectedNodeId,
      isDirty: snapshot.isDirty,
    });
  };

  const restoreEmptyEditor = async (): Promise<void> => {
    const previousFileId = state.getCurrentFileId();
    const snapshot: EditorStateSnapshot = {
      schema: createEmptySchema(),
      isDirty: false,
      canUndo: false,
      canRedo: false,
    };
    state.restoreSnapshot(snapshot);
    history.clear(state.getSnapshot());
    state.setHistoryFlags(false, false);
    if (previousFileId) {
      eventBus.emit('file:currentChanged', {});
    }
    eventBus.emit('schema:changed', { schema: snapshot.schema });
  };

  commands.register({
    id: 'workbench.openView',
    label: 'Open Workbench View',
    recordHistory: false,
    async execute(currentState, args) {
      const { viewId, label, activate, preview, instanceId, params } =
        extractWorkbenchOpenArgs(args);
      if (activate) activationVersion += 1;
      const tabId = createWorkbenchTabId(viewId, instanceId);
      const existingTab = tabManager.getTab(tabId);

      if (activate) {
        const currentTab = tabManager.getActiveTab();
        if (currentTab && currentTab.fileId !== tabId) {
          syncEditorStateToTab(currentTab, currentState);
        }
      }

      const openResult = tabManager.openWorkbenchTab(
        viewId,
        {
          fileName: label,
          isDirty: false,
          ...(instanceId ? { instanceId } : {}),
          ...(params ? { params } : {}),
        },
        { activate, preview },
      );

      if (openResult.replacedFileId) {
        releaseClosedFile(openResult.replacedFileId);
      }
      if (!existingTab) {
        eventBus.emit('tab:opened', { fileId: tabId });
      }
      if (!activate) {
        return;
      }

      const openedTab = tabManager.getTab(tabId);
      if (!openedTab) {
        return;
      }
      await restoreEditorForTab(openedTab);
      eventBus.emit('tab:activated', { fileId: tabId });
    },
  });

  commands.register({
    id: 'tab.open',
    label: 'Open Tab',
    recordHistory: false,
    async execute(currentState, args) {
      const {
        fileId: requestedId,
        activate,
        preview,
        replacePreviewFileId,
      } = extractTabOpenArgs(args);
      const input = isRecord(args) ? args : {};
      const version = activate ? ++activationVersion : activationVersion;
      const existingTab =
        tabManager.getTab(requestedId) ??
        tabManager
          .getTabs()
          .find((tab) => isFileTabState(tab) && tab.openedFromFileId === requestedId);
      const fileId = existingTab?.fileId ?? requestedId;
      const activateTarget = async (tab: TabState) => {
        const currentTab = tabManager.getActiveTab();
        if (currentTab && currentTab.fileId !== tab.fileId)
          syncEditorStateToTab(currentTab, currentState);
        // Publish the target identity before restoring its document.
        tabManager.activateTab(tab.fileId);
        await restoreEditorForTab(tab);
        eventBus.emit('tab:activated', { fileId: tab.fileId });
      };
      if (existingTab) {
        if (
          isFileTabState(existingTab) &&
          isDocType(input.docType) &&
          input.docType !== existingTab.docType
        ) {
          tabManager.updateTab(fileId, { docType: input.docType });
        }
        if (!preview) tabManager.pinTab(fileId);
        if (activate) await activateTarget(existingTab);
        if (
          isWorkbenchTabState(existingTab) ||
          (!isFileTabUnavailable(existingTab) && sessions.getSession(fileId))
        )
          return;
      }
      const pendingLoad = loads.get(fileId);
      if (pendingLoad) {
        if (activate) {
          pendingLoad.version = version;
          pendingLoad.activate = true;
        }
        if (!preview) pendingLoad.preview = false;
        return pendingLoad.promise;
      }
      if (!vfs || !projectId)
        throw createEditorCoreDisplayError(
          'VFS not configured, cannot open tab',
          'fs.openUnavailable',
          {},
        );

      if (typeof input.resolveFile === 'function') {
        resolvers.set(
          fileId,
          input.resolveFile as () => Promise<{ fileId: string; content?: FileContent }>,
        );
      }
      const load = { promise: Promise.resolve<unknown>(undefined), version, activate, preview };
      loads.set(fileId, load);
      const alive = () => !disposed && loads.get(fileId) === load;
      load.promise = (async () => {
        try {
          const node = existingTab
            ? {
                name: existingTab.fileName,
                path: isFileTabState(existingTab) ? existingTab.filePath : fileId,
                docType: isFileTabState(existingTab) ? existingTab.docType : ('page' as DocType),
              }
            : typeof input.fileName === 'string' &&
                typeof input.filePath === 'string' &&
                typeof input.docType === 'string'
              ? {
                  name: input.fileName,
                  path: input.filePath,
                  docType: input.docType as DocType,
                }
              : await vfs.getNode(projectId, fileId);
          if (!alive() || (!existingTab && load.activate && load.version !== activationVersion))
            return;
          const shouldActivate = load.activate && load.version === activationVersion;
          if (!node)
            throw createEditorCoreDisplayError(
              `File node not found: ${fileId}`,
              'fs.fileNotFound',
              { fileId: fileId },
            );
          if (shouldActivate && !existingTab) {
            const currentTab = tabManager.getActiveTab();
            if (currentTab) syncEditorStateToTab(currentTab, currentState);
          }
          const result = tabManager.openTab(
            fileId,
            {
              fileName: node.name,
              filePath: node.path,
              docType: node.docType ?? 'page',
              isDirty: false,
              loadState: 'loading',
            },
            {
              activate: shouldActivate,
              preview: load.preview,
              ...(replacePreviewFileId ? { replacePreviewFileId } : {}),
            },
          );
          if (result.replacedFileId) releaseClosedFile(result.replacedFileId);
          tabManager.updateTab(fileId, { loadState: 'loading', loadError: undefined });
          if (result.opened) eventBus.emit('tab:opened', { fileId });
          if (tabManager.getActiveTabId() === fileId)
            await restoreEditorForTab(tabManager.getTab(fileId)!);
          if (shouldActivate && result.opened) eventBus.emit('tab:activated', { fileId });
          await beforeFileLoad?.();
          if (!alive()) return;
          const resolved: { fileId: string; content?: FileContent } = await (resolvers.get(
            fileId,
          )?.() ?? Promise.resolve({ fileId }));
          const targetId = resolved.fileId;
          if (!alive()) return;
          const existingSession = sessions.getSession(targetId);
          const content =
            existingSession?.workingContent ??
            resolved.content ??
            (await vfs.readFile(projectId, targetId));
          if (!alive()) return;
          const targetNode = await vfs.getNode(projectId, targetId);
          if (!alive()) return;
          if (!targetNode)
            throw createEditorCoreDisplayError(
              `File node not found: ${targetId}`,
              'fs.fileNotFound',
              { fileId: targetId },
            );
          const docType = targetNode.docType ?? 'page';
          validateFileContent(docType, content);
          const session =
            existingSession ?? sessions.ensureSession({ fileId: targetId, docType, content });
          const readyTab = {
            ...tabManager.getTab(fileId)!,
            kind: 'file' as const,
            fileId: targetId,
            fileName: targetNode.name,
            filePath: targetNode.path,
            docType,
            isDirty: session.dirty,
            loadState: 'ready' as const,
            loadError: undefined,
          };
          if (targetId !== fileId) {
            // A resolved resource supersedes any older direct load for that resource.
            loads.delete(targetId);
            tabManager.resolveLoadingTab(fileId, { ...readyTab, openedFromFileId: fileId });
            releaseClosedFile(fileId);
            eventBus.emit('tab:opened', { fileId: targetId });
          } else {
            tabManager.updateTab(fileId, {
              fileName: readyTab.fileName,
              filePath: readyTab.filePath,
              docType,
              isDirty: session.dirty,
              loadState: 'ready',
              loadError: undefined,
            });
          }
          // An earlier request can complete in the background, but never reactivate itself.
          if (tabManager.getActiveTabId() === targetId) {
            await restoreEditorForTab(tabManager.getTab(targetId)!);
          }
        } catch (error) {
          if (!alive()) return;
          tabManager.updateTab(fileId, {
            loadState: 'error',
            loadError: error instanceof Error ? error.message : String(error),
          });
          throw error;
        } finally {
          if (loads.get(fileId) === load) loads.delete(fileId);
        }
      })();
      return load.promise;
    },
  });

  commands.register({
    id: 'tab.openStreamingDocument',
    label: 'Open Streaming Document',
    recordHistory: false,
    async execute(currentState, args) {
      const {
        fileId,
        filePath,
        fileName,
        docType,
        content,
        activate,
        preview,
        isGenerating,
        readOnlyReason,
        generationUpdatedAt,
      } = extractStreamingDocumentOpenArgs(args);
      if (activate) activationVersion += 1;
      const existingTab = tabManager.getTab(fileId);
      const existingSession = sessions.getSession(fileId);

      loads.delete(fileId);

      if (existingSession) {
        sessions.updateWorkingContent(fileId, content, false);
      } else {
        sessions.ensureSession({
          fileId,
          docType,
          content,
          dirty: false,
        });
      }

      if (activate) {
        const currentTab = tabManager.getActiveTab();
        if (currentTab && currentTab.fileId !== fileId) {
          syncEditorStateToTab(currentTab, currentState);
        }
      }

      if (existingTab) {
        tabManager.updateTab(fileId, {
          filePath,
          fileName,
          docType,
          isDirty: false,
          isGenerating,
          readOnlyReason,
          generationUpdatedAt,
          loadState: 'ready',
          loadError: undefined,
        });
        if (activate) {
          await restoreEditorForTab(tabManager.getTab(fileId)!);
          tabManager.activateTab(fileId);
          eventBus.emit('tab:activated', { fileId });
        }
      } else {
        const openResult = tabManager.openTab(
          fileId,
          {
            filePath,
            docType,
            fileName,
            isDirty: false,
            isGenerating,
            readOnlyReason,
            generationUpdatedAt,
          },
          { activate, preview },
        );
        if (openResult.replacedFileId) {
          releaseClosedFile(openResult.replacedFileId);
        }
        eventBus.emit('tab:opened', { fileId });
        if (activate) {
          await restoreEditorForTab(tabManager.getTab(fileId)!);
          eventBus.emit('tab:activated', { fileId });
        }
      }

      const syncedTab = tabManager.getTab(fileId);
      eventBus.emit('tab:stateChanged', {
        fileId,
        isDirty: syncedTab?.isDirty ?? false,
        ...(syncedTab && isFileTabState(syncedTab) && syncedTab.isPreview !== undefined
          ? { isPreview: syncedTab.isPreview }
          : {}),
        ...(syncedTab?.isGenerating !== undefined ? { isGenerating: syncedTab.isGenerating } : {}),
        ...(syncedTab?.readOnlyReason ? { readOnlyReason: syncedTab.readOnlyReason } : {}),
        ...(syncedTab?.generationUpdatedAt !== undefined
          ? { generationUpdatedAt: syncedTab.generationUpdatedAt }
          : {}),
      });
      return { opened: true };
    },
  });

  commands.register({
    id: 'tab.pin',
    label: 'Pin Tab',
    recordHistory: false,
    async execute(_currentState, args) {
      const fileId = extractOptionalTabFileIdFromArgs(args, tabManager.getActiveTabId());
      if (!fileId) return { pinned: false };
      const existingTab = tabManager.getTab(fileId);
      if (!existingTab || !existingTab.isPreview) return { pinned: false };
      tabManager.pinTab(fileId);
      eventBus.emit('tab:stateChanged', {
        fileId,
        isDirty: existingTab.isDirty,
        isPreview: false,
        ...(isFileTabState(existingTab) && existingTab.isGenerating !== undefined
          ? { isGenerating: existingTab.isGenerating }
          : {}),
        ...(isFileTabState(existingTab) && existingTab.readOnlyReason
          ? { readOnlyReason: existingTab.readOnlyReason }
          : {}),
        ...(isFileTabState(existingTab) && existingTab.generationUpdatedAt !== undefined
          ? { generationUpdatedAt: existingTab.generationUpdatedAt }
          : {}),
      });
      return { pinned: true };
    },
  });

  commands.register({
    id: 'tab.close',
    label: 'Close Tab',
    recordHistory: false,
    async execute(currentState, args) {
      if (!isRecord(args) || typeof args.fileId !== 'string') {
        throw new Error('tab.close expects args: { fileId }');
      }
      const fileId = args.fileId;
      const expectedSessionContent = extractExpectedSessionContent(args);
      if (
        expectedSessionContent !== undefined &&
        !sameContent(sessions.getSession(fileId)?.workingContent, expectedSessionContent)
      )
        return { closed: false, reason: 'session-changed' };
      const wasActive = tabManager.getActiveTabId() === fileId;
      if (wasActive) activationVersion += 1;

      tabManager.closeTab(fileId);
      releaseClosedFile(fileId);

      if (wasActive) {
        const nextTab = tabManager.getActiveTab();
        if (nextTab) {
          await restoreEditorForTab(nextTab);
          eventBus.emit('tab:activated', { fileId: nextTab.fileId });
        } else {
          await restoreEmptyEditor();
        }
      }
      if (expectedSessionContent !== undefined) return { closed: true };
    },
  });

  commands.register({
    id: 'tab.activate',
    label: 'Activate Tab',
    recordHistory: false,
    async execute(currentState, args) {
      if (!isRecord(args) || typeof args.fileId !== 'string') {
        throw new Error('tab.activate expects args: { fileId }');
      }
      const fileId = args.fileId;
      const tab = tabManager.getTab(fileId);
      if (!tab) return;
      activationVersion += 1;

      const currentTab = tabManager.getActiveTab();
      if (currentTab && currentTab.fileId !== fileId) {
        syncEditorStateToTab(currentTab, currentState);
      }

      tabManager.activateTab(fileId);
      await restoreEditorForTab(tab);
      eventBus.emit('tab:activated', { fileId });
    },
  });

  commands.register({
    id: 'tab.syncState',
    label: 'Sync Tab State',
    recordHistory: false,
    async execute(_currentState, args) {
      const incomingFileId = extractFileIdFromArgs(args);
      const existingTab = tabManager.getTab(incomingFileId);
      if (!existingTab || isFileTabUnavailable(existingTab)) {
        return { synced: false };
      }
      if (isWorkbenchTabState(existingTab)) {
        if (!isRecord(args) || typeof args.isDirty !== 'boolean') {
          return { synced: false };
        }
        tabManager.updateTab(incomingFileId, { isDirty: args.isDirty });
        if (existingTab.isDirty !== args.isDirty) {
          eventBus.emit('tab:dirtyChanged', { fileId: incomingFileId, isDirty: args.isDirty });
        }
        return { synced: true };
      }
      if (!isFileTabState(existingTab)) {
        return { synced: false };
      }
      const {
        fileId,
        schema,
        selectedNodeId,
        isDirty,
        isGenerating,
        readOnlyReason,
        generationUpdatedAt,
      } = extractTabSyncStateArgs(args, existingTab.docType);
      const session = getSessionSnapshot(fileId);
      if (!session) {
        return { synced: false };
      }
      if (schema !== undefined) {
        // Renderer schema echoes (replaceDocument → onSchemaChange) re-report the
        // same body; skipping them keeps the revision stable across saves so the
        // save acknowledgement is not beaten into a false dirty state.
        if (sameContent(session.workingContent, schema)) {
          if (typeof isDirty === 'boolean') sessions.markDirty(fileId, isDirty);
        } else {
          sessions.updateWorkingContent(fileId, schema, isDirty ?? session.dirty);
        }
      } else if (typeof isDirty === 'boolean') {
        sessions.markDirty(fileId, isDirty);
      }

      const patch: TabStatePatch = {
        ...(selectedNodeId !== undefined ? { selectedNodeId } : {}),
        ...(isDirty !== undefined ? { isDirty } : {}),
        ...(isGenerating !== undefined ? { isGenerating } : {}),
        ...(Object.prototype.hasOwnProperty.call(args as object, 'readOnlyReason')
          ? { readOnlyReason }
          : {}),
        ...(generationUpdatedAt !== undefined ? { generationUpdatedAt } : {}),
      };
      tabManager.updateTab(fileId, patch);

      const dirtyChanged = typeof isDirty === 'boolean' && existingTab.isDirty !== isDirty;
      const syncedTab = tabManager.getTab(fileId);
      if (!syncedTab) {
        return { synced: false };
      }
      if (session.owner === 'renderer') {
        syncRendererTabCache(fileId);
      }

      if (tabManager.getActiveTabId() === fileId) {
        // Lightweight state refresh for the active tab — do NOT call
        // restoreEditorForTab here, as that would clear/import history.
        // tab.syncState is an incremental update, not a tab switch.
        if (session.owner !== 'renderer' && schema !== undefined) {
          state.restoreSnapshot({
            ...state.getSnapshot(),
            schema: schema as PageSchema,
            isDirty: isDirty ?? session.dirty,
            ...(selectedNodeId !== undefined ? { selectedNodeId } : {}),
          });
        } else if (typeof isDirty === 'boolean') {
          state.setDirty(isDirty);
        }
      }

      if (dirtyChanged) {
        eventBus.emit('tab:dirtyChanged', { fileId, isDirty });
      }
      eventBus.emit('tab:stateChanged', {
        fileId,
        isDirty: syncedTab.isDirty,
        ...(isFileTabState(syncedTab) && syncedTab.isPreview !== undefined
          ? { isPreview: syncedTab.isPreview }
          : {}),
        ...(syncedTab.isGenerating !== undefined ? { isGenerating: syncedTab.isGenerating } : {}),
        ...(syncedTab.readOnlyReason ? { readOnlyReason: syncedTab.readOnlyReason } : {}),
        ...(syncedTab.generationUpdatedAt !== undefined
          ? { generationUpdatedAt: syncedTab.generationUpdatedAt }
          : {}),
      });
      return { synced: true };
    },
  });

  commands.register({
    id: 'tab.reloadFromVfs',
    label: 'Reload Tab From VFS',
    recordHistory: false,
    async execute(currentState, args) {
      const {
        fileId,
        content: suppliedContent,
        source,
        force,
        expectedSessionContent,
      } = extractTabReloadFromVfsArgs(args);
      const existingTab = tabManager.getTab(fileId);
      if (!existingTab || !isFileTabState(existingTab)) {
        return { reloaded: false, reason: 'not-open' };
      }
      if (!vfs || !projectId) {
        throw createEditorCoreDisplayError(
          'VFS not configured, cannot reload tab',
          'fs.reloadUnavailable',
          {},
        );
      }
      const initialSession = sessions.getSession(fileId);
      const initialContent = structuredClone(initialSession?.workingContent);
      const initialPersistedContent = structuredClone(initialSession?.persistedContent);
      const isDirty = () =>
        Boolean(
          tabManager.getTab(fileId)?.isDirty ||
          sessions.getSession(fileId)?.dirty ||
          (state.getCurrentFileId() === fileId && state.getIsDirty()),
        );
      if (
        expectedSessionContent !== undefined &&
        !sameContent(initialContent, expectedSessionContent)
      ) {
        return { reloaded: false, reason: 'session-changed' };
      }
      const node = await vfs.getNode(projectId, fileId);
      if (!node || node.type !== 'file') {
        if (!force && isDirty()) {
          externalConflict(fileId);
          return { reloaded: false, reason: 'external-conflict' };
        }
        throw createEditorCoreDisplayError(`File node not found: ${fileId}`, 'fs.fileNotFound', {
          fileId: fileId,
        });
      }
      const docType = node.docType ?? existingTab.docType ?? 'page';
      const versioned =
        suppliedContent === undefined && docType === 'tableDesign' && vfs.readFileVersioned
          ? await vfs.readFileVersioned(projectId, fileId)
          : undefined;
      const content =
        suppliedContent ?? versioned?.content ?? (await vfs.readFile(projectId, fileId));
      validateFileContent(docType, content);

      if (
        !tabManager.getTab(fileId) ||
        sessions.getSession(fileId) !== initialSession ||
        ((force || expectedSessionContent !== undefined) &&
          !sameContent(sessions.getSession(fileId)?.workingContent, initialContent))
      ) {
        return { reloaded: false, reason: 'session-changed' };
      }
      // The VFS identifies a normalization only after validating its file and
      // revision receipt. It must also belong to this session's saved baseline.
      const contentAcknowledged =
        !force &&
        Boolean(
          versioned?.acknowledgedNormalization &&
          sameContent(
            initialPersistedContent,
            versioned.acknowledgedNormalization.submittedContent,
          ) &&
          sameContent(
            initialSession?.persistedContent,
            versioned.acknowledgedNormalization.submittedContent,
          ),
        );
      if (!force) {
        if (isDirty()) {
          if (contentAcknowledged && versioned?.acknowledgedNormalization)
            sessions.acknowledgeNormalizedContent(
              fileId,
              versioned.acknowledgedNormalization.submittedContent,
              content,
            );
          // A save can broadcast before its local session acknowledgement. Its echo
          // must not be mistaken for a competing edit or replace newer typing.
          const pendingContent = writingContent.get(fileId);
          if (
            initialSession &&
            !sameContent(content, initialSession.persistedContent) &&
            !(pendingContent !== undefined && sameContent(content, pendingContent))
          ) {
            const pendingSave = saves.get(fileId);
            if (
              pendingSave &&
              suppliedContent === undefined &&
              expectedSessionContent === undefined
            ) {
              // A normalized local echo is identifiable after its save returns.
              // Keep identical echoes immediate; recheck different bodies without losing the notification.
              await Promise.allSettled([pendingSave]);
              const latestContent = await vfs.readFile(projectId, fileId);
              const latestSession = sessions.getSession(fileId);
              if (latestSession && sameContent(latestContent, latestSession.persistedContent))
                return { reloaded: false, reason: 'unchanged' };
              return commands.execute('tab.reloadFromVfs', args);
            }
            externalConflict(fileId);
            return { reloaded: false, reason: 'external-conflict' };
          }
          if (contentAcknowledged)
            eventBus.emit('file:saved', {
              fileId,
              source: source ?? 'external',
              contentAcknowledged: true,
            });
          return { reloaded: false, reason: 'dirty' };
        }
        if (!sameContent(sessions.getSession(fileId)?.workingContent, initialContent))
          return { reloaded: false, reason: 'session-changed' };
      }

      const currentTab = tabManager.getActiveTab();
      if (currentTab && currentTab.fileId !== fileId) {
        syncEditorStateToTab(currentTab, currentState);
      }

      sessions.ensureSession({ fileId, docType, content });
      sessions.replacePersistedContent(fileId, content);
      if (contentAcknowledged)
        eventBus.emit('file:saved', {
          fileId,
          source: source ?? 'external',
          contentAcknowledged: true,
        });
      if (!contentAcknowledged) tabManager.clearHistorySnapshot(fileId);
      tabManager.updateTab(fileId, {
        filePath: node.path,
        docType,
        fileName: node.name,
        isDirty: false,
      });

      if (tabManager.getActiveTabId() === fileId) {
        const latestTab = tabManager.getTab(fileId);
        if (latestTab) {
          await restoreEditorForTab(latestTab);
        }
      }

      if (existingTab.isDirty) {
        eventBus.emit('tab:dirtyChanged', { fileId, isDirty: false });
      }
      const reloadedTab = tabManager.getTab(fileId);
      eventBus.emit('tab:stateChanged', {
        fileId,
        isDirty: reloadedTab?.isDirty ?? false,
        ...(reloadedTab && isFileTabState(reloadedTab) && reloadedTab.isPreview !== undefined
          ? { isPreview: reloadedTab.isPreview }
          : {}),
        ...(reloadedTab?.isGenerating !== undefined
          ? { isGenerating: reloadedTab.isGenerating }
          : {}),
        ...(reloadedTab?.readOnlyReason ? { readOnlyReason: reloadedTab.readOnlyReason } : {}),
        ...(reloadedTab?.generationUpdatedAt !== undefined
          ? { generationUpdatedAt: reloadedTab.generationUpdatedAt }
          : {}),
      });
      if (!contentAcknowledged)
        eventBus.emit('file:saved', { fileId, source: source ?? 'external' });
      return { reloaded: true };
    },
  });

  commands.register({
    id: 'tab.closeOthers',
    label: 'Close Other Tabs',
    recordHistory: false,
    async execute(currentState, args) {
      activationVersion += 1;
      if (!isRecord(args) || typeof args.fileId !== 'string') {
        throw new Error('tab.closeOthers expects args: { fileId }');
      }
      const fileId = args.fileId;
      const closedIds = tabManager
        .getTabs()
        .map((t) => t.fileId)
        .filter((id) => id !== fileId);

      const currentActiveId = tabManager.getActiveTabId();
      if (currentActiveId === fileId) {
        syncEditorStateToTab({ ...tabManager.getTab(fileId)!, fileId }, currentState);
      }

      tabManager.closeOtherTabs(fileId);

      for (const closedId of closedIds) {
        releaseClosedFile(closedId);
      }

      if (currentActiveId !== fileId) {
        const tab = tabManager.getTab(fileId);
        if (tab) {
          await restoreEditorForTab(tab);
          eventBus.emit('tab:activated', { fileId });
        }
      }
    },
  });

  commands.register({
    id: 'tab.closeAll',
    label: 'Close All Tabs',
    recordHistory: false,
    async execute(currentState) {
      activationVersion += 1;
      void currentState;
      const closedIds = tabManager.getTabs().map((t) => t.fileId);
      tabManager.closeAllTabs();
      for (const closedId of closedIds) {
        releaseClosedFile(closedId);
      }
      await restoreEmptyEditor();
    },
  });

  commands.register({
    id: 'tab.closeSaved',
    label: 'Close Saved Tabs',
    recordHistory: false,
    async execute(currentState) {
      activationVersion += 1;
      const currentActiveTab = tabManager.getActiveTab();
      if (currentActiveTab) {
        syncEditorStateToTab(currentActiveTab, currentState);
      }

      const previousActiveId = tabManager.getActiveTabId();
      const closedIds = tabManager
        .getTabs()
        .filter((tab) => !tab.isDirty)
        .map((tab) => tab.fileId);

      tabManager.closeSavedTabs();

      for (const closedId of closedIds) {
        releaseClosedFile(closedId);
      }

      const nextActiveTab = tabManager.getActiveTab();
      if (!nextActiveTab) {
        await restoreEmptyEditor();
        return;
      }

      if (nextActiveTab.fileId !== previousActiveId) {
        await restoreEditorForTab(nextActiveTab);
        eventBus.emit('tab:activated', { fileId: nextActiveTab.fileId });
      }
    },
  });

  const persistFileTab = async (
    currentState: EditorState,
    fileId: string,
    source: NonNullable<EditorEventMap['file:saved']['source']>,
  ): Promise<{ saved: boolean; fileId?: string }> => {
    const tab = tabManager.getTab(fileId);
    if (!tab || !isFileTabState(tab) || isFileTabUnavailable(tab)) {
      return { saved: false };
    }

    if (!vfs || !projectId) {
      throw createEditorCoreDisplayError(
        'VFS not configured, cannot save tab',
        'fs.saveUnavailable',
        {},
      );
    }

    const session = getSessionSnapshot(tab.fileId);
    if (!session) {
      throw createEditorCoreDisplayError(
        `Document session not found: ${tab.fileId}`,
        'fs.sessionNotFound',
        { fileId: tab.fileId },
      );
    }

    const isActiveTab = tabManager.getActiveTabId() === tab.fileId;
    let content = session.workingContent;
    if (session.owner === 'page-editor' && isActiveTab) {
      content = currentState.getSchema();
      sessions.updateWorkingContent(tab.fileId, content, currentState.getIsDirty());
    }

    const savingRevision = session.revision;
    let baselineContent = session.persistedContent;
    const submittedContent = content;
    let persistedContent = content;
    if (vfs.readFileVersioned && vfs.writeFileAtomic) {
      // Re-read after a CAS race, but never merge divergent bodies or retry indefinitely.
      for (let attempt = 0; ; attempt++) {
        let before;
        try {
          before = await vfs.readFileVersioned(projectId, tab.fileId);
        } catch (error) {
          if (error instanceof Error && /^File (?:content )?not found:/i.test(error.message))
            throw fileConflict(tab.fileId);
          throw error;
        }
        if (sessions.getSession(tab.fileId) !== session) return { saved: false };
        if (
          before.acknowledgedNormalization &&
          sameContent(baselineContent, before.acknowledgedNormalization.submittedContent)
        ) {
          if (sameContent(content, baselineContent)) {
            content = before.content;
          }
          baselineContent = before.content;
          sessions.acknowledgeNormalizedContent(
            tab.fileId,
            before.acknowledgedNormalization.submittedContent,
            before.content,
          );
        }
        const action = getFileSaveAction(baselineContent, content, before.content);
        if (action === 'conflict') throw fileConflict(tab.fileId);
        if (action === 'adopt-current') {
          if (
            !sameContent(before.content, submittedContent) &&
            !sameContent(session.workingContent, submittedContent) &&
            !sameContent(session.workingContent, before.content)
          ) {
            // Edits made during the read still belong to the original baseline.
            // Advancing it here would allow the next save to overwrite the newer body.
            throw fileConflict(tab.fileId);
          }
          persistedContent = before.content;
          break;
        }
        if (attempt >= 2)
          throw createEditorCoreDisplayError(
            'The file kept changing while saving. Please retry.',
            'save.concurrentUpdate',
            {},
          );
        writingContent.set(tab.fileId, content);
        try {
          const written = await vfs.writeFileAtomic(projectId, tab.fileId, content, {
            expectedLocalRevision: before.localRevision,
          });
          persistedContent = written.content;
          break;
        } catch (error) {
          if (!isFileSaveConflict(error)) throw error;
        } finally {
          writingContent.delete(tab.fileId);
        }
      }
    } else {
      await vfs.writeFile(projectId, tab.fileId, content);
    }
    if (sessions.getSession(tab.fileId) !== session) return { saved: true, fileId: tab.fileId };
    const acknowledged = sessions.acknowledgeSavedContent(
      tab.fileId,
      persistedContent,
      savingRevision,
      submittedContent,
    );
    const remainsDirty = acknowledged?.dirty ?? true;
    if (
      !remainsDirty &&
      session.owner === 'page-editor' &&
      tabManager.getActiveTabId() === tab.fileId &&
      !sameContent(currentState.getSchema(), session.workingContent)
    ) {
      // Both adopted reads and normalized write receipts can change the saved body.
      // Apply it before dirty-state notifications can echo the old page schema.
      currentState.restoreSnapshot({
        ...currentState.getSnapshot(),
        schema: session.workingContent as PageSchema,
        isDirty: false,
      });
      eventBus.emit('schema:changed', { schema: session.workingContent as PageSchema });
    }
    tabManager.markDirty(tab.fileId, remainsDirty);
    if (tabManager.getActiveTabId() === tab.fileId) {
      // The host EditorState mirrors the active tab's dirty flag for renderer
      // tabs too (tab.syncState feeds it). Leaving a stale `true` here would
      // let the state subscription and tab.reloadFromVfs's isDirty() probe
      // re-flag a cleanly saved renderer file as dirty or conflict it.
      currentState.setDirty(remainsDirty);
      if (session.owner === 'page-editor') {
        history.replaceCurrent(currentState.getSnapshot());
      }
    }
    eventBus.emit('tab:dirtyChanged', { fileId: tab.fileId, isDirty: remainsDirty });
    eventBus.emit('file:saved', { fileId: tab.fileId, source, contentAcknowledged: true });
    return { saved: true, fileId: tab.fileId };
  };

  const saveFileTab = (
    currentState: EditorState,
    fileId: string,
    source: NonNullable<EditorEventMap['file:saved']['source']>,
  ): Promise<{ saved: boolean; fileId?: string }> => {
    const previous = saves.get(fileId);
    const saving = (
      previous
        ? previous.catch(() => undefined).then(() => persistFileTab(currentState, fileId, source))
        : persistFileTab(currentState, fileId, source)
    ).catch((error: unknown) => {
      if (!disposed && isFileSaveConflict(error)) {
        const conflict = error instanceof Error ? error : fileConflict(fileId);
        eventBus.emit(
          'file:saveConflict',
          copyEditorCoreDisplayMessage({ fileId, message: conflict.message }, conflict),
        );
      }
      throw error;
    });
    saves.set(fileId, saving);
    void saving
      .finally(() => {
        if (saves.get(fileId) === saving) saves.delete(fileId);
      })
      .catch(() => undefined);
    return saving;
  };

  commands.register({
    id: 'tab.save',
    label: 'Save Current Tab',
    recordHistory: false,
    async execute(currentState, args) {
      const activeTab = tabManager.getActiveTab();
      if (!activeTab) {
        throw createEditorCoreDisplayError('No active tab to save', 'save.noActiveTab', {});
      }
      if (!isFileTabState(activeTab)) {
        return { saved: false };
      }
      const result = await saveFileTab(currentState, activeTab.fileId, extractTabSaveSource(args));
      if (!result.saved) {
        return result;
      }
      return undefined;
    },
  });

  commands.register({
    id: 'tab.saveFile',
    label: 'Save File Tab',
    recordHistory: false,
    async execute(currentState, args) {
      const { fileId, source } = extractTabSaveFileArgs(args);
      return saveFileTab(currentState, fileId, source);
    },
  });
  return () => {
    disposed = true;
    loads.clear();
    resolvers.clear();
  };
}

export function createEditor(options: CreateEditorOptions = {}): EditorInstance {
  const initialSchema = normalizePageSchemaNodeIds(options.initialSchema ?? createEmptySchema());
  const state = new EditorState(initialSchema);
  const sessions = new DocumentSessionManager();
  const history = new History<EditorStateSnapshot>(
    state.getSnapshot(),
    options.historyMaxSize === undefined ? {} : { maxSize: options.historyMaxSize },
  );
  const eventBus = new EventBus<EditorEventMap>();
  const commands = new CommandManager(state, history, eventBus);
  const fileStorage =
    options.vfs && options.projectId
      ? createVFSFileStorageAdapter(options.vfs, options.projectId)
      : (options.fileStorage ?? new MemoryFileStorageAdapter());

  registerBuiltinCommands(state, history, commands, eventBus, fileStorage);

  if (options.vfs && options.projectId) {
    registerVFSCommands(commands, eventBus, options.vfs, options.projectId, options.tabManager);
  }

  const tabManager = options.tabManager;
  let disposeTabCommands: (() => void) | undefined;
  if (tabManager) {
    disposeTabCommands = registerTabCommands(
      state,
      history,
      commands,
      eventBus,
      tabManager,
      sessions,
      options.vfs,
      options.projectId,
      options.beforeFileLoad,
    );
  }

  const unsubscribeState = tabManager
    ? state.subscribe((snapshot) => {
        const activeTabId = tabManager.getActiveTabId();
        if (!activeTabId) {
          return;
        }
        // During a tab switch, tabManager.activeTabId is already set to the
        // new tab but EditorState still holds the *previous* tab's data.
        // Skip the update when the active tab doesn't match the editor's
        // current file — restoreEditorForTab will set the correct state soon.
        if (snapshot.currentFileId && activeTabId !== snapshot.currentFileId) {
          return;
        }
        const activeTab = tabManager.getTab(activeTabId);
        if (!activeTab) {
          return;
        }
        if (!isFileTabState(activeTab) || isFileTabUnavailable(activeTab)) {
          return;
        }
        const activeSession = sessions.getSession(activeTabId);
        if (!activeSession) {
          return;
        }

        // Only sync dirty state and history flags back to TabManager.
        // Schema and selectedNodeId are synced explicitly within commands.
        if (activeSession.owner === 'renderer') {
          const dirtyChanged = activeTab.isDirty !== snapshot.isDirty;
          if (dirtyChanged) {
            sessions.markDirty(activeTabId, snapshot.isDirty);
            tabManager.updateTab(activeTabId, {
              isDirty: snapshot.isDirty,
            });
            eventBus.emit('tab:dirtyChanged', { fileId: activeTabId, isDirty: snapshot.isDirty });
          }
          return;
        }

        // For page-editor tabs, sync dirty + selectedNodeId + DocumentSession
        // (commands modify EditorState, and we need TabManager + session in sync)
        sessions.updateWorkingContent(activeTabId, snapshot.schema, snapshot.isDirty);
        const dirtyChanged = activeTab.isDirty !== snapshot.isDirty;
        if (activeTab.selectedNodeId === snapshot.selectedNodeId && !dirtyChanged) {
          return;
        }
        tabManager.updateTab(activeTabId, {
          selectedNodeId: snapshot.selectedNodeId,
          isDirty: snapshot.isDirty,
        });
        if (dirtyChanged) {
          eventBus.emit('tab:dirtyChanged', { fileId: activeTabId, isDirty: snapshot.isDirty });
        }
      })
    : undefined;

  return {
    state,
    history,
    commands,
    eventBus,
    tabManager,
    sessions,
    destroy() {
      disposeTabCommands?.();
      unsubscribeState?.();
      eventBus.clear();
    },
  };
}
