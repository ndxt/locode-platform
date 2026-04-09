import { create } from 'zustand';
import type { DatabaseERDocument } from './types';
import { ALL_DATABASE_GROUP_ID } from './document';

interface DatabaseErState {
  activeDatabaseId: string | undefined;
  documentsByFileId: Record<string, DatabaseERDocument>;
  selectedGroupByFileId: Record<string, string>;
  setActiveDatabaseId: (fileId: string | undefined) => void;
  setDocument: (fileId: string, document: DatabaseERDocument) => void;
  removeDocument: (fileId: string) => void;
  setSelectedGroup: (fileId: string, groupId: string) => void;
}

export const useDatabaseErStore = create<DatabaseErState>((set) => ({
  activeDatabaseId: undefined,
  documentsByFileId: {},
  selectedGroupByFileId: {},
  setActiveDatabaseId: (fileId) => {
    set({ activeDatabaseId: fileId });
  },
  setDocument: (fileId, document) => {
    set((state) => ({
      documentsByFileId: {
        ...state.documentsByFileId,
        [fileId]: document,
      },
      selectedGroupByFileId: state.selectedGroupByFileId[fileId]
        ? state.selectedGroupByFileId
        : {
            ...state.selectedGroupByFileId,
            [fileId]: ALL_DATABASE_GROUP_ID,
          },
    }));
  },
  removeDocument: (fileId) => {
    set((state) => {
      const nextDocuments = { ...state.documentsByFileId };
      delete nextDocuments[fileId];
      const nextGroups = { ...state.selectedGroupByFileId };
      delete nextGroups[fileId];
      return {
        activeDatabaseId: state.activeDatabaseId === fileId ? undefined : state.activeDatabaseId,
        documentsByFileId: nextDocuments,
        selectedGroupByFileId: nextGroups,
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
}));
