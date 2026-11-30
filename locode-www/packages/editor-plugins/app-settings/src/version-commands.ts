import { createDisplayError } from '@shenbi/i18n/core';
import { i18n } from './i18n';
export const PROJECT_VERSION_COMMANDS = {
  status: 'locode.projectVersion.status',
  history: 'locode.projectVersion.history',
  commit: 'locode.projectVersion.commit',
  file: 'locode.projectVersion.file',
  diff: 'locode.projectVersion.diff',
  snapshotPlan: 'locode.projectVersion.snapshotPlan',
  snapshot: 'locode.projectVersion.snapshot',
  syncPlan: 'locode.projectVersion.syncPlan',
  sync: 'locode.projectVersion.sync',
  abandonManualSync: 'locode.projectVersion.abandonManualSync',
  releases: 'locode.projectVersion.releases',
  releasePlan: 'locode.projectVersion.releasePlan',
  release: 'locode.projectVersion.release',
  source: 'locode.projectVersion.source',
  exportPlan: 'locode.projectVersion.exportPlan',
  download: 'locode.projectVersion.download',
  upload: 'locode.projectVersion.upload',
  targetOptions: 'locode.projectVersion.targetOptions',
  importPlan: 'locode.projectVersion.importPlan',
  import: 'locode.projectVersion.import',
  importSessions: 'locode.projectVersion.importSessions',
  importSession: 'locode.projectVersion.importSession',
  saveImportDecisions: 'locode.projectVersion.saveImportDecisions',
  retryImportPublication: 'locode.projectVersion.retryImportPublication',
  createImportSession: 'locode.projectVersion.createImportSession',
  importDesignPlan: 'locode.projectVersion.importDesignPlan',
  importDesign: 'locode.projectVersion.importDesign',
  verifyImportSchema: 'locode.projectVersion.verifyImportSchema',
  abandonImportSession: 'locode.projectVersion.abandonImportSession',
  restorePlan: 'locode.projectVersion.restorePlan',
  restore: 'locode.projectVersion.restore',
  pending: 'locode.projectVersion.pending',
  cancelPendingWait: 'locode.projectVersion.cancelPendingWait',
  serverOperations: 'locode.projectVersion.serverOperations',
  resumeTracking: 'locode.projectVersion.resumeTracking',
  resolveTracking: 'locode.projectVersion.resolveTracking',
  reconcileOperation: 'locode.projectVersion.reconcileOperation',
  isolateCorruptTracking: 'locode.projectVersion.isolateCorruptTracking',
  resetTracking: 'locode.projectVersion.resetTracking',
  finishAndReload: 'locode.projectVersion.finishAndReload',
  takeOverImportSession: 'locode.projectVersion.takeOverImportSession',
  restoreImportSource: 'locode.projectVersion.restoreImportSource',
  publishAttempts: 'locode.projectVersion.publishAttempts',
  reconcilePublishAttempt: 'locode.projectVersion.reconcilePublishAttempt',
  recover: 'locode.projectVersion.recover',
  retry: 'locode.projectVersion.retry',
  abandonGitSync: 'locode.projectVersion.abandonGitSync',
  dismiss: 'locode.projectVersion.dismiss',
  endLocalTracking: 'locode.projectVersion.endLocalTracking',
  reloadWorkspace: 'locode.projectVersion.reloadWorkspace',
} as const;
/** A release rejected before the server accepted the command. */
export function releaseRejection(error: unknown) {
  const reason = (error as { payload?: { data?: { object?: unknown } } } | null)?.payload?.data
    ?.object;
  if (reason === 'RELEASE_PLAN_STALE' || reason === 'RELEASE_VERSION_REJECTED') return reason;
}
export type VersionRecord = Record<string, unknown>;
export type VersionSelection = {
  mode: 'ALL' | 'SELECTED';
  nodeIds: string[];
  objectKeys: {
    kind: string;
    portableKey: string;
  }[];
};
export function versionRecord(value: unknown): VersionRecord {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw createDisplayError(() => i18n.t('version.invalidResponse', { ns: 'pluginAppSettings' }));
  return value as VersionRecord;
}
export function versionRows(value: unknown): VersionRecord[] {
  if (!Array.isArray(value))
    throw createDisplayError(() => i18n.t('version.invalidList', { ns: 'pluginAppSettings' }));
  return value.map(versionRecord);
}
export function versionString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}
/** Read a definition's BODY path from the current manifest locations contract. */
export function versionDefinitionPath(object: VersionRecord | undefined): string {
  const definitions = versionRows(object?.definitions ?? []);
  const primary =
    definitions.find((definition) =>
      ['CURRENT', 'DRAFT'].includes(versionString(definition.state)),
    ) ?? definitions[0];
  const body = versionRows(primary?.locations ?? []).find((location) => location.role === 'BODY');
  return versionString(body?.path);
}
function importDiagnosticMatchesObject(object: VersionRecord, diagnostic: VersionRecord): boolean {
  const native = versionRecord(diagnostic.sourceKey);
  const sourceKey = versionRecord(object.sourceKey);
  return (
    diagnostic.kind === versionRecord(object.objectKey).kind &&
    Object.keys(native).length === Object.keys(sourceKey).length &&
    Object.entries(native).every(([field, value]) => sourceKey[field] === value)
  );
}
/** Resolve native diagnostic keys back to the uploaded package's portable confirmation keys. */
export function versionImportUpdateKeys(
  source: VersionRecord,
  plan: VersionRecord,
): VersionRecord[] {
  const required = versionRows(plan.diagnostics ?? []).filter(
    (row) =>
      row.code === 'update_confirmation_required' || row.code === 'rebind_confirmation_required',
  );
  return versionRows(source.objects ?? [])
    .filter((object) =>
      required.some((row) => importDiagnosticMatchesObject(object, versionRecord(row.sourceKey))),
    )
    .map((object) => versionRecord(object.objectKey));
}
export function versionImportRebindDiagnostic(
  source: VersionRecord | undefined,
  plan: VersionRecord,
  key: VersionRecord,
): VersionRecord | undefined {
  const object = versionRows(source?.objects ?? []).find((object) => {
    const objectKey = versionRecord(object.objectKey);
    return objectKey.kind === key.kind && objectKey.portableKey === key.portableKey;
  });
  return object
    ? versionRows(plan.diagnostics ?? []).find(
        (row) =>
          row.code === 'rebind_confirmation_required' &&
          importDiagnosticMatchesObject(object, versionRecord(row.sourceKey)),
      )
    : undefined;
}
