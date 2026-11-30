import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { PluginContext, PluginFSTreeNode } from '@shenbi/editor-plugin-api';
import type { SubmissionItem } from '../../../specialty/src/submission-types';
import {
  editKnowledgeItem,
  KnowledgeSubmissionWorkbench,
} from '../../../packages/editor-plugins/app-settings/src/KnowledgeSubmissionWorkbench';
import { projectMaterialTree } from '../../../packages/editor-plugins/app-settings/src/KnowledgeMaterialsPicker';
import { saveSubmissionPreview } from '../../../packages/editor-plugins/app-settings/src/submission-preview';
import {
  submissionDrafts,
  type SubmissionDraft,
} from '../../../packages/editor-plugins/app-settings/src/submission-draft';

const context = {
  backend: { applicationId: 'project', userCode: 'developer' },
  commands: {
    execute: vi.fn(async (id: string, _input?: unknown) =>
      id === 'workbench.openAuxiliaryPanel' ? { opened: true } : { accepted: true },
    ),
  },
  filesystem: { listTree: vi.fn(async () => files) },
};
const params = { applicationId: 'project' };
const tab = {
  fileId: 'knowledge',
  fileName: '项目领域知识',
  viewId: 'project-version.knowledge',
  params,
};
const file = (id: string, docType: string): PluginFSTreeNode => ({
  id,
  name: id,
  type: 'file',
  path: '/需求 与设计/' + id,
  docType,
});
const files: PluginFSTreeNode[] = [
  {
    id: 'folder',
    name: '需求 与设计',
    type: 'directory',
    path: '/需求 与设计',
    children: [
      file('领用.md', 'requirement'),
      file('模型', 'ontology'),
      file('表格', 'tableDesign'),
      file('无关页面', 'page'),
    ],
  },
];
const item = (id: string): SubmissionItem =>
  ({
    itemId: id,
    artifactRef: '/workspace/需求 与设计/领用.md',
    anchor: '规则',
    excerpt: '规则示例',
    permission: '审核可见，采纳后公开',
    rationale: '可复用',
    proposal: 'add',
    sources: [],
    entry: {
      entryId: id,
      version: '1.0.0',
      title: id,
      summary: '说明',
      bodyMarkdown: '业务知识正文',
    },
  }) as unknown as SubmissionItem;
let draft: SubmissionDraft;
const listeners = new Set<() => void>();

beforeEach(() => {
  draft = {
    submissionId: 'draft-a',
    releaseId: 'release-1',
    revision: 0,
    notes: '',
    permission: '公开',
    checked: [],
    items: [],
  };
  vi.spyOn(submissionDrafts, 'get').mockImplementation(async () => draft);
  vi.spyOn(submissionDrafts, 'update').mockImplementation(async (_, change) => {
    draft = change(draft);
    for (const listener of listeners) listener();
    return draft;
  });
  vi.spyOn(submissionDrafts, 'subscribe').mockImplementation((_, listener) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  });
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
  }));
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  const getStyle = window.getComputedStyle;
  vi.spyOn(window, 'getComputedStyle').mockImplementation((el) => getStyle(el));
});
afterEach(() => {
  cleanup();
  listeners.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

it('keeps the workspace directory order and filters out unrelated files without reading their contents', () => {
  const tree = projectMaterialTree(files);
  expect(tree[0]?.title).toBe('需求 与设计');
  expect(tree[0]?.children?.map((node) => node.key)).toEqual([
    '/需求 与设计/领用.md',
    '/需求 与设计/模型',
    '/需求 与设计/表格',
  ]);
  expect(projectMaterialTree([{ ...files[0]!, children: [file('无关', 'flow')] }])).toEqual([]);
});

it('opens the native assistant, composes only user-selected workspace paths and leaves sending to the developer', async () => {
  render(<KnowledgeSubmissionWorkbench context={context as unknown as PluginContext} tab={tab} />);
  fireEvent.click(await screen.findByRole('button', { name: '添加领域知识素材' }));
  const leaf = await screen.findByText('领用.md');
  for (const [name, type] of [
    ['领用.md', '需求'],
    ['模型', '本体'],
    ['表格', '表结构设计'],
  ] as const) {
    const row = screen.getByText(name).closest<HTMLElement>('.ant-tree-treenode')!;
    await waitFor(() => expect(within(row).getByRole('img', { name: type })).toBeVisible());
  }
  expect(screen.queryByText('无关页面')).not.toBeInTheDocument();
  fireEvent.click(leaf.closest('.ant-tree-treenode')!.querySelector('.ant-tree-checkbox')!);
  fireEvent.click(screen.getByRole('button', { name: /添\s*加$/ }));
  await waitFor(() =>
    expect(context.commands.execute).toHaveBeenCalledWith('locode.aiAgents.compose', {
      applicationId: 'project',
      append: true,
      autoSubmit: false,
      prompt: '请根据以下材料生成项目领域知识，并与领域中心的现有条目比对。',
      workspacePaths: ['/需求 与设计/领用.md'],
    }),
  );
  expect(context.commands.execute.mock.calls.map(([name]) => name)).toEqual([
    'workbench.openAuxiliaryPanel',
    'workbench.openAuxiliaryPanel',
    'locode.aiAgents.compose',
  ]);
  expect(screen.queryByRole('button', { name: '提交入库申请' })).not.toBeInTheDocument();
});

it('saves incremental results in the named draft and shows a zero-result explanation without discarding earlier items', async () => {
  const ctx = context as unknown as PluginContext;
  render(<KnowledgeSubmissionWorkbench context={ctx} tab={tab} />);
  await screen.findByRole('button', { name: '添加领域知识素材' });
  const write = (changes: object) =>
    saveSubmissionPreview(ctx, {
      applicationId: 'project',
      ...changes,
    });
  await act(() => write({ items: [item('一')] }));
  await screen.findByRole('button', { name: '一' });
  expect(draft.checked).toEqual([]);
  draft.checked = ['一'];
  await act(() => write({ items: [item('一'), item('二')] }));
  expect(draft.items.map((row) => row.itemId)).toEqual(['一', '二']);
  expect(draft.checked).toEqual(['一']);
  await act(() => write({ items: [], noKnowledgeReason: '其他材料均为重复截图。' }));
  expect(await screen.findByText('其他材料均为重复截图。')).toBeVisible();
  expect(screen.getByRole('button', { name: '二' })).toBeEnabled();
  await expect(
    write({ items: [item('跨项目')], applicationId: 'other-project' }),
  ).rejects.toThrow();
  vi.mocked(submissionDrafts.get).mockResolvedValue(undefined);
  await act(async () => {
    for (const listener of listeners) listener();
  });
  expect(await screen.findByText(/这份项目草稿已关闭/)).toBeVisible();
  expect(draft.items).toHaveLength(2);
});

it('merges two checked proposals in the draft without submitting the removed item', async () => {
  draft.items = [item('A'), item('B'), item('C')];
  draft.checked = ['A', 'B'];
  const preview = (changes: object) =>
    saveSubmissionPreview(context as unknown as PluginContext, {
      applicationId: 'project',
      ...changes,
    });
  const merged = item('A');
  merged.entry.title = 'A 与 B 的合并条目';
  await expect(preview({ items: [merged], removeItemIds: ['A'] })).rejects.toThrow();
  expect(draft.items.map((row) => row.itemId)).toEqual(['A', 'B', 'C']);
  await preview({ items: [merged], removeItemIds: ['B'] });
  expect(draft.items.map((row) => row.entry.title)).toEqual(['A 与 B 的合并条目', 'C']);
  expect(draft.checked).toEqual(['A']);
  await preview({ items: [], removeItemIds: ['C'] });
  expect(draft.items.map((row) => row.itemId)).toEqual(['A']);
});

it('references only the chosen draft item in a new chat without sending it', async () => {
  draft.items = [item('A'), item('B')];
  render(<KnowledgeSubmissionWorkbench context={context as unknown as PluginContext} tab={tab} />);
  fireEvent.click(await screen.findByRole('button', { name: 'B' }));
  fireEvent.click(screen.getByRole('button', { name: '引用到对话' }));
  await waitFor(() =>
    expect(context.commands.execute).toHaveBeenCalledWith('locode.aiAgents.compose', {
      applicationId: 'project',
      append: true,
      autoSubmit: false,
      prompt:
        '请协助我继续整理以下项目领域知识草稿。\n\n' + JSON.stringify(draft.items[1], null, 2),
    }),
  );
});

it('assigns one successor version when modifying a linked item, leaving unchanged reuse and repeated edits stable', () => {
  const original: SubmissionItem = {
    ...item('已有'),
    proposal: 'reuse',
    targetRef: 'entry@1.7.9',
    baseHash: '0'.repeat(64),
  };
  const { title, summary, bodyMarkdown } = original.entry;
  expect(editKnowledgeItem(original, { title, summary, bodyMarkdown }).proposal).toBe('reuse');
  const edited = editKnowledgeItem(original, { title, summary, bodyMarkdown: '新的内容' });
  expect(edited).toMatchObject({
    proposal: 'revise',
    targetRef: 'entry@1.7.9',
    entry: { version: '1.7.10' },
  });
  expect(
    editKnowledgeItem(edited, { title, summary: '更新摘要', bodyMarkdown: '新的内容' }).entry
      .version,
  ).toBe('1.7.10');
});

it('edits the active item and removes it only from the shared project draft and current checkbox selection', async () => {
  draft.items = [item('草稿A'), item('草稿B')];
  draft.checked = ['草稿B'];
  render(<KnowledgeSubmissionWorkbench context={context as unknown as PluginContext} tab={tab} />);
  fireEvent.click(await screen.findByRole('button', { name: '草稿B' }));
  fireEvent.click(screen.getByRole('button', { name: /编\s*辑/ }));
  fireEvent.change(screen.getByRole('textbox', { name: '条目标题' }), {
    target: { value: '最新标题' },
  });
  fireEvent.click(screen.getByRole('button', { name: '保存修改' }));
  await screen.findByRole('button', { name: '最新标题' });
  expect(draft.items.map((row) => row.entry.title)).toEqual(['草稿A', '最新标题']);
  fireEvent.click(screen.getByRole('button', { name: '移出草稿' }));
  const confirm = await screen.findByRole('tooltip');
  fireEvent.click(within(confirm).getByRole('button', { name: '移出草稿' }));
  await waitFor(() => expect(draft.items.map((row) => row.itemId)).toEqual(['草稿A']));
  expect(draft.checked).toEqual([]);
  expect(context.commands.execute).toHaveBeenCalledTimes(1);
});
