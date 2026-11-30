import type { PageSchema } from '@shenbi/schema';
import type { FSNodeMetadata } from './adapters/file-storage';

export interface Disposable {
  dispose(): void;
}

/** Verified IDE account for local history. Check again before applying asynchronous results. */
export interface IdeHistoryOwner {
  readonly environment: string;
  readonly userCode: string;
  isCurrent(): boolean;
}

export interface EditorStateSnapshot {
  schema: PageSchema;
  selectedNodeId?: string;
  currentFileId?: string;
  isDirty: boolean;
  canUndo: boolean;
  canRedo: boolean;
}

export interface EditorEventMap {
  'node:selected': { nodeId: string };
  'node:deselected': { nodeId: string };
  'schema:changed': { schema: PageSchema };
  'command:executed': { commandId: string };
  'history:pushed': void;
  'history:undo': void;
  'history:redo': void;
  'plugin:activated': { pluginId: string };
  'file:currentChanged': { fileId?: string };
  'file:opened': { fileId: string };
  'file:saved': {
    fileId: string;
    source?: 'manual' | 'auto' | 'agent' | 'external';
    contentAcknowledged?: boolean;
  };
  /** Unsaved session content is based on a draft changed by another editor. */
  'file:externalConflict': { fileId: string; message: string; readonly displayMessage?: string };
  /** A requested save needs an explicit choice between competing document bodies. */
  'file:saveConflict': { fileId: string; message: string; readonly displayMessage?: string };
  'file:deleted': { fileId: string };

  // File system events
  'fs:nodeCreated': { node: FSNodeMetadata };
  'fs:nodeDeleted': { nodeId: string; path: string };
  'fs:nodeRenamed': {
    nodeId: string;
    oldName: string;
    newName: string;
    oldPath?: string;
    node: FSNodeMetadata;
  };
  'fs:nodeMoved': {
    nodeId: string;
    oldParentId: string | null;
    newParentId: string | null;
    oldPath?: string;
    node: FSNodeMetadata;
  };
  'fs:nodeCopied': {
    sourceNodeId: string;
    targetParentId: string | null;
    root: FSNodeMetadata;
    nodes: FSNodeMetadata[];
  };
  'fs:treeChanged': undefined;
  'fs:recycleChanged': undefined;

  // Tab events
  'tab:opened': { fileId: string };
  'tab:closed': { fileId: string };
  'tab:activated': { fileId: string };
  'tab:dirtyChanged': { fileId: string; isDirty: boolean };
  'tab:stateChanged': {
    fileId: string;
    isDirty: boolean;
    isPreview?: boolean;
    isGenerating?: boolean;
    readOnlyReason?: string;
    generationUpdatedAt?: number;
  };
}
