import type {
  DiagnosticProviderContribution,
  EditorDiagnostic,
  EditorDiagnosticFileContext,
  PluginBackendService,
  PluginFileSystemService,
} from '@shenbi/editor-plugin-api';
import { getFileOptionRuntimeId, projectWriteHeaders } from '@shenbi/editor-plugin-api';
import { i18n } from '@shenbi/i18n/core';
import { validateOntologyArtifacts, validateOntologySources } from '@shenbi/schema/ontology';
import { ontologyText, OntologyUiError } from './i18n';
import { record } from './model-graph';
import {
  flattenModelFiles,
  loadModelSources,
  modelFileStamp,
  modelScopeFiles,
  type ModelSource,
} from './model-sources';

export interface OntologyDiagnostic {
  severity: 'error' | 'warning' | 'info';
  code: string;
  path: string;
  message: string;
  source?: { details?: string[]; [key: string]: unknown };
  fileId?: string;
  localPath?: string;
  related?: { kind: string; id: string; localPath?: string }[];
}
export interface OntologyValidationReport {
  rulesVersion: string;
  /** Canonical input fingerprint for this local report, never an authorization token. */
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
  filesystem?: PluginFileSystemService | undefined;
  locale?: 'zh-CN' | 'en-US' | undefined;
}
export interface OntologyValidationState {
  status: 'unchecked' | 'checking' | 'complete' | 'stale' | 'failed';
  artifactStatus: 'unchecked' | 'checking' | 'complete' | 'stale' | 'failed';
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
const localeOf = (input: OntologyValidationInput) =>
  input.locale ?? ((i18n.resolvedLanguage ?? i18n.language).startsWith('en') ? 'en-US' : 'zh-CN');
function inputStamp(input: OntologyValidationInput) {
  const backend = input.backend;
  return `${[backend?.applicationId, backend?.topUnit, backend?.userCode].join('|')}|${generationStamp(backend)}|${localeOf(input)}|${input.file.id}|${canonical(input.content)}`;
}
const initialState = (): OntologyValidationState => ({
  status: 'unchecked',
  artifactStatus: 'unchecked',
  stamp: '',
  filter: 'file',
});

/** One report of current editor text plus saved VFS sources. No save, refresh or validation HTTP call. */
export class OntologyValidationController {
  private input: OntologyValidationInput | undefined;
  private moduleId: string | undefined;
  private sequence = 0;
  private inFlight:
    | { stamp: string; promise: Promise<OntologyValidationReport | undefined> }
    | undefined;
  private artifactInFlight: Promise<OntologyValidationReport | undefined> | undefined;
  private bodyDiagnostics: OntologyDiagnostic[] = [];
  private listeners = new Set<() => void>();
  private documentToken: symbol | undefined;
  private refreshVersion: string | undefined;
  private filesystem: PluginFileSystemService | undefined;
  private unsubscribeFilesystem: (() => void) | undefined;
  private sourceStamp: string | undefined;
  private artifactStamp: string | undefined;
  private observingFilesystem: Promise<void> | undefined;
  private filesystemNotificationPending = false;
  private state = initialState();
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
    const identity = (value: OntologyValidationInput | undefined) =>
      [value?.backend?.applicationId, value?.backend?.topUnit, value?.backend?.userCode].join('|');
    if (
      this.input &&
      (this.input.file.id !== input.file.id || identity(input) !== identity(this.input))
    ) {
      this.moduleId = undefined;
      this.bodyDiagnostics = [];
      this.sourceStamp = undefined;
      this.artifactStamp = undefined;
      this.state = initialState();
    }
    if (this.filesystem !== input.filesystem) {
      this.unsubscribeFilesystem?.();
      this.filesystem = input.filesystem;
      this.unsubscribeFilesystem = input.filesystem?.subscribe?.(() => {
        // Own read-through hydration also emits a workspace event. The before/after
        // revision checks protect the read; drain notifications after it completes.
        this.observeFilesystem();
      });
    }
    const stamp = inputStamp(input);
    this.input = input;
    const definition = definitionOf(input.content);
    if (record(definition?.scope) && typeof definition.scope.moduleId === 'string')
      this.moduleId = definition.scope.moduleId;
    if (stamp === this.state.stamp) return;
    this.sequence++;
    this.inFlight = undefined;
    this.artifactInFlight = undefined;
    this.update({
      stamp,
      status: this.state.report ? 'stale' : 'unchecked',
      artifactStatus: this.state.report ? 'stale' : 'unchecked',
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
  private observeFilesystem() {
    this.filesystemNotificationPending = true;
    if (
      this.observingFilesystem ||
      this.inFlight ||
      this.artifactInFlight ||
      !this.input ||
      !this.filesystem?.listTree ||
      !this.state.report
    )
      return;
    const promise = Promise.resolve()
      .then(async () => {
        while (
          this.filesystemNotificationPending &&
          !this.inFlight &&
          !this.artifactInFlight &&
          this.input &&
          this.filesystem?.listTree &&
          this.state.report
        ) {
          this.filesystemNotificationPending = false;
          const fs = this.filesystem;
          const input = this.input;
          const sequence = this.sequence;
          try {
            const files = flattenModelFiles(await fs.listTree!());
            if (this.sequence !== sequence) continue;
            const sources = modelFileStamp(
              modelScopeFiles(files, this.moduleId).filter((file) => file.id !== input.file.id),
              'ontology',
            );
            if (this.sourceStamp !== undefined && sources !== this.sourceStamp) this.invalidate();
            else if (
              this.artifactStamp !== undefined &&
              modelFileStamp(files) !== this.artifactStamp
            )
              this.update({ artifactStatus: 'stale' });
          } catch {
            if (this.sequence === sequence) this.invalidate();
          }
        }
      })
      .finally(() => {
        if (this.observingFilesystem === promise) this.observingFilesystem = undefined;
        if (this.filesystemNotificationPending) this.observeFilesystem();
      });
    this.observingFilesystem = promise;
  }
  noteRefresh(version: string | undefined) {
    if (version === undefined || version === this.refreshVersion) return;
    const previous = this.refreshVersion;
    this.refreshVersion = version;
    if (previous !== undefined) this.invalidate();
  }
  setFilter = (filter: OntologyValidationState['filter']) => {
    if (filter !== this.state.filter) this.update({ filter });
  };
  invalidate() {
    this.sequence++;
    this.inFlight = undefined;
    this.artifactInFlight = undefined;
    this.update({
      status: this.state.report ? 'stale' : 'unchecked',
      artifactStatus: this.state.report ? 'stale' : 'unchecked',
      checkedStamp: undefined,
    });
  }
  dispose() {
    this.sequence++;
    this.unsubscribeFilesystem?.();
    this.listeners.clear();
    this.input = undefined;
    this.inFlight = undefined;
    this.artifactInFlight = undefined;
    this.documentToken = undefined;
    this.filesystemNotificationPending = false;
  }
  check(force = false): Promise<OntologyValidationReport | undefined> {
    if (this.input) this.configure(this.input);
    const { stamp } = this.state;
    if (this.inFlight?.stamp === stamp) return this.inFlight.promise;
    if (!force && this.state.checkedStamp === stamp) return Promise.resolve(this.state.report);
    const input = this.input;
    if (!input) return Promise.resolve(undefined);
    const sequence = ++this.sequence;
    const active = () => sequence === this.sequence && stamp === this.state.stamp;
    const run = async () => {
      if (!active()) return undefined;
      this.artifactStamp = undefined;
      this.update({ status: 'checking', artifactStatus: 'unchecked', error: undefined });
      try {
        const definition = definitionOf(input.content);
        const sources = definition
          ? await loadModelSources(
              {
                ...(input.backend ? { backend: input.backend } : {}),
                ...(input.filesystem ? { filesystem: input.filesystem } : {}),
              },
              input.file.id,
              definition,
              (stamp, moduleId) => {
                if (active()) {
                  this.sourceStamp = stamp;
                  this.moduleId = moduleId;
                }
              },
            )
          : [
              {
                fileId: input.file.id,
                name: input.file.name ?? input.file.id,
                group: '',
                definition: input.content,
              },
            ];
        if (!active()) return undefined;
        const result = validateOntologySources(sources, { locale: localeOf(input) });
        const report: OntologyValidationReport = {
          ...result,
          inputHash: canonical(sources),
          generation: generationStamp(input.backend),
          draftRevisions: {},
          sources: result.sources.map((source) => ({
            ...source,
            definition: definitionOf(source.definition as object | string) ?? {},
          })),
        };
        this.bodyDiagnostics = report.diagnostics;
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
        if (this.filesystemNotificationPending) this.observeFilesystem();
      }
    };
    const promise = Promise.resolve().then(run);
    this.inFlight = { stamp, promise };
    return promise;
  }
  /** This is the only entry that reads implementation/requirement artifact bodies. */
  checkArtifacts(): Promise<OntologyValidationReport | undefined> {
    if (this.artifactInFlight) return this.artifactInFlight;
    const run = async () => {
      const report = await this.check(true);
      const input = this.input;
      if (!report || !input) return undefined;
      const sequence = this.sequence;
      const active = () => sequence === this.sequence && this.state.report === report;
      this.update({ artifactStatus: 'checking', error: undefined });
      try {
        const fs = input.filesystem;
        if (!fs?.listTree)
          throw new OntologyUiError(
            'modelsources.loadModelSources.theCompleteModuleFilesCannotBeReadRestore',
          );
        const before = flattenModelFiles(await fs.listTree());
        const runtimeIds = new Map<string, string>();
        for (const type of ['api', 'flow', 'page', 'mobile', 'react-page'] as const)
          for (const option of fs.queryFileOptions?.(type) ?? []) {
            const runtimeId = getFileOptionRuntimeId(option);
            if (runtimeId) runtimeIds.set(option.rawValue, runtimeId);
          }
        const result = await validateOntologyArtifacts(report.sources, {
          files: before
            .filter((file) => file.type === 'file')
            .map((file) => ({
              ...file,
              fileId: file.id,
              fileType: file.fileType ?? '',
              runtimeId: runtimeIds.get(file.id),
            })),
          readFile: (fileId) => fs.readFile(fileId),
          locale: localeOf(input),
        });
        const after = flattenModelFiles(await fs.listTree());
        if (modelFileStamp(before) !== modelFileStamp(after))
          throw new OntologyUiError(
            'modelsources.loadModelSources.moduleFilesChangedWhileLoadingReviewAgain',
          );
        if (!active()) return undefined;
        const next = { ...report, diagnostics: [...this.bodyDiagnostics, ...result.diagnostics] };
        this.artifactStamp = modelFileStamp(after);
        this.update({ report: next, artifactStatus: 'complete', error: undefined });
        return next;
      } catch (cause) {
        if (active())
          this.update({
            artifactStatus: 'failed',
            error:
              cause instanceof Error
                ? cause
                : new OntologyUiError('modelReview.run.requestFailedRetry'),
          });
        return undefined;
      }
    };
    const promise = run().finally(() => {
      if (this.artifactInFlight === promise) this.artifactInFlight = undefined;
      if (this.filesystemNotificationPending) this.observeFilesystem();
    });
    this.artifactInFlight = promise;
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
        controller.configure({
          file,
          content,
          backend: pluginContext?.backend,
          filesystem: pluginContext?.filesystem,
        });
      controller.noteRefresh(refreshVersion);
      await controller.check();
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
