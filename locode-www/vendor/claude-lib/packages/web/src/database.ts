import Dexie, { type Table } from 'dexie';

export interface WebWorkspaceRecord {
  id: string;
  name: string;
  root: string;
  createdAt: string;
  updatedAt: string;
}

export interface WebWorkspaceEntryRecord {
  key: string;
  workspaceId: string;
  path: string;
  parentPath: string;
  name: string;
  kind: 'file' | 'directory';
  size: number;
  mtimeMs: number;
  version: string;
  encoding?: 'utf8' | 'utf16le';
  lineEndings?: 'LF' | 'CRLF';
  contentHash?: string;
  mimeType?: string;
}

export interface WebBlobRecord {
  key: string;
  workspaceId: string;
  path: string;
  text?: string;
  bytes?: Blob;
  mimeType?: string;
}

export interface WebSessionRecord {
  sessionId: string;
  cwd?: string;
  createdAt: string;
  updatedAt: string;
  firstPrompt?: string;
  lastPrompt?: string;
  messageCount: number;
  model?: string;
  provider?: string;
  metadata?: Record<string, unknown>;
  messages: unknown[];
}

export interface WebSidechainRecord {
  agentId: string;
  sessionId?: string;
  parentUuid?: string | null;
  updatedAt: string;
  messages: unknown[];
}

export interface WebAgentMetadataRecord {
  agentId: string;
  sessionId?: string;
  updatedAt: string;
  metadata: Record<string, unknown>;
}

export interface WebAttachmentRecord {
  id: string;
  sessionId: string;
  hash: string;
  type: 'image' | 'file' | 'document';
  name: string;
  mimeType?: string;
  size: number;
  createdAt: string;
  updatedAt: string;
  sourceUri?: string;
  blobPath: string;
  textPath?: string;
  textChars: number;
  textExtracted: boolean;
  extractionError?: string;
  sessions: string[];
  summary: string;
  text?: string;
  bytes?: Blob;
}

export type WebAiRequestStatus = 'success' | 'error' | 'aborted';

export interface WebAiRequestLogRecord {
  id: string;
  sessionId?: string;
  projectId?: string;
  applicationId?: string;
  applicationName?: string;
  userCode?: string;
  userName?: string;
  cwd?: string;
  provider?: string;
  model?: string;
  startedAt: string;
  firstTokenAt?: string;
  endedAt: string;
  durationMs: number;
  firstTokenLatencyMs?: number;
  streamed: boolean;
  status: WebAiRequestStatus;
  errorMessage?: string;
  inputTokens: number;
  inputMissTokens?: number;
  outputTokens: number;
  inputCacheTokens: number;
  totalTokens: number;
  creditMultiplier: number;
  credits: number;
  inputMissCost?: number;
  inputCacheCost?: number;
  outputCost?: number;
  totalCost?: number;
  currency?: string;
  pricingMatchedModel?: string;
  stopReason?: string | null;
}

export class ClaudeWebDatabase extends Dexie {
  workspaces!: Table<WebWorkspaceRecord, string>;
  entries!: Table<WebWorkspaceEntryRecord, string>;
  blobs!: Table<WebBlobRecord, string>;
  sessions!: Table<WebSessionRecord, string>;
  sidechains!: Table<WebSidechainRecord, string>;
  agentMetadata!: Table<WebAgentMetadataRecord, string>;
  attachments!: Table<WebAttachmentRecord, string>;
  aiRequestLogs!: Table<WebAiRequestLogRecord, string>;

  constructor(name = 'claude-code-agent-web') {
    super(name);
    this.version(1).stores({
      workspaces: 'id, root, updatedAt',
      entries: 'key, workspaceId, path, parentPath, kind, updatedAt, [workspaceId+path]',
      blobs: 'key, workspaceId, path',
      sessions: 'sessionId, cwd, updatedAt, [cwd+updatedAt]',
      sidechains: 'agentId, updatedAt',
      agentMetadata: 'agentId, updatedAt',
      attachments: 'id, sessionId, hash, updatedAt, [sessionId+updatedAt]',
    });
    this.version(2).stores({
      workspaces: 'id, root, updatedAt',
      entries: 'key, workspaceId, path, parentPath, kind, updatedAt, [workspaceId+path]',
      blobs: 'key, workspaceId, path',
      sessions: 'sessionId, cwd, updatedAt, [cwd+updatedAt]',
      sidechains: 'agentId, sessionId, updatedAt',
      agentMetadata: 'agentId, sessionId, updatedAt',
      attachments: 'id, sessionId, hash, updatedAt, [sessionId+updatedAt]',
    });
    this.version(3).stores({
      workspaces: 'id, root, updatedAt',
      entries: 'key, workspaceId, path, parentPath, kind, updatedAt, [workspaceId+path]',
      blobs: 'key, workspaceId, path',
      sessions: 'sessionId, cwd, updatedAt, [cwd+updatedAt]',
      sidechains: 'agentId, sessionId, updatedAt',
      agentMetadata: 'agentId, sessionId, updatedAt',
      attachments: 'id, sessionId, hash, updatedAt, [sessionId+updatedAt]',
      aiRequestLogs:
        'id, startedAt, [provider+model+startedAt], [projectId+startedAt], [sessionId+startedAt], [status+startedAt]',
    });
  }
}

let defaultDb: ClaudeWebDatabase | undefined;

export function getDefaultClaudeWebDatabase(): ClaudeWebDatabase {
  defaultDb ??= new ClaudeWebDatabase();
  return defaultDb;
}
