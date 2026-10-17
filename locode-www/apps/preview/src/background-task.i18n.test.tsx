import { afterEach, expect, it } from 'vitest';
import { changeLanguage } from '@shenbi/i18n';
import { shellText } from '../../locode-shell/src/locode/i18n';
import { useBackgroundTaskStore } from '../../../packages/editor-ui/src/store/backgroundTaskStore';

afterEach(async () => {
  useBackgroundTaskStore.getState().reset();
  await changeLanguage('zh-CN');
});

it('retains translated task getters through progress updates without changing task identity or progress', async () => {
  const state = useBackgroundTaskStore.getState();
  state.upsertTask({
    taskId: 'task',
    kind: 'database-diff',
    get title() {
      return shellText('messages.databaseComparisonParameter', { value1: '客户库' });
    },
    get message() {
      return shellText('messages.databaseComparisonParameterParameter', { value1: 2, value2: 4 });
    },
    status: 'running',
    current: 2,
    total: 4,
    fileId: '用户文件',
    startedAt: 1,
  });
  const stored = useBackgroundTaskStore.getState().tasks.task!;
  state.upsertTask({
    taskId: 'task',
    kind: 'database-diff',
    get title() {
      return stored.title;
    },
    status: 'running',
    current: 3,
    total: 4,
    startedAt: 1,
  });
  const task = useBackgroundTaskStore.getState().tasks.task!;
  const descriptor = Object.getOwnPropertyDescriptor(task, 'message');
  expect(descriptor?.get).toBeDefined();
  expect(task.title).toBe('数据库 Diff · 客户库');
  expect(task.message).toBe('数据库 Diff 2/4');
  await changeLanguage('en-US');
  expect(task.title).toBe('Database comparison · 客户库');
  expect(task.message).toBe('Database comparison 2/4');
  expect(useBackgroundTaskStore.getState().tasks.task).toBe(task);
  expect(task.current).toBe(3);
  expect(task.fileId).toBe('用户文件');
  expect(Object.getOwnPropertyDescriptor(task, 'message')?.get).toBe(descriptor?.get);
});
