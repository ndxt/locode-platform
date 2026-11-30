import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import {
  submissionDrafts,
  type SubmissionDraft,
} from '../../../packages/editor-plugins/app-settings/src/submission-draft';
import { KnowledgeSubmissionWorkbench } from '../../../packages/editor-plugins/app-settings/src/KnowledgeSubmissionWorkbench';
import { VersionWorkbenchView } from '../../../packages/editor-plugins/app-settings/src/VersionWorkbenchView';
import { PROJECT_VERSION_COMMANDS } from '../../../packages/editor-plugins/app-settings/src/version-commands';
import { APPLICATION_TEMPLATE_COMMANDS } from '../../../packages/editor-plugins/app-settings/src/application-template';
import { SUBMISSION_COMMANDS as commands } from '../../../packages/editor-plugins/app-settings/src/specialty-submission';
import type { SubmissionDetail, SubmissionItem } from '../../../specialty/src/submission-types';

const applicationId = 'release-app';
const releaseId = 'verified-release';
const taskSource = {
  artifactRef: 'requirements-1',
  title: '结算需求',
  kind: 'requirement',
  sha256: '7'.repeat(64),
};
const permission = '仅可将核验规则脱敏后公开。';
const item = {
  itemId: 'verified-funds',
  artifactRef: taskSource.artifactRef,
  anchor: '核验到账凭证',
  excerpt: '核验到账凭证',
  permission,
  proposal: 'add',
  rationale: '核验顺序在现有条目中尚无覆盖。',
  entry: {
    title: '核验到账',
    summary: '入账前核验',
    bodyMarkdown: '入账前须核验凭证。',
    applicability: { conditions: [], exceptions: [] },
  },
  sources: [],
} as unknown as SubmissionItem;
const base = {
  eligible: true,
  submissionId: 'new-reservation',
  releaseId,
  releases: [{ releaseId, version: '1.0', commitId: 'abc1234567890' }],
  history: [],
  historyTotal: 0,
};
const detail: SubmissionDetail = {
  applicationId,
  releaseId,
  submissionId: 'round-one',
  revisionNo: 4,
  statusCode: 'reviewing',
  creator: 'first',
  createTime: 1700000000000,
  lastUpdator: 'first',
  lastUpdateTime: 1700000000000,
  reviewer: 'reviewer',
  reviewerName: '审核张工',
  topUnit: 'tenant',
  items: [item],
  decisions: {},
};

function workbench(
  handle: (command: string, payload?: unknown) => unknown,
  userCode = 'another-developer',
) {
  const execute = vi.fn(async (command: string, payload?: unknown) => {
    if (command === PROJECT_VERSION_COMMANDS.pending) return null;
    if (command === PROJECT_VERSION_COMMANDS.status) return { enabled: false };
    if (command === PROJECT_VERSION_COMMANDS.releases) return [];
    if (command === APPLICATION_TEMPLATE_COMMANDS.status) return { eligible: true };
    return handle(command, payload);
  });
  const context = {
    backend: { applicationId, userCode },
    commands: { execute },
  } as unknown as PluginContext;
  const releaseView = (active: boolean) => (
    <VersionWorkbenchView active={active} section="releases" pluginContext={context} />
  );
  const view = render(releaseView(true));
  return { execute, ...view, setActive: (value: boolean) => view.rerender(releaseView(value)) };
}
beforeEach(() => {
  const style = window.getComputedStyle;
  vi.spyOn(window, 'getComputedStyle').mockImplementation((element) => style(element));
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({
      matches: false,
      addListener() {},
      removeListener() {},
      addEventListener() {},
      removeEventListener() {},
    })),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it.each(['first', 'supplement', 'update'] as const)(
  'opens the %s application dialog before entering the curation tab',
  async (intent) => {
    const prior = { ...detail, statusCode: intent === 'update' ? 'published' : 'reviewing' };
    const status =
      intent === 'first'
        ? base
        : {
            ...base,
            latest: prior,
            history: [prior],
            historyTotal: 1,
            lastPublished: intent === 'update' ? prior : undefined,
          };
    let stored: SubmissionDraft | undefined;
    vi.spyOn(submissionDrafts, 'get').mockImplementation(async () => stored);
    vi.spyOn(submissionDrafts, 'save').mockImplementation(async (_key, draft) => (stored = draft));
    const { execute } = workbench((id) => {
      if (id === commands.status) return status;
      if (id === commands.detail) return prior;
      if (id === commands.linked) return { items: [item] };
      if (id === 'tab.pin' || id === 'workbench.openView') return { opened: true };
      throw Error(id);
    });
    const apply = await screen.findByRole('button', {
      name:
        intent === 'first'
          ? '申请添加领域知识'
          : intent === 'update'
            ? '申请更新'
            : '查看领域知识申请',
    });
    fireEvent.click(apply);
    if (intent === 'supplement')
      fireEvent.click(await screen.findByRole('button', { name: '补交材料' }));
    const dialog = within(await screen.findByRole('dialog'));
    const curate = await dialog.findByRole('button', { name: '整理项目领域知识' });
    expect(execute).not.toHaveBeenCalledWith('workbench.openView', expect.anything());
    if (intent !== 'first') {
      expect(dialog.getByRole('checkbox', { name: item.entry.title })).toHaveProperty(
        'checked',
        intent === 'supplement',
      );
      fireEvent.click(dialog.getByRole('button', { name: item.entry.title }));
      expect(await dialog.findByText(item.entry.bodyMarkdown)).toBeVisible();
    }
    fireEvent.click(curate);
    await waitFor(() =>
      expect(execute).toHaveBeenCalledWith('workbench.openView', {
        viewId: 'project-version.knowledge',
        label: '项目领域知识',
        preview: false,
        params: { applicationId },
      }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  },
  15000,
);

it('resumes the project draft for another member and submits its saved ID and selected version', async () => {
  const draft: SubmissionDraft = {
    submissionId: 'previously-reserved',
    releaseId: 'another-release',
    revision: 0,
    items: [item],
    checked: [item.itemId],
    notes: '已整理',
    permission,
  };
  const get = vi.spyOn(submissionDrafts, 'get').mockResolvedValue(draft);
  const clear = vi.spyOn(submissionDrafts, 'clear').mockResolvedValue(undefined);
  const status = {
    ...base,
    releases: [...base.releases, { releaseId: draft.releaseId, version: '2.0', commitId: 'def' }],
  };
  const { execute } = workbench((id) => {
    if (id === commands.status) return status;
    if (id === commands.submit) return detail;
    throw Error(id);
  }, 'second-member');
  fireEvent.click(await screen.findByRole('button', { name: '申请添加领域知识' }));
  const dialog = within(await screen.findByRole('dialog'));
  expect(await dialog.findByRole('checkbox', { name: item.entry.title })).toBeChecked();
  expect(dialog.getByRole('textbox', { name: '公开范围补充说明（选填）' })).toHaveValue('已整理');
  expect(get).toHaveBeenCalledWith(applicationId);
  fireEvent.click(dialog.getByRole('button', { name: '提交入库申请' }));
  await waitFor(() =>
    expect(execute).toHaveBeenCalledWith(commands.submit, {
      submissionId: draft.submissionId,
      releaseId: draft.releaseId,
      expectedRevision: 0,
      permission,
      notes: draft.notes,
      items: [item],
    }),
  );
  expect(clear).toHaveBeenCalledWith(applicationId);
});

it('reloads the application action when returning to the releases tab after submission', async () => {
  let saved = false;
  const view = workbench((id) => {
    if (id === commands.status)
      return saved ? { ...base, latest: detail, history: [detail], historyTotal: 1 } : base;
    throw Error(id);
  });
  await screen.findByRole('button', { name: '申请添加领域知识' });
  view.setActive(false);
  saved = true;
  view.setActive(true);
  expect(await screen.findByRole('button', { name: '查看领域知识申请' })).toBeEnabled();
});

it.each([
  { applicationId, userCode: '' },
  { applicationId: 'other', userCode: 'original' },
])('requires a signed-in session in the project to restore a tab for %o', (backend) => {
  const execute = vi.fn();
  render(
    <KnowledgeSubmissionWorkbench
      context={
        {
          backend,
          commands: { execute },
        } as unknown as PluginContext
      }
      tab={{
        fileId: 'knowledge',
        fileName: 'knowledge',
        viewId: 'project-version.knowledge',
        params: { applicationId },
      }}
    />,
  );
  expect(execute).not.toHaveBeenCalled();
});
it.each([
  { last: 'reviewing', baseline: false, expectedUpdate: false, canResubmit: true, self: false },
  { last: 'ready', baseline: true, expectedUpdate: false, canResubmit: true, self: true },
  { last: 'publishing', baseline: true, expectedUpdate: false, canResubmit: false, self: false },
  { last: 'no_release', baseline: false, expectedUpdate: false, canResubmit: false, self: false },
  { last: 'no_release', baseline: true, expectedUpdate: true, canResubmit: false, self: false },
  { last: 'published', baseline: true, expectedUpdate: true, canResubmit: false, self: false },
])(
  'gates updates for $last (baseline=$baseline), and reviewer IM independently of status',
  async ({ last, baseline, expectedUpdate, canResubmit, self }) => {
    const row = {
      ...detail,
      statusCode: last,
      ...(last === 'published' ? { operationId: 'single-release-receipt' } : {}),
    };
    const { execute } = workbench(
      (id) => {
        if (id === commands.status)
          return {
            ...base,
            latest: row,
            history: [row],
            lastPublished: baseline ? { ...detail, statusCode: 'published' } : undefined,
          };
        if (id === commands.detail) return row;
        if (id === APPLICATION_TEMPLATE_COMMANDS.contact) return { opened: true };
        throw Error(id);
      },
      self ? detail.reviewer : 'second',
    );
    const view = await screen.findByRole('button', { name: '查看领域知识申请' });
    expect(Boolean(screen.queryByRole('button', { name: '申请更新' }))).toEqual(expectedUpdate);
    fireEvent.click(view);
    const dialog = within(await screen.findByRole('dialog'));
    await dialog.findByText('审核张工');
    if (last === 'published') expect(dialog.getAllByText('single-release-receipt')).toHaveLength(1);
    expect(Boolean(dialog.queryByRole('button', { name: '补交材料' }))).toEqual(canResubmit);
    if (self) expect(dialog.queryByRole('button', { name: '联系审核人' })).toBeNull();
    else {
      const im = dialog.getByRole('button', { name: '联系审核人' });
      await waitFor(() => expect(im).toBeEnabled());
      fireEvent.click(im);
      await waitFor(() =>
        expect(execute).toHaveBeenCalledWith(APPLICATION_TEMPLATE_COMMANDS.contact, {
          userCode: 'reviewer',
          userName: '审核张工',
        }),
      );
    }
  },
);

it('paginates application history separately from the latest round and hides supplement on an older record', async () => {
  const old = {
    ...detail,
    submissionId: 'older-round',
    creator: 'original creator',
    statusCode: 'no_release',
  };
  const latest = {
    ...detail,
    statusCode: 'no_release',
    decisions: { [item.itemId]: { decision: 'reject' } },
  };
  const { execute } = workbench((id, input) => {
    if (id === commands.status)
      return {
        ...base,
        latest,
        historyTotal: 21,
        history: (input as { page?: number })?.page === 2 ? [old] : [latest],
      };
    if (id === commands.detail)
      return (input as { submissionId: string }).submissionId === old.submissionId ? old : latest;
    throw Error(id);
  });
  fireEvent.click(await screen.findByRole('button', { name: '查看领域知识申请' }));
  const dialog = within(await screen.findByRole('dialog'));
  expect(await dialog.findByRole('button', { name: '补交材料' })).toBeInTheDocument();
  const next = dialog.getByTitle(/Next Page|下一页/);
  await waitFor(() => expect(next).not.toHaveClass('ant-pagination-disabled'));
  fireEvent.click(next);
  await dialog.findByText(/original creator/);
  expect(execute).toHaveBeenCalledWith(commands.status, { page: 2, pageSize: 20 });
  expect(dialog.queryByRole('button', { name: '补交材料' })).toBeNull();
});
