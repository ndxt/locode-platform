import type { ValidationIssue } from '@shenbi/schema';
import { collectDraftTableDefinitionIssues, type DraftTableDefinitionIssue } from '@shenbi/schema';
import type { DiagnosticProviderContribution } from '@shenbi/editor-plugin-api';
import { i18n } from '@shenbi/i18n/core';
import { erText } from './i18n';
import { normalizeDatabaseIdentifier, tableIdentityKey } from './table-identity';
import {
  getTableStructureStatusDescription,
  getTableStructureStatusLabel,
} from './table-structure-status';
import type { DatabaseCompareResult, DatabaseERDocument, DraftTableSnapshot } from './types';

export const DATABASE_PROBLEMS_PROVIDER_ID = 'database-er.problems';
const DIAGNOSTIC_CODE_PREFIX = `${DATABASE_PROBLEMS_PROVIDER_ID}.`;
type StructureProblemCode = 'db_meta_different' | 'db_missing' | 'metadata_missing';
export type DatabaseTableProblem = DraftTableDefinitionIssue | { code: StructureProblemCode };

export interface DatabaseTableProblems {
  readonly key: string;
  readonly nodeId: string;
  readonly resourceId?: string | undefined;
  readonly resourceName: string;
  readonly tableName: string;
  readonly tableLabelName?: string | undefined;
  readonly unsaved: boolean;
  readonly problems: readonly DatabaseTableProblem[];
}

export interface DatabaseProblemsReport {
  readonly tables: readonly DatabaseTableProblems[];
  readonly unsavedTableCount: number;
  readonly readStatus?: 'loading' | 'ready' | 'error' | undefined;
  readonly message?: string | undefined;
}

const EMPTY_REPORT: DatabaseProblemsReport = { tables: [], unsavedTableCount: 0 };
const structureProblemCodes = new Set(['db_meta_different', 'db_missing', 'metadata_missing']);
const problemOrder = (problem: DatabaseTableProblem) =>
  structureProblemCodes.has(problem.code)
    ? 0
    : problem.code === 'no_columns' || problem.code === 'missing_primary_key'
      ? 1
      : 2;

function draftForMember(
  comparison: DatabaseCompareResult | undefined,
  tableName: string,
  resourceId: string | undefined,
): DraftTableSnapshot | undefined {
  const snapshot = comparison?.draftSnapshot;
  if (!snapshot || snapshot.source === 'document' || snapshot.source === 'mock') return undefined;
  const candidates = snapshot.tables.filter(
    (table) =>
      (!resourceId || !table.resourceId || table.resourceId === resourceId) &&
      normalizeDatabaseIdentifier(table.tableName) === normalizeDatabaseIdentifier(tableName),
  );
  return candidates.length === 1 ? candidates[0] : undefined;
}

/** Project already-read structures and pending edits; this function never reads or scans resources. */
export function buildDatabaseProblemsReport(input: {
  document: DatabaseERDocument;
  compareResult?: DatabaseCompareResult | undefined;
  draftEdits?: ReadonlyMap<string, readonly unknown[]> | undefined;
  readStatus?: DatabaseProblemsReport['readStatus'];
  message?: string | undefined;
}): DatabaseProblemsReport {
  const { document, compareResult, draftEdits } = input;
  const tables: DatabaseTableProblems[] = [];
  let unsavedTableCount = 0;
  for (const node of document.nodes) {
    const resourceId =
      node.data.resourceId ??
      document.locodeResource?.serviceId ??
      (document.resources?.length === 1 ? document.resources[0]?.resourceId : undefined);
    const comparison =
      resourceId && compareResult?.byResource
        ? compareResult.byResource[resourceId]
        : compareResult;
    const tableName = node.data.tableName;
    const tableKey = normalizeDatabaseIdentifier(tableName);
    const states = comparison?.tables.filter(
      (table) =>
        (!resourceId || !table.resourceId || table.resourceId === resourceId) &&
        normalizeDatabaseIdentifier(table.tableName) === tableKey,
    );
    const state = states?.length === 1 ? states[0] : undefined;
    const problems: DatabaseTableProblem[] = [];
    if (state?.structureStatus && structureProblemCodes.has(state.structureStatus))
      problems.push({ code: state.structureStatus as StructureProblemCode });

    const edits =
      resourceId && tableKey ? draftEdits?.get(tableIdentityKey(resourceId, tableName)) : undefined;
    const draft = draftForMember(comparison, tableName, resourceId);
    if (edits) {
      unsavedTableCount++;
      const tableType = draft?.tableType ?? node.data.tableType;
      problems.push(
        ...collectDraftTableDefinitionIssues({
          columns: edits,
          ...(tableType ? { tableType } : {}),
          complete: true,
        }),
      );
    } else if (draft) {
      const tableStatus =
        (resourceId
          ? comparison?.draftSnapshot.tableReadStatusByResource?.[resourceId]?.[tableKey]
          : undefined) ?? comparison?.draftSnapshot.tableReadStatus?.[tableKey];
      problems.push(
        ...(draft.definitionIssues ??
          collectDraftTableDefinitionIssues({
            columns: draft.columns,
            ...(draft.tableType ? { tableType: draft.tableType } : {}),
            complete: draft.readStatus !== 'incomplete' && tableStatus !== 'incomplete',
          })),
      );
    }
    if (!problems.length) continue;
    const uniqueProblems = [
      ...new Map(
        problems.map((problem) => [
          `${problem.code}:${'columnIndex' in problem ? problem.columnIndex : ''}`,
          problem,
        ]),
      ).values(),
    ].sort((left, right) => problemOrder(left) - problemOrder(right));
    tables.push({
      key: node.id,
      nodeId: node.id,
      resourceId,
      resourceName:
        document.resources?.find((resource) => resource.resourceId === resourceId)?.resourceName ??
        document.locodeResource?.serviceName ??
        resourceId ??
        document.name,
      tableName,
      tableLabelName:
        typeof node.data.tableLabelName === 'string' ? node.data.tableLabelName : undefined,
      unsaved: Boolean(edits),
      problems: uniqueProblems,
    });
  }
  return { tables, unsavedTableCount, readStatus: input.readStatus, message: input.message };
}

export function getDatabaseProblemLabel(problem: DatabaseTableProblem): string {
  if (structureProblemCodes.has(problem.code))
    return getTableStructureStatusLabel(problem.code as StructureProblemCode);
  const column = 'columnName' in problem ? problem.columnName : undefined;
  const row = 'columnIndex' in problem ? (problem.columnIndex ?? 0) + 1 : undefined;
  return erText(`ui.tableProblem_${problem.code}`, { column, row });
}

export function getDatabaseProblemDescription(problem: DatabaseTableProblem): string {
  return structureProblemCodes.has(problem.code)
    ? getTableStructureStatusDescription(problem.code as StructureProblemCode)
    : getDatabaseProblemLabel(problem);
}

export function isDatabaseProblemDiagnostic(diagnostic: ValidationIssue): boolean {
  return diagnostic.code.startsWith(DIAGNOSTIC_CODE_PREFIX);
}

export function databaseProblemCount(report: DatabaseProblemsReport): number {
  return report.tables.reduce((count, table) => count + table.problems.length, 0);
}

export type DatabaseProblemLocateResult = 'located' | 'not-found' | 'cancelled' | 'unavailable';
type Locator = (
  table: DatabaseTableProblems,
) => DatabaseProblemLocateResult | Promise<DatabaseProblemLocateResult>;

/** One plugin instance owns reports and only the currently mounted renderer may locate a table. */
export class DatabaseProblems {
  private reports = new Map<string, DatabaseProblemsReport>();
  private locators = new Map<string, { locate: Locator }>();
  private listeners = new Set<() => void>();

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getReport = (fileId: string): DatabaseProblemsReport => this.reports.get(fileId) ?? EMPTY_REPORT;

  updateReport(fileId: string, report: DatabaseProblemsReport) {
    if (JSON.stringify(this.reports.get(fileId)) === JSON.stringify(report)) return;
    this.reports.set(fileId, report);
    this.notify();
  }

  clearReport(fileId: string) {
    if (this.reports.delete(fileId)) this.notify();
  }

  registerLocator(fileId: string, locate: Locator) {
    const entry = { locate };
    this.locators.set(fileId, entry);
    return () => {
      if (this.locators.get(fileId) !== entry) return;
      this.locators.delete(fileId);
      this.clearReport(fileId);
    };
  }

  async locate(fileId: string, key: string): Promise<DatabaseProblemLocateResult> {
    const table = this.getReport(fileId).tables.find((row) => row.key === key);
    if (!table) return 'not-found';
    const entry = this.locators.get(fileId);
    return entry ? await entry.locate(table) : 'unavailable';
  }

  private notify() {
    this.listeners.forEach((listener) => listener());
  }
}

export function createDatabaseProblemsProvider(
  reports: DatabaseProblems,
): DiagnosticProviderContribution {
  const identities = new WeakMap<DatabaseProblemsReport, number>();
  let nextIdentity = 0;
  return {
    id: DATABASE_PROBLEMS_PROVIDER_ID,
    docTypes: ['tableDesign'],
    subscribe: reports.subscribe,
    readReport: ({ file }) => {
      const report = reports.getReport(file.id);
      if (!identities.has(report)) identities.set(report, ++nextIdentity);
      return {
        status:
          report.readStatus === 'ready'
            ? 'ready'
            : report.readStatus === 'loading'
              ? 'checking'
              : report.readStatus === 'error'
                ? 'failed'
                : 'incomplete',
        revision: `database:${identities.get(report)}:${i18n.resolvedLanguage ?? i18n.language}`,
        issues: report.tables.flatMap((table) =>
          table.problems.map((problem) => ({
            ...databaseProblemIssue(table, problem),
            message: getDatabaseProblemDescription(problem),
            origin: {
              fileId: file.id,
              path: file.path,
              resourceId: table.resourceId,
              resourceName: table.resourceName,
              tableName: table.tableName,
              tableLabelName: table.tableLabelName,
              unsaved: table.unsaved,
            },
          })),
        ),
        details: {
          readStatus: report.readStatus ?? 'unavailable',
          message: report.message,
          tableCount: report.tables.length,
          unsavedTableCount: report.unsavedTableCount,
        },
      };
    },
    provide: ({ file }) =>
      reports
        .getReport(file.id)
        .tables.flatMap((table) =>
          table.problems.map((problem) => databaseProblemIssue(table, problem)),
        ),
  };
}

function databaseProblemIssue(
  table: DatabaseTableProblems,
  problem: DatabaseTableProblem,
): ValidationIssue {
  return {
    level: 'error',
    code: `${DIAGNOSTIC_CODE_PREFIX}${problem.code}`,
    messageKey: 'validation.reportText',
    get params() {
      return { text: getDatabaseProblemDescription(problem) };
    },
    target: {
      path: '',
      nodeId: table.nodeId,
      fieldKey: 'columnIndex' in problem ? String(problem.columnIndex ?? '') : problem.code,
    },
  };
}
