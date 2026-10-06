import React from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { changeLanguage, i18n } from '@shenbi/i18n';
import { StatusBar } from '../../../packages/editor-ui/src/ui/StatusBar';
import { useBackgroundTaskStore } from '../../../packages/editor-ui/src/store/backgroundTaskStore';

afterEach(async () => { cleanup(); useBackgroundTaskStore.getState().reset(); await changeLanguage('zh-CN'); });
it('retains translated task getters through progress updates without changing task identity or progress', async () => {
  const state = useBackgroundTaskStore.getState();
  state.upsertTask({ taskId: 'task', kind: 'database-diff', get title() { return i18n.t('statusBar.databaseDiff.running', { ns: 'editorUi', current: 1, total: 4 }); }, get message() { return i18n.t('statusBar.databaseDiff.running', { ns: 'editorUi', current: 2, total: 4 }); }, status: 'running', current: 2, total: 4, fileId: '用户文件', startedAt: 1 });
  const stored = useBackgroundTaskStore.getState().tasks.task!;
  state.upsertTask({ taskId: 'task', kind: 'database-diff', get title() { return stored.title; }, status: 'running', current: 3, total: 4, startedAt: 1 });
  const task = useBackgroundTaskStore.getState().tasks.task!;
  const descriptor = Object.getOwnPropertyDescriptor(task, 'message');
  expect(descriptor?.get).toBeDefined();
  render(<StatusBar />);
  expect(screen.getByText('数据库 Diff 2/4')).toBeInTheDocument();
  await act(async () => { await changeLanguage('en-US'); });
  expect(screen.getByText('Database diff 2/4')).toBeInTheDocument();
  expect(useBackgroundTaskStore.getState().tasks.task).toBe(task);
  expect(task.current).toBe(3);
  expect(task.fileId).toBe('用户文件');
  expect(Object.getOwnPropertyDescriptor(task, 'message')?.get).toBe(descriptor?.get);
});
