import { LocodeBackendError, type LocodeBackendClient } from './client.js';
import { validateProjectGeneration } from './projectGeneration.js';
import { isRecord } from './utils.js';

export type FileVersionKind = 'page' | 'api' | 'flow' | 'document';

export interface ProjectVersionReadInput {
  view?: 'status' | 'config' | 'history' | 'releases' | 'pending' | 'operation';
  limit?: number;
  versionId?: string;
  operationId?: string;
  idempotencyKey?: string;
}

/** Copy these fields from the reviewed native plan; never refresh them during execution. */
export interface ProjectVersionCommand {
  planId: string;
  fingerprint: string;
  expectedRevision: string;
  expectedGeneration: string;
  expectedHead: string | null;
  configRevision: string;
  idempotencyKey: string;
  note?: string;
}

export interface ProjectVersionSaveInput {
  confirmWrite?: boolean;
  command?: ProjectVersionCommand;
}

export interface ProjectVersionPublishInput extends ProjectVersionSaveInput {
  versionLabel?: string;
  note?: string;
}

export interface FileVersionReadInput {
  view?: 'history' | 'current' | 'content';
  kind: FileVersionKind;
  sourceId: string;
  limit?: number;
  commitId?: string;
}

export interface FileVersionCreateInput {
  kind: FileVersionKind;
  sourceId: string;
  confirmWrite?: boolean;
  expectedGeneration?: string;
  idempotencyKey?: string;
  note?: string;
}

const ID_FIELDS = { page: 'pageId', api: 'optApiId', flow: 'flowCode', document: 'docId' };
const STATES = new Set(['RUNNING', 'SUCCEEDED', 'FAILED', 'NEEDS_REVIEW', 'ABANDONED']);
const COMMAND_FIELDS = [
  'planId',
  'fingerprint',
  'expectedRevision',
  'expectedGeneration',
  'expectedHead',
  'configRevision',
  'idempotencyKey',
];

function invalid(message: string): never {
  throw new Error(`PROJECT_VERSION_INVALID: ${message}`);
}

function identity(value: unknown, name: string, max = 160): string {
  if (
    typeof value !== 'string' ||
    !value.trim() ||
    value.length > max ||
    /[\u0000-\u001f\u007f]/.test(value)
  )
    return invalid(`${name} is required and must contain no control characters.`);
  return value;
}

function operationId(value: unknown): string {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{22}$/.test(value))
    return invalid('operationId must be a native UUID22.');
  return value;
}

function idempotencyKey(value: unknown): string {
  if (typeof value !== 'string' || !/^[!-~]{1,64}$/.test(value))
    return invalid('The original idempotencyKey is required (1–64 printable ASCII characters).');
  return value;
}

function note(value: unknown): void {
  if (
    value !== undefined &&
    (typeof value !== 'string' || value.length > 2000 || value.includes('\0'))
  )
    invalid('note must be a string of at most 2000 characters without NUL.');
}

function limit(value: number | undefined): number {
  const count = value ?? 30;
  if (!Number.isInteger(count) || count < 1 || count > 100)
    invalid('limit must be between 1 and 100.');
  return count;
}

function fileIdentity(input: { kind: FileVersionKind; sourceId: string }): void {
  if (!Object.hasOwn(ID_FIELDS, input.kind)) invalid('kind must be page, api, flow or document.');
  identity(input.sourceId, 'sourceId');
}

function receipt(value: unknown, expectedType?: string): Record<string, unknown> {
  if (!isRecord(value) || !STATES.has(String(value.state)))
    invalid('The operation receipt is invalid.');
  operationId(value.operationId);
  if (
    typeof value.operationType !== 'string' ||
    (expectedType && value.operationType !== expectedType)
  )
    invalid('The original operation has a different operationType.');
  return value;
}

/** Thin native API adapter. It does not save editor buffers, publish domain artifacts or retry writes. */
export class LocodeProjectVersionService {
  private readonly git: string;
  private readonly versions: string;

  constructor(
    private readonly client: LocodeBackendClient,
    private readonly applicationId: string,
  ) {
    identity(applicationId, 'applicationId', 32);
    this.git = `/app/git/${encodeURIComponent(applicationId)}`;
    this.versions = `/app/version/${encodeURIComponent(applicationId)}`;
  }

  async read(input: ProjectVersionReadInput = {}): Promise<unknown> {
    switch (input.view ?? 'status') {
      case 'status':
        return this.client.request(`${this.git}/status`);
      case 'config': {
        const value = await this.client.request<unknown>(`${this.git}/config`);
        if (!isRecord(value)) invalid('The public Git configuration is invalid.');
        // Explicitly exclude tokens/ciphertexts even if a backend response gains extra fields.
        return Object.fromEntries(
          [
            'configVersion',
            'configRevision',
            'enabled',
            'repositoryUrl',
            'authType',
            'authorName',
            'authorEmail',
            'hasCredential',
          ]
            .filter((key) => Object.hasOwn(value, key))
            .map((key) => [key, value[key]]),
        );
      }
      case 'history':
        return this.client.request(`${this.git}/commits`, { query: { limit: limit(input.limit) } });
      case 'releases':
        return input.versionId === undefined
          ? this.client.request(`${this.versions}/releases`, {
              query: { limit: limit(input.limit) },
            })
          : this.client.request(
              `${this.versions}/releases/${encodeURIComponent(identity(input.versionId, 'versionId', 32))}`,
            );
      case 'pending':
        return this.client.request(`${this.versions}/operations`, { query: { pending: true } });
      case 'operation': {
        if ((input.operationId === undefined) === (input.idempotencyKey === undefined))
          invalid('Specify exactly one operationId or idempotencyKey.');
        const value =
          input.operationId === undefined
            ? await this.byKey(idempotencyKey(input.idempotencyKey))
            : await this.client.request<unknown>(
                `${this.versions}/operations/${operationId(input.operationId)}`,
              );
        if (value === null) return null;
        const operation = receipt(value);
        if (input.operationId !== undefined && operation.operationId !== input.operationId)
          invalid('Readback returned a different operation.');
        return operation;
      }
      default:
        return invalid('Unknown project version view.');
    }
  }

  async save(input: ProjectVersionSaveInput = {}): Promise<unknown> {
    if (input.confirmWrite !== true) {
      if (input.command !== undefined)
        invalid('A command is only accepted with confirmWrite:true.');
      const plan = await this.client.request<unknown>(`${this.git}/snapshot-plans`, {
        method: 'POST',
      });
      return { applicationId: this.applicationId, preview: true, plan };
    }
    return this.execute(`${this.git}/snapshots`, this.command(input.command, false), 'SNAPSHOT');
  }

  async publish(input: ProjectVersionPublishInput = {}): Promise<unknown> {
    if (input.confirmWrite !== true) {
      if (input.command !== undefined)
        invalid('A command is only accepted with confirmWrite:true.');
      const versionLabel = identity(input.versionLabel, 'versionLabel', 200);
      if (versionLabel !== versionLabel.trim())
        invalid('versionLabel must not start or end with whitespace.');
      note(input.note);
      const plan = await this.client.request<unknown>(`${this.versions}/release-plans`, {
        method: 'POST',
        body: { versionLabel, ...(input.note === undefined ? {} : { note: input.note }) },
      });
      return { applicationId: this.applicationId, preview: true, plan };
    }
    if (input.versionLabel !== undefined || input.note !== undefined)
      invalid(
        'Release execution uses the frozen plan; edit the label or note by preparing a new preview.',
      );
    return this.execute(`${this.versions}/releases`, this.command(input.command, true), 'RELEASE');
  }

  async fileRead(input: FileVersionReadInput): Promise<unknown> {
    fileIdentity(input);
    const query = { kind: input.kind, sourceId: input.sourceId };
    if ((input.view ?? 'history') === 'history') {
      const value = await this.client.request<unknown>(`${this.git}/object-history`, {
        query: { ...query, limit: limit(input.limit) },
      });
      if (
        !isRecord(value) ||
        value.kind !== input.kind ||
        value.sourceId !== input.sourceId ||
        !Array.isArray(value.commits)
      )
        invalid('Object history does not match the requested identity.');
      return value;
    }
    if (input.view === 'current') {
      const value = await this.client.request<unknown>(`${this.git}/object-current`, { query });
      if (!isRecord(value) || value.kind !== input.kind || value.sourceId !== input.sourceId)
        invalid('Current content does not match the requested identity.');
      this.nativeBody(value.body, input);
      return value;
    }
    if (input.view !== 'content') return invalid('Unknown file version view.');
    if (typeof input.commitId !== 'string' || !/^[0-9a-f]{40}$/.test(input.commitId))
      invalid('content requires a fixed 40-character commitId.');
    const commit = await this.client.request<unknown>(`${this.git}/commits/${input.commitId}`);
    if (!isRecord(commit) || commit.commitId !== input.commitId || !isRecord(commit.manifest))
      invalid('The fixed commit manifest is invalid.');
    const manifest = commit.manifest;
    if (
      manifest.sourceApplicationId !== this.applicationId ||
      manifest.snapshotType !== 'DRAFT' ||
      !Array.isArray(manifest.objects)
    )
      invalid('The commit is not a development archive for the selected project.');
    const matches = manifest.objects.filter(
      (value) =>
        isRecord(value) &&
        isRecord(value.objectKey) &&
        value.objectKey.kind === input.kind &&
        isRecord(value.sourceKey) &&
        value.sourceKey[ID_FIELDS[input.kind]] === input.sourceId,
    );
    if (matches.length !== 1 || !isRecord(matches[0]) || !Array.isArray(matches[0].definitions))
      invalid('The commit must contain exactly one matching native object.');
    const definition = this.definition(matches[0].definitions, input.kind);
    if (!Array.isArray(definition.locations) || definition.locations.length !== 1)
      invalid('The selected object must have exactly one BODY location.');
    const location = definition.locations[0];
    if (
      !isRecord(location) ||
      location.role !== 'BODY' ||
      location.pointer != null ||
      typeof location.path !== 'string' ||
      !location.path ||
      /[\\\u0000-\u001f\u007f]/.test(location.path) ||
      location.path.startsWith('/') ||
      location.path.split('/').some((part) => !part || part === '.' || part === '..')
    )
      invalid('The selected BODY location is invalid.');
    const file = await this.client.request<unknown>(`${this.git}/commits/${input.commitId}/files`, {
      query: { path: location.path },
    });
    if (!isRecord(file) || file.path !== location.path || typeof file.text !== 'string')
      invalid('The archived body response is invalid.');
    const body: unknown = JSON.parse(file.text);
    this.nativeBody(body, input);
    return {
      ...query,
      commitId: input.commitId,
      path: location.path,
      state: definition.state,
      version: definition.version,
      body,
    };
  }

  async fileCreate(input: FileVersionCreateInput): Promise<unknown> {
    fileIdentity(input);
    note(input.note);
    if (input.confirmWrite !== true) {
      const [current, status] = await Promise.all([
        this.fileRead({ kind: input.kind, sourceId: input.sourceId, view: 'current' }),
        this.read({ view: 'status' }),
      ]);
      return {
        applicationId: this.applicationId,
        preview: true,
        savedContentOnly: true,
        current,
        status,
      };
    }
    const command = {
      kind: input.kind,
      sourceId: input.sourceId,
      expectedGeneration: validateProjectGeneration(input.expectedGeneration),
      idempotencyKey: idempotencyKey(input.idempotencyKey),
      ...(input.note === undefined ? {} : { note: input.note }),
    };
    return this.execute(`${this.git}/object-commits`, command, 'SNAPSHOT');
  }

  private command(value: unknown, release: boolean): Record<string, unknown> {
    if (!isRecord(value)) return invalid('The original preview command is required.');
    const fields = release ? COMMAND_FIELDS : [...COMMAND_FIELDS, 'note'];
    if (
      Object.keys(value).some((key) => !fields.includes(key)) ||
      COMMAND_FIELDS.some((key) => !Object.hasOwn(value, key))
    )
      invalid('The command must contain only the original native plan fields and idempotencyKey.');
    if (
      typeof value.planId !== 'string' ||
      !/^[A-Za-z0-9_-]{22}$/.test(value.planId) ||
      typeof value.fingerprint !== 'string' ||
      !/^[0-9a-f]{64}$/.test(value.fingerprint)
    )
      invalid('The original planId and fingerprint are required.');
    for (const field of ['expectedRevision', 'expectedGeneration', 'configRevision'])
      validateProjectGeneration(value[field]);
    if (
      value.expectedHead !== null &&
      (typeof value.expectedHead !== 'string' || !/^[0-9a-f]{40}$/.test(value.expectedHead))
    )
      invalid('expectedHead must be the original commitId or null.');
    idempotencyKey(value.idempotencyKey);
    note(value.note);
    return { ...value };
  }

  private async byKey(key: string): Promise<unknown> {
    const response = await this.client.requestWithResponse<unknown>(`${this.versions}/operations`, {
      query: { idempotencyKey: key },
    });
    // A null Java return uses ResponseData.successResponse, whose data field can be omitted.
    if (response.businessCode === 0 && response.data == null) return null;
    if (response.data == null) invalid('An explicit native operation lookup response is required.');
    return response.data;
  }

  private async execute(
    path: string,
    command: Record<string, unknown>,
    type: 'SNAPSHOT' | 'RELEASE',
  ): Promise<unknown> {
    const key = idempotencyKey(command.idempotencyKey);
    const existing = await this.byKey(key);
    if (existing !== null) {
      const operation = receipt(existing, type);
      return this.result(operation, key, {
        existing: true,
        writeAttempted: false,
        commandVerified: false,
        message:
          'This is the original operation for this key. The current command was not executed or compared with that operation.',
      });
    }
    let accepted: Record<string, unknown>;
    try {
      accepted = receipt(
        await this.client.request<unknown>(path, {
          method: 'POST',
          body: command,
          expectedGeneration: command.expectedGeneration as string,
        }),
        type,
      );
    } catch (error) {
      // Never replay an uncertain POST, generate a new key, or claim an old receipt confirms it.
      if (error instanceof LocodeBackendError && error.failureKind === 'business') throw error;
      return this.unknown(path, command);
    }
    try {
      const operation = receipt(
        await this.client.request<unknown>(
          `${this.versions}/operations/${operationId(accepted.operationId)}`,
        ),
        type,
      );
      if (operation.operationId !== accepted.operationId)
        invalid('Readback returned a different operation.');
      return this.result(operation, key, {
        existing: false,
        writeAttempted: true,
        commandVerified: true,
      });
    } catch {
      return this.unknown(path, command, accepted.operationId as string);
    }
  }

  private result(operation: Record<string, unknown>, key: string, facts: Record<string, unknown>) {
    return {
      applicationId: this.applicationId,
      idempotencyKey: key,
      ...facts,
      state: operation.state,
      ...(operation.syncStatus === undefined ? {} : { syncStatus: operation.syncStatus }),
      operation,
    };
  }

  private unknown(path: string, command: Record<string, unknown>, operationId?: string) {
    return {
      applicationId: this.applicationId,
      idempotencyKey: command.idempotencyKey,
      state: 'UNKNOWN',
      writeAttempted: true,
      commandVerified: false,
      operation: null,
      ...(operationId === undefined ? {} : { operationId }),
      originalRequest: { path, command },
      message:
        'The write result is unconfirmed. Query the original operationId or idempotencyKey; do not repeat the write or use a new key.',
    };
  }

  private nativeBody(value: unknown, input: { kind: FileVersionKind; sourceId: string }): void {
    if (
      !isRecord(value) ||
      value.applicationId !== this.applicationId ||
      value[ID_FIELDS[input.kind]] !== input.sourceId
    )
      invalid('Native content belongs to a different project or object.');
    if (
      Object.entries(ID_FIELDS).some(
        ([kind, key]) => kind !== input.kind && Object.hasOwn(value, key),
      )
    )
      invalid('Native content has a different object type.');
    if (
      input.kind === 'document' &&
      (typeof value.docType !== 'string' ||
        !value.docType.trim() ||
        value.docType === 'workspace' ||
        value.deleted === true ||
        value.deleted === 'T' ||
        !Object.hasOwn(value, 'docContent'))
    )
      invalid('Internal, deleted or untyped documents are not file versions.');
  }

  private definition(values: unknown[], kind: FileVersionKind): Record<string, unknown> {
    if (values.some((value) => !isRecord(value))) return invalid('Invalid native definitions.');
    const definitions = values as Record<string, unknown>[];
    const preferred = definitions.filter(
      (value) => value.state === (kind === 'document' ? 'CURRENT' : 'DRAFT'),
    );
    if (preferred.length === 1) return preferred[0]!;
    if (preferred.length > 1 || kind === 'document')
      return invalid('A unique current definition is required.');
    const published = definitions.filter((value) => value.state === 'PUBLISHED');
    if (kind !== 'flow') {
      if (published.length !== 1) return invalid('A unique published definition is required.');
      return published[0]!;
    }
    if (
      !published.length ||
      published.some(
        (value) => typeof value.version !== 'string' || !/^[1-9][0-9]*$/.test(value.version),
      )
    )
      return invalid('Published workflow versions must be positive integers.');
    return published.reduce((latest, value) =>
      BigInt(value.version as string) > BigInt(latest.version as string) ? value : latest,
    );
  }
}
