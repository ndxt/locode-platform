import { create, type StoreApi, type UseBoundStore } from 'zustand';
import { DEFAULT_TABLE_DESIGN_GROUP_ID } from '@shenbi/schema';
import type { DatabaseCompareResult, DatabaseERDocument, SchemaStatus } from './types';
import { ALL_DATABASE_GROUP_ID } from './document';

interface DatabaseErState {
  activeDatabaseId: string | undefined;
  documentsByFileId: Record<string, DatabaseERDocument>;
  selectedGroupByFileId: Record<string, string>;
  compareResultsByFileId: Record<string, DatabaseCompareResult>;
  comparePanelOpenByFileId: Record<string, boolean>;
  compareFiltersByFileId: Record<string, SchemaStatus[]>;
  focusedCompareTableByFileId: Record<string, string | undefined>;
  setActiveDatabaseId: (fileId: string | undefined) => void;
  setDocument: (fileId: string, document: DatabaseERDocument) => void;
  removeDocument: (fileId: string) => void;
  setSelectedGroup: (fileId: string, groupId: string) => void;
  setCompareResult: (fileId: string, result: DatabaseCompareResult) => void;
  clearCompareResult: (fileId: string) => void;
  setComparePanelOpen: (fileId: string, open: boolean) => void;
  setCompareFilters: (fileId: string, filters: SchemaStatus[]) => void;
  setFocusedCompareTable: (fileId: string, tableName: string | undefined) => void;
}

const DEFAULT_COMPARE_FILTERS: SchemaStatus[] = [
  'synced',
  'different',
  'physical_only',
  'metadata_only',
];

interface DocumentEcho {
  content: string;
  previousContent?: string;
}

const hotData = (
  import.meta as ImportMeta & {
    hot?: {
      data: {
        databaseErStore?: UseBoundStore<StoreApi<DatabaseErState>>;
        documentEchoes?: Map<string, DocumentEcho>;
      };
    };
  }
).hot?.data;

const documentEchoes = hotData?.documentEchoes ?? new Map<string, DocumentEcho>();

/** Register before publishing so sidebar and canvas changes share the same echo guard. */
export function rememberDatabaseDocumentEcho(
  fileId: string,
  content: object,
  previousContent?: object,
): () => void {
  const previous = documentEchoes.get(fileId);
  const echo: DocumentEcho = {
    content: JSON.stringify(content),
    ...(previousContent ? { previousContent: JSON.stringify(previousContent) } : {}),
  };
  documentEchoes.set(fileId, echo);
  return () => {
    if (documentEchoes.get(fileId) !== echo) return;
    if (previous) documentEchoes.set(fileId, previous);
    else documentEchoes.delete(fileId);
  };
}

export function getDatabaseDocumentEcho(
  fileId: string,
  content: unknown,
): DocumentEcho | undefined {
  const echo = documentEchoes.get(fileId);
  return echo && echo.content === JSON.stringify(content) ? echo : undefined;
}

export function clearDatabaseDocumentEcho(fileId: string): void {
  documentEchoes.delete(fileId);
}

// Vite can retain different module timestamps in the sidebar and canvas imports.
// Its per-module hot data keeps those consumers on the same store instance.
export const useDatabaseErStore: UseBoundStore<StoreApi<DatabaseErState>> =
  hotData?.databaseErStore ??
  create<DatabaseErState>((set) => ({
    activeDatabaseId: undefined,
    documentsByFileId: {},
    selectedGroupByFileId: {},
    compareResultsByFileId: {},
    comparePanelOpenByFileId: {},
    compareFiltersByFileId: {},
    focusedCompareTableByFileId: {},
    setActiveDatabaseId: (fileId) => {
      set({ activeDatabaseId: fileId });
    },
    setDocument: (fileId, document) => {
      set((state) => ({
        documentsByFileId: {
          ...state.documentsByFileId,
          [fileId]: document,
        },
        selectedGroupByFileId:
          state.selectedGroupByFileId[fileId] &&
          (state.selectedGroupByFileId[fileId] === ALL_DATABASE_GROUP_ID ||
            document.groups.some((group) => group.id === state.selectedGroupByFileId[fileId]))
            ? state.selectedGroupByFileId
            : {
                ...state.selectedGroupByFileId,
                [fileId]: document.groups.some(
                  (group) => group.id === DEFAULT_TABLE_DESIGN_GROUP_ID,
                )
                  ? DEFAULT_TABLE_DESIGN_GROUP_ID
                  : ALL_DATABASE_GROUP_ID,
              },
        compareFiltersByFileId: state.compareFiltersByFileId[fileId]
          ? state.compareFiltersByFileId
          : {
              ...state.compareFiltersByFileId,
              [fileId]: DEFAULT_COMPARE_FILTERS,
            },
      }));
    },
    removeDocument: (fileId) => {
      clearDatabaseDocumentEcho(fileId);
      set((state) => {
        const nextDocuments = { ...state.documentsByFileId };
        delete nextDocuments[fileId];
        const nextGroups = { ...state.selectedGroupByFileId };
        delete nextGroups[fileId];
        const nextCompareResults = { ...state.compareResultsByFileId };
        delete nextCompareResults[fileId];
        const nextComparePanel = { ...state.comparePanelOpenByFileId };
        delete nextComparePanel[fileId];
        const nextCompareFilters = { ...state.compareFiltersByFileId };
        delete nextCompareFilters[fileId];
        const nextFocusedCompareTable = { ...state.focusedCompareTableByFileId };
        delete nextFocusedCompareTable[fileId];
        return {
          activeDatabaseId: state.activeDatabaseId === fileId ? undefined : state.activeDatabaseId,
          documentsByFileId: nextDocuments,
          selectedGroupByFileId: nextGroups,
          compareResultsByFileId: nextCompareResults,
          comparePanelOpenByFileId: nextComparePanel,
          compareFiltersByFileId: nextCompareFilters,
          focusedCompareTableByFileId: nextFocusedCompareTable,
        };
      });
    },
    setSelectedGroup: (fileId, groupId) => {
      set((state) => ({
        selectedGroupByFileId: {
          ...state.selectedGroupByFileId,
          [fileId]: groupId,
        },
      }));
    },
    setCompareResult: (fileId, result) => {
      set((state) => ({
        compareResultsByFileId: {
          ...state.compareResultsByFileId,
          [fileId]: result,
        },
        compareFiltersByFileId: state.compareFiltersByFileId[fileId]
          ? state.compareFiltersByFileId
          : {
              ...state.compareFiltersByFileId,
              [fileId]: DEFAULT_COMPARE_FILTERS,
            },
      }));
    },
    clearCompareResult: (fileId) => {
      set((state) => {
        const nextCompareResults = { ...state.compareResultsByFileId };
        delete nextCompareResults[fileId];
        const nextComparePanel = { ...state.comparePanelOpenByFileId };
        delete nextComparePanel[fileId];
        const nextFocusedCompareTable = { ...state.focusedCompareTableByFileId };
        delete nextFocusedCompareTable[fileId];
        return {
          compareResultsByFileId: nextCompareResults,
          comparePanelOpenByFileId: nextComparePanel,
          focusedCompareTableByFileId: nextFocusedCompareTable,
        };
      });
    },
    setComparePanelOpen: (fileId, open) => {
      set((state) => ({
        comparePanelOpenByFileId: {
          ...state.comparePanelOpenByFileId,
          [fileId]: open,
        },
      }));
    },
    setCompareFilters: (fileId, filters) => {
      set((state) => ({
        compareFiltersByFileId: {
          ...state.compareFiltersByFileId,
          [fileId]: filters,
        },
      }));
    },
    setFocusedCompareTable: (fileId, tableName) => {
      set((state) => ({
        focusedCompareTableByFileId: {
          ...state.focusedCompareTableByFileId,
          [fileId]: tableName,
        },
      }));
    },
  }));

if (hotData) {
  hotData.databaseErStore = useDatabaseErStore;
  hotData.documentEchoes = documentEchoes;
}
