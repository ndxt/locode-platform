import { useSyncExternalStore } from 'react';

export type StudioView = 'canvas' | 'lifecycle' | 'policy' | 'preview' | 'runtime';

export interface StudioState {
  selectedObjectId: string;
  view: StudioView;
  wizardOpen: boolean;
}

let state: StudioState = {
  selectedObjectId: 'order',
  view: 'canvas',
  wizardOpen: false,
};

const listeners = new Set<() => void>();

export const studioStore = {
  getState: (): StudioState => state,
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  set(patch: Partial<StudioState>): void {
    state = { ...state, ...patch };
    listeners.forEach((listener) => listener());
  },
};

export function useStudioState(): StudioState {
  return useSyncExternalStore(studioStore.subscribe, studioStore.getState);
}
