import type {
  DiagnosticProviderContribution,
  EditorDiagnostic,
  EditorDiagnosticFileContext,
  PluginBackendService,
} from '@shenbi/editor-plugin-api';
import { projectWriteHeaders } from '@shenbi/editor-plugin-api';
import { ontologyText, OntologyUiError } from './i18n';
import { record } from './model-graph';
import type { ModelSource } from './model-sources';

export interface OntologyDiagnostic {
  severity: 'error' | 'warning' | 'info';
  code: string;
  path: string;
  message: string;
  fileId?: string;
  localPath?: string;
  related?: { kind: string; id: string; localPath?: string }[];
}
export interface OntologyValidationReport {
  rulesVersion: string;
  inputHash: string;
  generation: string;
  draftRevisions: Record<string, number>;
  definition: Record<string, unknown>;
  diagnostics: OntologyDiagnostic[];
  sources: ModelSource[];
}
export interface OntologyValidationInput {
  file: EditorDiagnosticFileContext;
  content?: object | string | undefined;
  backend?: PluginBackendService | undefined;
}
export interface OntologyValidationState {
  status: 'unchecked' | 'checking' | 'complete' | 'stale' | 'failed';
  stamp: string;
  checkedStamp?: string | undefined;
  report?: OntologyValidationReport | undefined;
  baseline?: Record<string, unknown> | undefined;
  error?: Error | undefined;
  filter: 'file' | 'module';
}

export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (record(value))
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`)
      .join(',')}}`;
  return JSON.stringify(value) ?? 'null';
}
export function definitionOf(value: object | string | undefined) {
  try {
    const parsed: unknown = typeof value === 'string' ? JSON.parse(value) : value;
    return record(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}
export function generationStamp(backend: PluginBackendService | undefined): string {
  try {
    return projectWriteHeaders(backend?.captureProjectGeneration?.())['X-Project-Generation']!;
  } catch (cause) {
    return record(cause) && typeof cause.code === 'string' ? cause.code : 'unavailable';
  }
}
function inputStamp(input: OntologyValidationInput, generation = generationStamp(input.backend)) {
  const backend = input.backend;
  return `${[backend?.applicationId, backend?.topUnit, backend?.userCode].join('|')}|${generation}|${input.file.id}|${canonical(input.content)}`;
}
function parseReport(value: unknown): OntologyValidationReport {
  if (
    !record(value) ||
    !['rulesVersion', 'inputHash', 'generation'].every(
      (key) => typeof value[key] === 'string' && Boolean(value[key]),
    ) ||
    !record(value.draftRevisions) ||
    !Object.values(value.draftRevisions).every(
      (revision) => typeof revision === 'number' && Number.isSafeInteger(revision) && revision >= 0,
    ) ||
    !record(value.definition) ||
    !Array.isArray(value.sources) ||
    !value.sources.every(
      (source) =>
        record(source) &&
        ['fileId', 'name', 'group'].every((key) => typeof source[key] === 'string') &&
        record(source.definition),
    ) ||
    !Array.isArray(value.diagnostics) ||
    !value.diagnostics.every(
      (item) =>
        record(item) &&
        ['error', 'warning', 'info'].includes(String(item.severity)) &&
        ['code', 'path', 'message'].every((key) => typeof item[key] === 'string') &&
        ['fileId', 'localPath'].every(
          (key) => item[key] === undefined || typeof item[key] === 'string',
        ),
    )
  )
    throw new OntologyUiError('modelReview.run.invalidDiagnosticResponseFormat');
  return value as unknown as OntologyValidationReport;
}

/** One workspace-owned report for the current file overlay; never persists or saves documents. */
export class OntologyValidationController {
  private input: OntologyValidationInput | undefined;
  private moduleId: string | undefined;
  private sequence = 0;
  private inFlight:
    | { stamp: string; promise: Promise<OntologyValidationReport | undefined> }
    | undefined;
  private listeners = new Set<() => void>();
  private navigator: ((item: OntologyDiagnostic) => void) | undefined;
  private documentToken: symbol | undefined;
  private refreshVersion: string | undefined;
  private state: OntologyValidationState = { status: 'unchecked', stamp: '', filter: 'file' };
  getSnapshot = () => this.state;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  private update(patch: Partial<OntologyValidationState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((listener) => listener());
  }
  configure(input: OntologyValidationInput) {
    const backend = input.backend;
    const identity = [backend?.applicationId, backend?.topUnit, backend?.userCode].join('|');
    const previous = this.input;
    const previousIdentity = [
      previous?.backend?.applicationId,
      previous?.backend?.topUnit,
      previous?.backend?.userCode,
    ].join('|');
    if (previous && (previous.file.id !== input.file.id || identity !== previousIdentity)) {
      this.moduleId = undefined;
      this.state = { status: 'unchecked', stamp: '', filter: 'file' };
    }
    const stamp = inputStamp(input);
    this.input = input;
    const definition = definitionOf(input.content);
    if (record(definition?.scope) && typeof definition.scope.moduleId === 'string')
      this.moduleId = definition.scope.moduleId;
    if (stamp === this.state.stamp) return;
    this.sequence++;
    this.inFlight = undefined;
    this.update({
      stamp,
      status: this.state.report ? 'stale' : 'unchecked',
      error: undefined,
    });
  }
  isConfigured = () => Boolean(this.input);
  hasDocument = () => Boolean(this.documentToken);
  bindDocument(input: OntologyValidationInput) {
    const token = Symbol(input.file.id);
    this.documentToken = token;
    this.configure(input);
    return () => {
      if (this.documentToken === token) this.documentToken = undefined;
    };
  }
  getModuleId = () => this.moduleId;
  noteRefresh(version: string | undefined) {
    if (version === undefined || version === this.refreshVersion) return;
    const previous = this.refreshVersion;
    this.refreshVersion = version;
    if (previous !== undefined) this.invalidate();
  }
  setNavigator(navigator: (item: OntologyDiagnostic) => void) {
    this.navigator = navigator;
    return () => {
      if (this.navigator === navigator) this.navigator = undefined;
    };
  }
  reveal = (item: OntologyDiagnostic) => this.navigator?.(item);
  setFilter = (filter: OntologyValidationState['filter']) => {
    if (filter !== this.state.filter) this.update({ filter });
  };
  invalidate() {
    this.sequence++;
    this.inFlight = undefined;
    this.update({ status: this.state.report ? 'stale' : 'unchecked', checkedStamp: undefined });
  }
  dispose() {
    this.sequence++;
    this.listeners.clear();
    this.input = undefined;
    this.inFlight = undefined;
    this.navigator = undefined;
    this.documentToken = undefined;
  }
  check(force = false): Promise<OntologyValidationReport | undefined> {
    if (this.input) this.configure(this.input);
    let { stamp } = this.state;
    if (this.inFlight?.stamp === stamp) return this.inFlight.promise;
    if (!force && this.state.checkedStamp === stamp) return Promise.resolve(this.state.report);
    const input = this.input;
    if (!input) return Promise.resolve(undefined);
    const sequence = ++this.sequence;
    const active = () => sequence === this.sequence && stamp === this.state.stamp;
    const run = async () => {
      if (!active()) return undefined;
      this.update({ status: 'checking', error: undefined });
      try {
        const backend = input.backend;
        if (!backend)
          throw new OntologyUiError(
            'modelReview.unavailable.offlineModeConnectToTheBackendBeforeRunning',
          );
        const definition = definitionOf(input.content);
        const scope = record(definition?.scope) ? definition.scope : undefined;
        if (
          !backend.applicationId ||
          !backend.topUnit ||
          (scope &&
            (scope.applicationId !== backend.applicationId || scope.topUnit !== backend.topUnit))
        )
          throw new OntologyUiError(
            'modelReview.unavailable.theModelScopeDiffersFromTheCurrentApplication',
          );
        let workspace: unknown;
        let generation: string;
        try {
          generation = projectWriteHeaders(backend.captureProjectGeneration?.())[
            'X-Project-Generation'
          ]!;
        } catch (cause) {
          if (
            !backend.captureProjectGeneration ||
            !record(cause) ||
            cause.code !== 'PROJECT_GENERATION_REQUIRED'
          )
            throw cause;
          // The existing host initializes its generation by observing a native snapshot read.
          // This bootstrap is permitted only before a generation has ever been captured.
          workspace = await backend.request<unknown>(
            `/app/workspace/${encodeURIComponent(backend.applicationId)}/snapshot`,
          );
          if (!active()) return undefined;
          generation = projectWriteHeaders(backend.captureProjectGeneration())[
            'X-Project-Generation'
          ]!;
          if (
            !record(workspace) ||
            workspace.applicationId !== backend.applicationId ||
            workspace.generation !== generation
          )
            throw new OntologyUiError('modelReview.run.workspaceRevisionInformationIsIncomplete');
          stamp = inputStamp(input, generation);
          if (this.inFlight) this.inFlight.stamp = stamp;
          this.update({ stamp });
        }
        if (!this.moduleId) {
          const app = encodeURIComponent(backend.applicationId);
          workspace ??= await backend.request<unknown>(`/app/workspace/${app}/snapshot`);
          if (!active()) return undefined;
          if (
            !record(workspace) ||
            workspace.applicationId !== backend.applicationId ||
            workspace.generation !== generation ||
            !record(workspace.fileTree) ||
            !Array.isArray(workspace.fileTree.nodes)
          )
            throw new OntologyUiError('modelReview.run.workspaceRevisionInformationIsIncomplete');
          const matches = workspace.fileTree.nodes.filter(
            (node) =>
              record(node) &&
              node.id === input.file.id &&
              node.fileType === 'ontology' &&
              !node.deletedAt,
          );
          const node = matches.length === 1 ? matches[0] : undefined;
          if (!record(node) || typeof node.remoteId !== 'string' || !node.remoteId)
            throw new OntologyUiError('modelReview.run.theModelIsNotRegisteredInTheBackend');
          const batch = await backend.request<unknown>(`/app/workspace/${app}/contents:batch`, {
            method: 'POST',
            body: [{ remoteId: node.remoteId, fileType: 'ontology' }],
          });
          if (!active()) return undefined;
          const item =
            record(batch) && Array.isArray(batch.items) && batch.items.length === 1
              ? batch.items[0]
              : undefined;
          const draft =
            record(item) && item.status === 'ok' && record(item.draft) ? item.draft : undefined;
          if (
            !draft ||
            draft.docId !== node.remoteId ||
            draft.docType !== 'ontology' ||
            draft.applicationId !== backend.applicationId ||
            typeof draft.moduleId !== 'string' ||
            !draft.moduleId
          )
            throw new OntologyUiError('modelReview.run.theBackendDraftScopeOrModelIdentityDiffers');
          this.moduleId = draft.moduleId;
        }
        const suffix = `${encodeURIComponent(backend.applicationId)}/${encodeURIComponent(this.moduleId)}`;
        const response = await backend.request<unknown>(`/app/ontology/draft/validate/${suffix}`, {
          method: 'POST',
          body: { fileId: input.file.id, content: input.content, expectedGeneration: generation },
        });
        if (!active()) return undefined;
        const report = parseReport(response);
        if (report.generation !== generation || backend.captureProjectGeneration?.() !== generation)
          throw Object.assign(
            new OntologyUiError(
              'modelReview.run.theProjectVersionChangedDuringValidationReopenThe',
            ),
            {
              code: 'PROJECT_GENERATION_CHANGED',
            },
          );
        this.update({
          status: 'complete',
          checkedStamp: stamp,
          report,
          baseline: definition,
          error: undefined,
        });
        return report;
      } catch (cause) {
        if (active())
          this.update({
            status: 'failed',
            checkedStamp: stamp,
            error:
              cause instanceof Error
                ? cause
                : new OntologyUiError('modelReview.run.requestFailedRetry'),
          });
        return undefined;
      } finally {
        if (active()) this.inFlight = undefined;
      }
    };
    // Start on a microtask so every subscriber observes the same in-flight promise.
    const promise = Promise.resolve().then(run);
    this.inFlight = { stamp, promise };
    return promise;
  }
}

export function fileDiagnostics(report: OntologyValidationReport | undefined, fileId: string) {
  return (
    report?.diagnostics.flatMap((item) => {
      if (item.fileId === fileId) return [item];
      const owner = item.related?.find(
        (related) => related.kind === 'ontology-file' && related.id === fileId,
      );
      return owner
        ? [{ ...item, fileId, ...(owner.localPath ? { localPath: owner.localPath } : {}) }]
        : [];
    }) ?? []
  );
}
export function diagnosticOwners(item: OntologyDiagnostic, sources: ModelSource[]) {
  const ids = [
    ...(item.fileId ? [item.fileId] : []),
    ...(item.related?.filter((owner) => owner.kind === 'ontology-file').map((owner) => owner.id) ??
      []),
  ];
  return [...new Set(ids)]
    .map((id) => sources.find((source) => source.fileId === id)?.name ?? id)
    .join(' / ');
}
export function createOntologyValidationProvider(store: {
  validation(fileId: string): OntologyValidationController;
  subscribeValidation(listener: () => void): () => void;
}): DiagnosticProviderContribution {
  return {
    id: 'shenbi.diagnostics.ontology',
    order: 20,
    fileTypes: ['ontology'],
    subscribe: store.subscribeValidation,
    provide: async ({ file, content, pluginContext, refreshVersion }) => {
      const controller = store.validation(file.id);
      if (!controller.hasDocument() && (content !== undefined || !controller.isConfigured()))
        controller.configure({ file, content, backend: pluginContext?.backend });
      controller.noteRefresh(refreshVersion);
      await controller.check();
      // The ontology Problems contribution displays failed/stale status and keeps the old list.
      // A transport failure is never represented as a fresh, empty successful report.
      return fileDiagnostics(controller.getSnapshot().report, file.id).map(
        (item, index): EditorDiagnostic => ({
          id: `${file.id}:${item.code}:${item.localPath ?? item.path}:${index}`,
          level: item.severity,
          code: item.code,
          message: item.message,
          file,
          schemaPath: item.localPath ?? item.path,
          chain: {
            get reference() {
              return ontologyText('validation.modelStructure');
            },
            get scope() {
              return ontologyText('validation.ontology');
            },
            page: file.name ?? file.id,
          },
        }),
      );
    },
  };
}
