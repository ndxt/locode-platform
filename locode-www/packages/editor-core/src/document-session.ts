import { isPageSchemaDocType, type FileContent, type DocType } from './adapters/file-storage';

export type DocumentOwner = 'page-editor' | 'renderer';

export interface DocumentSession {
  fileId: string;
  docType: DocType;
  owner: DocumentOwner;
  persistedContent: FileContent;
  workingContent: FileContent;
  dirty: boolean;
  revision: number;
  savedRevision: number;
}

function cloneContent<T extends FileContent>(content: T): T {
  if (typeof structuredClone === 'function') {
    return structuredClone(content);
  }
  return JSON.parse(JSON.stringify(content)) as T;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function sameContent(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true;
  if (Array.isArray(left) || Array.isArray(right)) {
    return (
      Array.isArray(left) &&
      Array.isArray(right) &&
      left.length === right.length &&
      left.every((value, index) => sameContent(value, right[index]))
    );
  }
  if (!isRecord(left) || !isRecord(right)) return false;
  const keys = Object.keys(left).filter((key) => left[key] !== undefined);
  return (
    keys.length === Object.keys(right).filter((key) => right[key] !== undefined).length &&
    keys.every(
      (key) =>
        Object.prototype.hasOwnProperty.call(right, key) && sameContent(left[key], right[key]),
    )
  );
}

function defaultOwnerForDocType(docType: DocType): DocumentOwner {
  return isPageSchemaDocType(docType) ? 'page-editor' : 'renderer';
}

export class DocumentSessionManager {
  private mutationGuard: ((fileId: string) => void) | undefined;
  private listeners = new Set<() => void>();
  setMutationGuard(guard?: (fileId: string) => void): void {
    this.mutationGuard = guard;
  }
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
  getDirtyFileIds(): string[] {
    return [...this.sessions.values()]
      .filter((session) => session.dirty)
      .map((session) => session.fileId);
  }
  private notify(): void {
    this.listeners.forEach((listener) => listener());
  }
  private sessions = new Map<string, DocumentSession>();

  ensureSession(args: {
    fileId: string;
    docType: DocType;
    content: FileContent;
    dirty?: boolean;
    owner?: DocumentOwner;
  }): DocumentSession {
    this.mutationGuard?.(args.fileId);
    const existing = this.sessions.get(args.fileId);
    if (existing) {
      return existing;
    }
    const session: DocumentSession = {
      fileId: args.fileId,
      docType: args.docType,
      owner: args.owner ?? defaultOwnerForDocType(args.docType),
      persistedContent: cloneContent(args.content),
      workingContent: cloneContent(args.content),
      dirty: args.dirty ?? false,
      revision: 0,
      savedRevision: 0,
    };
    this.sessions.set(args.fileId, session);
    this.notify();
    return session;
  }

  getSession(fileId: string): Readonly<DocumentSession> | undefined {
    return this.sessions.get(fileId);
  }

  getSessionCopy(fileId: string): DocumentSession | undefined {
    const session = this.sessions.get(fileId);
    return session
      ? {
          ...session,
          persistedContent: cloneContent(session.persistedContent),
          workingContent: cloneContent(session.workingContent),
        }
      : undefined;
  }

  /**
   * Update the working content of a session. The `content` is stored **by
   * reference** (no defensive clone) for performance. Callers MUST pass a
   * fresh/immutable object and NOT mutate it after calling this method.
   */
  updateWorkingContent(
    fileId: string,
    content: FileContent,
    dirty?: boolean,
  ): Readonly<DocumentSession> | undefined {
    const session = this.sessions.get(fileId);
    if (!session) {
      return undefined;
    }
    this.mutationGuard?.(fileId);
    session.workingContent = content;
    session.revision += 1;
    if (typeof dirty === 'boolean') {
      session.dirty = dirty;
    }
    this.notify();
    return session;
  }

  replacePersistedContent(
    fileId: string,
    content: FileContent,
  ): Readonly<DocumentSession> | undefined {
    const session = this.sessions.get(fileId);
    if (!session) {
      return undefined;
    }
    session.persistedContent = cloneContent(content);
    session.workingContent = cloneContent(content);
    session.revision += 1;
    session.savedRevision = session.revision;
    session.dirty = false;
    this.notify();
    return session;
  }

  markDirty(fileId: string, dirty: boolean): Readonly<DocumentSession> | undefined {
    const session = this.sessions.get(fileId);
    if (!session) {
      return undefined;
    }
    if (dirty) this.mutationGuard?.(fileId);
    session.dirty = dirty;
    this.notify();
    return session;
  }

  /** Advance only the saved baseline of an exactly identified normalization receipt. */
  acknowledgeNormalizedContent(
    fileId: string,
    submittedContent: FileContent,
    content: FileContent,
  ): boolean {
    const session = this.sessions.get(fileId);
    if (!session || !sameContent(session.persistedContent, submittedContent)) return false;
    session.persistedContent = cloneContent(content);
    this.notify();
    return true;
  }

  /** Acknowledge a save without discarding edits made while persistence was in flight. */
  acknowledgeSavedContent(
    fileId: string,
    content: FileContent,
    revision: number,
    submittedContent: FileContent,
  ): Readonly<DocumentSession> | undefined {
    const session = this.sessions.get(fileId);
    if (!session) return undefined;
    // A schema echo may still contain the submitted body before VFS normalization.
    // Only a real edit beyond the submitted or persisted body must remain dirty.
    if (
      session.revision === revision ||
      sameContent(session.workingContent, content) ||
      sameContent(session.workingContent, submittedContent)
    )
      return this.replacePersistedContent(fileId, content);
    session.persistedContent = cloneContent(content);
    session.savedRevision = revision;
    session.dirty = true;
    this.notify();
    return session;
  }

  removeSession(fileId: string): void {
    this.sessions.delete(fileId);
    this.notify();
  }
}
