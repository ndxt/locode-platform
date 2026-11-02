// ---------------------------------------------------------------------------
// RendererDocumentProvider — DocumentProvider for renderer-owned documents.
//
// Structurally compatible with CanvasRendererDocumentContext (duck typing)
// so it can be passed directly as the renderer's `documentContext` prop.
// Also implements the standard DocumentProvider interface for host-side use.
// ---------------------------------------------------------------------------

import type { FileContent, DocType } from './adapters/file-storage';
import type { DocumentProvider, DocumentProviderState } from './document-provider';
import { sameFileContent } from './file-save';

type StateListener = (state: DocumentProviderState) => void;
type SaveCallback = () => void | Promise<void>;

/**
 * Implements DocumentProvider for documents owned by a canvas renderer plugin.
 *
 * Structurally satisfies `CanvasRendererDocumentContext` (from editor-plugin-api)
 * via duck typing — no import needed. This means the provider can be passed
 * directly as a renderer's `documentContext` prop.
 *
 * The renderer calls `markDirty`, `replaceDocument`, `reportUndoRedoState`
 * to push state into this provider, which the host reads via `getState()`.
 */
export class RendererDocumentProvider implements DocumentProvider {
  readonly fileId: string;
  readonly docType: DocType;

  private isDirty = false;
  private canUndoFlag = false;
  private canRedoFlag = false;
  private document: FileContent | undefined;
  private readonly listeners = new Set<StateListener>();

  // Callback registries for host-initiated actions
  private readonly saveCallbacks = new Set<SaveCallback>();
  private readonly savedCallbacks = new Set<(content: FileContent) => void>();
  private readonly undoCallbacks = new Set<() => void>();
  private readonly redoCallbacks = new Set<() => void>();
  private workingDocumentHandlers:
    | { get: () => FileContent; replace: (content: FileContent) => void }
    | undefined;

  constructor(args: { fileId: string; docType: DocType; initialContent?: FileContent }) {
    this.fileId = args.fileId;
    this.docType = args.docType;
    this.document = args.initialContent;
  }

  // ── DocumentProvider interface ───────────────────────────

  getState(): DocumentProviderState {
    return {
      fileId: this.fileId,
      docType: this.docType,
      isDirty: this.isDirty,
      canUndo: this.canUndoFlag,
      canRedo: this.canRedoFlag,
    };
  }

  subscribe(listener: StateListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  getDocument(): FileContent | undefined {
    return this.document;
  }

  getWorkingDocument(): FileContent {
    if (!this.workingDocumentHandlers) throw new Error('当前编辑器尚未提供工作正文');
    return this.workingDocumentHandlers.get();
  }

  replaceWorkingDocument(content: FileContent): void {
    if (!this.workingDocumentHandlers) throw new Error('当前编辑器尚未提供正文替换');
    this.workingDocumentHandlers.replace(content);
  }

  registerWorkingDocumentHandlers(handlers: {
    get: () => FileContent;
    replace: (content: FileContent) => void;
  }): () => void {
    this.workingDocumentHandlers = handlers;
    return () => {
      if (this.workingDocumentHandlers === handlers) this.workingDocumentHandlers = undefined;
    };
  }

  async save(): Promise<void> {
    await Promise.all(Array.from(this.saveCallbacks, (callback) => callback()));
  }

  /** Acknowledge only persisted content; flushing a renderer is not a successful save. */
  notifySaved(content: FileContent): void {
    if (this.document !== undefined && sameFileContent(this.document, content)) this.markClean();
    for (const callback of this.savedCallbacks) callback(content);
  }

  undo(): void {
    for (const cb of this.undoCallbacks) cb();
  }

  redo(): void {
    for (const cb of this.redoCallbacks) cb();
  }

  dispose(): void {
    this.saveCallbacks.clear();
    this.savedCallbacks.clear();
    this.undoCallbacks.clear();
    this.redoCallbacks.clear();
    this.workingDocumentHandlers = undefined;
    this.listeners.clear();
  }

  // ── Renderer-facing API (structurally matches CanvasRendererDocumentContext) ──

  /** Notify dirty state change (matches CRDC.markDirty). */
  markDirty(dirty: boolean): void {
    if (this.isDirty === dirty) return;
    this.isDirty = dirty;
    this.notify();
  }

  /**
   * Clear the dirty mirror without broadcasting. The host has already
   * acknowledged the save (its session/tab/state flags are clean), so this
   * side must not lag behind: a stale `true` would be re-broadcast with the
   * next unrelated notify (e.g. an undo/redo state change) and re-flag the
   * saved file as dirty, and the markDirty same-value guard would then also
   * swallow the next genuine edit's dirty notification.
   */
  markClean(): void {
    this.isDirty = false;
  }

  /** Replace the host-visible working document (matches CRDC.replaceDocument). */
  replaceDocument(content: FileContent): void {
    this.document = content;
  }

  /** Backward-compatible alias for replaceDocument (matches CRDC.syncSchema). */
  syncSchema(content: FileContent): void {
    this.replaceDocument(content);
  }

  /** Renderer reports undo/redo availability. */
  reportUndoRedoState(state: { canUndo: boolean; canRedo: boolean }): void {
    if (this.canUndoFlag === state.canUndo && this.canRedoFlag === state.canRedo) return;
    this.canUndoFlag = state.canUndo;
    this.canRedoFlag = state.canRedo;
    this.notify();
  }

  /** Register callback for host-initiated save. Returns unsubscribe. */
  onSaveRequest(callback: SaveCallback): () => void {
    this.saveCallbacks.add(callback);
    return () => {
      this.saveCallbacks.delete(callback);
    };
  }

  onDidSave(callback: (content: FileContent) => void): () => void {
    this.savedCallbacks.add(callback);
    return () => this.savedCallbacks.delete(callback);
  }

  /** Register callback for host-initiated undo. Returns unsubscribe. */
  onUndoRequest(callback: () => void): () => void {
    this.undoCallbacks.add(callback);
    return () => {
      this.undoCallbacks.delete(callback);
    };
  }

  /** Register callback for host-initiated redo. Returns unsubscribe. */
  onRedoRequest(callback: () => void): () => void {
    this.redoCallbacks.add(callback);
    return () => {
      this.redoCallbacks.delete(callback);
    };
  }

  // ── Internal ─────────────────────────────────────────────

  private notify(): void {
    const state = this.getState();
    for (const listener of this.listeners) {
      listener(state);
    }
  }
}
