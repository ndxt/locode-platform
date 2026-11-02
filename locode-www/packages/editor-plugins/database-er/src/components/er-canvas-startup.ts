import { isMockDatabaseDocument } from '../mock-data';
import { erText } from '../i18n';
import type {
  DatabaseCompareResult,
  DatabaseERDocument,
  DatabaseSchemaBundle,
  DatabaseTableTarget,
} from '../types';

/** Let loading feedback reach a painted frame before preparing a large ER graph. */
export function waitForErCanvasPaint(): Promise<void> {
  return new Promise((resolve) => {
    let frame: number | undefined;
    const finish = () => {
      clearTimeout(timeout);
      if (frame !== undefined) cancelAnimationFrame(frame);
      resolve();
    };
    // Hidden documents can suspend animation frames; do not suspend data loading.
    const timeout = setTimeout(finish, 50);
    if (typeof requestAnimationFrame === 'function') {
      frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(finish);
      });
    }
  });
}

export interface ErCanvasResourceLoadState {
  fileId: string;
  token: number;
  status: 'loading' | 'ready' | 'error';
  message?: string | undefined;
  /** Hides only the page-level feedback. The schema remains incomplete and protected. */
  dismissed?: boolean;
  retry?:
    | { kind: 'members' }
    | { kind: 'diff'; targets: DatabaseTableTarget[]; tableName?: string };
}

/** Describe only the quality of existing responses; never infer absence or request more data. */
export function describeIncompleteSchemaRead(
  bundle: DatabaseSchemaBundle,
  resources: DatabaseERDocument['resources'],
): string | undefined {
  const problems: string[] = [];
  const parts = bundle.byResource ?? { [bundle.physical.id]: bundle };
  for (const [partId, part] of Object.entries(parts)) {
    for (const source of ['physical', 'metadata', 'draft'] as const) {
      const snapshot = part[source];
      const drift = part.physicalDrift;
      const driftStatuses = source === 'draft' ? undefined : drift.readStatusByResource;
      const driftTableStatuses = source === 'draft' ? undefined : drift.tableReadStatusByResource;
      const resourceIds = new Set([
        ...Object.keys(snapshot.readStatusByResource ?? {}),
        ...Object.keys(snapshot.tableReadStatusByResource ?? {}),
        ...Object.keys(driftStatuses ?? {}),
        ...Object.keys(driftTableStatuses ?? {}),
      ]);
      if (!resourceIds.size) resourceIds.add(partId);
      for (const resourceId of resourceIds) {
        const tableStatus =
          snapshot.tableReadStatusByResource?.[resourceId] ?? snapshot.tableReadStatus;
        const driftTableStatus =
          source === 'draft'
            ? undefined
            : (driftTableStatuses?.[resourceId]?.[source] ??
              (source === 'physical'
                ? drift.physicalTableReadStatus
                : drift.metadataTableReadStatus));
        const tables = snapshot.tables.filter(
          (table) => !table.resourceId || table.resourceId === resourceId,
        );
        const names = new Set([
          ...tables
            .filter((table) => table.readStatus === 'incomplete')
            .map((table) => table.tableName),
          ...Object.entries(tableStatus ?? {})
            .filter(([, status]) => status === 'incomplete')
            .map(([name]) => name),
          ...Object.entries(driftTableStatus ?? {})
            .filter(([, status]) => status === 'incomplete')
            .map(([name]) => name),
        ]);
        const sourceIncomplete =
          (snapshot.readStatusByResource?.[resourceId] ?? snapshot.readStatus) === 'incomplete' ||
          (source !== 'draft' &&
            (driftStatuses?.[resourceId]?.[source] ??
              (source === 'physical' ? drift.physicalReadStatus : drift.metadataReadStatus) ??
              drift.readStatus) === 'incomplete');
        if (!names.size && !sourceIncomplete) continue;
        const resourceName =
          resources?.find((resource) => resource.resourceId === resourceId)?.resourceName ??
          snapshot.name;
        const details = [...names]
          .slice(0, 5)
          .map((name) => {
            const table = tables.find((candidate) => candidate.tableName === name);
            const rawError =
              table && 'readError' in table && typeof table.readError === 'string'
                ? table.readError.trim()
                : '';
            if (!rawError) return name;
            const compactError = rawError.replace(/\s+/g, ' ').slice(0, 240);
            return `${name}（${compactError}${rawError.length > 240 ? '…' : ''}）`;
          })
          .join('、');
        problems.push(
          `${resourceName} / ${erText(`ui.schemaReadSource${source}`)}：${[
            ...(sourceIncomplete ? [erText('ui.schemaReadIncompleteSource')] : []),
            details,
            ...(names.size > 5 ? [erText('ui.schemaReadMoreTables', { value1: names.size })] : []),
          ]
            .filter(Boolean)
            .join('；')}`,
        );
      }
    }
  }
  if (!problems.length) return undefined;
  return erText('ui.incompleteDatabaseStructureRead', { value1: problems.join('；') });
}

function isDatabaseAiContextContent(
  value: unknown,
): value is { type: 'database-er-ai-context' | 'database-er-ai-table-context' } {
  return (
    Boolean(value) &&
    typeof value === 'object' &&
    ((value as { type?: unknown }).type === 'database-er-ai-context' ||
      (value as { type?: unknown }).type === 'database-er-ai-table-context')
  );
}

export function shouldDeferInitialCompareDisplay(options: {
  hasFileId: boolean;
  hasAutoDiffRun: boolean;
  document: DatabaseERDocument;
  compareResult: DatabaseCompareResult | undefined;
}) {
  if (!options.hasFileId || options.compareResult || options.hasAutoDiffRun) {
    return false;
  }
  return !isMockDatabaseDocument(options.document);
}

export function shouldRefreshLocodeResourceFromExternalContent(options: {
  hasFileId: boolean;
  isLocodeResourceFile: boolean;
  hasCommandAccess: boolean;
  content: unknown;
  previousContent: unknown;
}) {
  if (!options.hasFileId || !options.isLocodeResourceFile || !options.hasCommandAccess) {
    return false;
  }
  if (isDatabaseAiContextContent(options.content)) {
    return false;
  }
  return options.previousContent !== options.content;
}
