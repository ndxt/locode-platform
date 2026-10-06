import { create } from 'zustand';

export type BackgroundTaskKind = 'database-diff';
export type BackgroundTaskStatus = 'running' | 'success' | 'error';

export interface BackgroundTask {
  taskId: string;
  kind: BackgroundTaskKind;
  title: string;
  status: BackgroundTaskStatus;
  current: number;
  total: number;
  fileId?: string;
  resourceId?: string;
  message?: string;
  startedAt: number;
  updatedAt: number;
  completedAt?: number;
}

interface BackgroundTaskState {
  tasks: Record<string, BackgroundTask>;
  upsertTask: (
    task: Omit<BackgroundTask, 'updatedAt'> & Partial<Pick<BackgroundTask, 'updatedAt'>>,
  ) => void;
  removeTask: (taskId: string) => void;
  reset: () => void;
}

const DISMISS_DELAY_MS = 4000;
const dismissTimers = new Map<string, ReturnType<typeof setTimeout>>();

function clearDismissTimer(taskId: string) {
  const timer = dismissTimers.get(taskId);
  if (!timer) {
    return;
  }
  clearTimeout(timer);
  dismissTimers.delete(taskId);
}

function scheduleDismiss(taskId: string) {
  clearDismissTimer(taskId);
  const timer = setTimeout(() => {
    useBackgroundTaskStore.getState().removeTask(taskId);
  }, DISMISS_DELAY_MS);
  if (typeof (timer as { unref?: () => void }).unref === 'function') {
    (timer as { unref: () => void }).unref();
  }
  dismissTimers.set(taskId, timer);
}

export const useBackgroundTaskStore = create<BackgroundTaskState>((set) => ({
  tasks: {},
  upsertTask: (task) =>
    set((state) => {
      clearDismissTimer(task.taskId);
      const previous = state.tasks[task.taskId];
      const nextTask = Object.defineProperties(
        Object.defineProperties({}, previous ? Object.getOwnPropertyDescriptors(previous) : {}),
        Object.getOwnPropertyDescriptors(task),
      ) as BackgroundTask;
      nextTask.updatedAt = task.updatedAt ?? Date.now();
      if (nextTask.status === 'success' || nextTask.status === 'error') {
        const completedAt = nextTask.completedAt ?? Date.now();
        nextTask.completedAt = completedAt;
        nextTask.updatedAt = completedAt;
        scheduleDismiss(nextTask.taskId);
      } else {
        delete nextTask.completedAt;
      }
      return {
        tasks: {
          ...state.tasks,
          [task.taskId]: nextTask,
        },
      };
    }),
  removeTask: (taskId) =>
    set((state) => {
      clearDismissTimer(taskId);
      if (!state.tasks[taskId]) {
        return state;
      }
      const nextTasks = { ...state.tasks };
      delete nextTasks[taskId];
      return { tasks: nextTasks };
    }),
  reset: () =>
    set(() => {
      for (const taskId of dismissTimers.keys()) {
        clearDismissTimer(taskId);
      }
      return { tasks: {} };
    }),
}));
