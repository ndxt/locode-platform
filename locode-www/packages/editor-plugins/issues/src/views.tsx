import { i18n, useTranslation } from '@shenbi/i18n';
import { issueText } from './i18n';
import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Avatar,
  Button,
  Card,
  DatePicker,
  Empty,
  Input,
  Pagination,
  Select,
  Skeleton,
  Space,
  Spin,
  Statistic,
  Tag,
  Tooltip,
} from 'antd';
import {
  BarChart3,
  Bug,
  CalendarClock,
  CheckCircle2,
  CircleDot,
  ListFilter,
  FileText,
  Lightbulb,
  MessageSquare,
  PanelLeftOpen,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  UserRound,
  Wrench,
} from 'lucide-react';
import {
  getPluginCommandAccess,
  getPluginFeedbackAccess,
  getPluginStorageAccess,
  type PluginContext,
  type SidebarTabRenderContext,
  type WorkbenchViewRenderContext,
} from '@shenbi/editor-plugin-api';
import { getVditorPreviewUrl, VditorContent, VditorPreview } from '@shenbi/vditor-tools';
import dayjs from 'dayjs';
import {
  addComment,
  createIssue,
  getIssue,
  updateAssignee,
  updateIssue,
  updateLabels,
  updateState,
} from './api';
import {
  ISSUES_COMPOSE_VIEW_ID,
  ISSUES_DETAIL_VIEW_ID,
  ISSUES_LIST_VIEW_ID,
  ISSUES_STATS_VIEW_ID,
} from './constants';
import {
  canonicalizeIssueMarkdown,
  createResourceHint,
  createResourceMarker,
  materializeIssueMarkdown,
  resolveResourceReferences,
} from './markdown';
import { appendIssueQueryToken } from './query';
import { IssueSaveRegistry } from './save-registry';
import { IssueStore, useIssueStore } from './store';
import {
  createIssueComposeDraft,
  createIssueTemplateMarkdown,
  getMissingTemplateFields,
  hasIssueTemplateContent,
  isIssueTemplateId,
  isStandardIssueTemplateId,
  ISSUE_COMPOSE_DRAFT_VERSION,
  ISSUE_TEMPLATES,
  restoreIssueComposeDraft,
} from './templates';
import type {
  IssueCapabilities,
  IssueClass,
  IssueComposeDraft,
  IssueDraft,
  IssuePriority,
  IssueRecord,
  IssueState,
  IssueTemplateId,
} from './types';

const LazyIssueTrendChart = React.lazy(() =>
  import('./IssueCharts').then((module) => ({ default: module.IssueTrendChart })),
);
const LazyIssueDistributionChart = React.lazy(() =>
  import('./IssueCharts').then((module) => ({ default: module.IssueDistributionChart })),
);
const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
const EMPTY_DRAFT: IssueDraft = {
  taskTitle: '',
  taskContent: '',
  taskClass: 'T',
  taskPriority: 'C',
  labels: [],
};

function getTypeText(): Record<IssueClass, string> {
  return { B: issueText('type.bug'), F: issueText('type.feature'), T: issueText('type.task') };
}
function getPriorityText(): Record<IssuePriority, string> {
  return {
    A: issueText('priority.A'),
    B: issueText('priority.B'),
    C: issueText('priority.C'),
    D: issueText('priority.D'),
    E: issueText('priority.E'),
  };
}

function formatDate(value?: string) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleString(i18n.resolvedLanguage ?? i18n.language, { hour12: false });
}

function labelColor(label: string) {
  let hash = 0;
  for (let index = 0; index < label.length; index++)
    hash = (hash * 31 + label.charCodeAt(index)) | 0;
  return `hsl(${Math.abs(hash) % 360} 72% 88%)`;
}

function labelsOf(issue: IssueRecord): string[] {
  return (issue.issueLabels ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

function openView(context: PluginContext, payload: Record<string, unknown>) {
  return getPluginCommandAccess(context).execute('workbench.openView', payload);
}

export function IssuesSidebar({
  context,
  store,
  compact = false,
}: {
  context: SidebarTabRenderContext;
  store: IssueStore;
  compact?: boolean;
}) {
  const { t } = useTranslation('pluginIssues');

  const pluginContext = context.environment.pluginContext;
  const snapshot = useIssueStore(store);
  const lastResourceRef = useRef<{ id?: string; name?: string; type?: string } | undefined>(
    undefined,
  );
  if (context.file && !context.file.isWorkbench) {
    lastResourceRef.current = {
      ...(context.file.id ? { id: context.file.id } : {}),
      ...(context.file.name ? { name: context.file.name } : {}),
      ...(context.file.type ? { type: context.file.type } : {}),
    };
  }

  const showList = useCallback(
    (query?: string) => {
      if (!pluginContext) return;
      if (query !== undefined) store.setQuery(query);
      void openView(pluginContext, {
        viewId: ISSUES_LIST_VIEW_ID,
        label: t('navigation.list'),
        preview: false,
        ...(query !== undefined ? { params: { query } } : {}),
      });
    },
    [pluginContext, store, t],
  );

  useEffect(() => {
    if (!pluginContext) return;
    store.ensureApplication(pluginContext);
    void store.loadBootstrap(pluginContext);
  }, [pluginContext, store]);

  if (!pluginContext)
    return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('sidebar.notReady')} />;
  const currentResource = lastResourceRef.current;

  return (
    <div className={`issues-sidebar${compact ? ' issues-sidebar--compact' : ''}`}>
      {!compact && (
        <div className="issues-sidebar__brand">
          <span className="issues-sidebar__logo">
            <CircleDot size={19} />
          </span>
          <div>
            <strong>{t('navigation.issues')}</strong>
            <small>{t('sidebar.subtitle')}</small>
          </div>
        </div>
      )}
      <nav className="issues-sidebar__nav">
        <button type="button" onClick={() => showList()}>
          <ListFilter size={16} />
          <span>{t('navigation.list')}</span>
        </button>
        <button
          type="button"
          onClick={() =>
            void openView(pluginContext, {
              viewId: ISSUES_STATS_VIEW_ID,
              label: t('navigation.stats'),
              preview: false,
            })
          }
        >
          <BarChart3 size={16} />
          <span>{t('navigation.stats')}</span>
        </button>
      </nav>
      <div className="issues-sidebar__section-title">{t('sidebar.quickFilters')}</div>
      <div className="issues-sidebar__quick">
        <button type="button" onClick={() => showList('is:open')}>
          <CircleDot size={14} />
          {t('sidebar.allOpen')}
          <b>{snapshot.counts.openCount}</b>
        </button>
        <button type="button" onClick={() => showList('is:open assignee:@me')}>
          <UserRound size={14} />
          {t('common.mine')}
        </button>
        <button type="button" onClick={() => showList('is:open assignee:none')}>
          <PanelLeftOpen size={14} />
          {t('common.unassigned')}
        </button>
        <button
          type="button"
          disabled={!currentResource?.id}
          onClick={() => currentResource?.id && showList(`is:open ${currentResource.id}`)}
        >
          <Search size={14} />
          {t('sidebar.related')}
        </button>
      </div>
      {currentResource?.name ? (
        <div className="issues-sidebar__resource">
          <small>{t('sidebar.currentResource')}</small>
          <span>{currentResource.name}</span>
        </div>
      ) : null}
      {snapshot.error ? <Alert type="warning" showIcon message={snapshot.error} /> : null}
    </div>
  );
}

export function IssuesListView({
  context,
  tab,
  store,
}: {
  context: PluginContext;
  tab: WorkbenchViewRenderContext;
  store: IssueStore;
}) {
  const { t } = useTranslation('pluginIssues');

  const snapshot = useIssueStore(store);
  const [search, setSearch] = useState(snapshot.query);
  const paramsQuery = typeof tab.params?.query === 'string' ? tab.params.query : undefined;

  useEffect(() => {
    if (paramsQuery !== undefined && paramsQuery !== store.getSnapshot().query) {
      store.setQuery(paramsQuery);
      setSearch(paramsQuery);
    }
    void Promise.all([store.loadBootstrap(context), store.loadList(context)]);
  }, [context, paramsQuery, store]);

  const submitQuery = () => {
    store.setQuery(search.trim() || 'is:open');
    void store.loadList(context);
  };
  const applyFilter = (key: string, value?: string) => {
    const tokens = search
      .split(/\s+/)
      .filter(Boolean)
      .filter((item) => !item.startsWith(`${key}:`));
    if (value) tokens.push(`${key}:${value.includes(' ') ? `"${value}"` : value}`);
    const query = tokens.join(' ') || 'is:open';
    setSearch(query);
    store.setQuery(query);
    void store.loadList(context);
  };
  const openDetail = (issue: IssueRecord, preview = true) => {
    void openView(context, {
      viewId: ISSUES_DETAIL_VIEW_ID,
      instanceId: issue.taskId,
      label: `#${issue.issueNo} ${issue.taskTitle}`,
      preview,
      params: { taskId: issue.taskId },
    });
  };

  return (
    <main className="issues-page">
      <header className="issues-page__header">
        <div>
          <h1>{t('navigation.issues')}</h1>
          <p>{t('list.subtitle')}</p>
        </div>
        <Button
          type="primary"
          icon={<Plus size={15} />}
          onClick={() =>
            void openView(context, {
              viewId: ISSUES_COMPOSE_VIEW_ID,
              instanceId: 'new',
              label: t('navigation.create'),
              preview: false,
            })
          }
        >
          {t('navigation.create')}
        </Button>
      </header>
      <section className="issues-list-toolbar">
        <Input
          value={search}
          prefix={<Search size={15} />}
          placeholder={t('list.searchPlaceholder')}
          onChange={(event) => setSearch(event.target.value)}
          onPressEnter={submitQuery}
          allowClear
        />
        <Button onClick={submitQuery}>{t('list.search')}</Button>
        <Button
          aria-label={t('common.refresh')}
          title={t('common.refresh')}
          icon={<RefreshCw size={14} />}
          onClick={() => void store.loadList(context)}
        />
      </section>
      <section className="issues-filter-bar" aria-label={t('list.filters')}>
        <Select
          allowClear
          placeholder={t('common.type')}
          options={Object.entries(getTypeText()).map(([value, label]) => ({ value, label }))}
          onChange={(value) => applyFilter('type', value)}
        />
        <Select
          allowClear
          placeholder={t('common.priority')}
          options={Object.entries(getPriorityText()).map(([value, label]) => ({ value, label }))}
          onChange={(value) => applyFilter('priority', value)}
        />
        <Select
          allowClear
          showSearch
          optionFilterProp="label"
          placeholder={t('common.assignee')}
          options={[
            { value: '@me', label: t('common.mine') },
            { value: 'none', label: t('common.unassigned') },
            ...snapshot.members.map((member) => ({
              value: member.userCode,
              label: member.userName ?? member.userCode,
            })),
          ]}
          onChange={(value) => applyFilter('assignee', value)}
        />
        <Select
          allowClear
          showSearch
          optionFilterProp="label"
          placeholder={t('common.reporter')}
          options={snapshot.members.map((member) => ({
            value: member.userCode,
            label: member.userName ?? member.userCode,
          }))}
          onChange={(value) => applyFilter('author', value)}
        />
        <Select
          allowClear
          showSearch
          placeholder={t('common.labels')}
          options={snapshot.labelSuggestions.map((label) => ({ value: label, label }))}
          onChange={(value) => applyFilter('label', value)}
        />
      </section>
      <section className="issues-state-tabs">
        <button
          type="button"
          className={snapshot.query.includes('is:closed') ? '' : 'is-active'}
          onClick={() => {
            const query = appendIssueQueryToken(snapshot.query, 'is:open');
            store.setQuery(query);
            setSearch(query);
            void store.loadList(context);
          }}
        >
          <CircleDot size={15} />
          {t('state.open')}
          <b>{snapshot.counts.openCount}</b>
        </button>
        <button
          type="button"
          className={snapshot.query.includes('is:closed') ? 'is-active' : ''}
          onClick={() => {
            const query = appendIssueQueryToken(snapshot.query, 'is:closed');
            store.setQuery(query);
            setSearch(query);
            void store.loadList(context);
          }}
        >
          <CheckCircle2 size={15} />
          {t('state.closed')}
          <b>{snapshot.counts.closedCount}</b>
        </button>
      </section>
      <section className="issues-list-card">
        {snapshot.loadingList ? (
          <div className="issues-loading">
            <Spin />
          </div>
        ) : null}
        {!snapshot.loadingList && snapshot.rows.length === 0 ? (
          <Empty description={t('list.empty')} />
        ) : null}
        {snapshot.rows.map((issue) => (
          <article
            key={issue.taskId}
            className="issues-row"
            role="button"
            tabIndex={0}
            onClick={() => openDetail(issue)}
            onDoubleClick={() => openDetail(issue, false)}
            onKeyDown={(event) => event.key === 'Enter' && openDetail(issue)}
          >
            <span className={`issues-state-icon is-${issue.taskState === 'O' ? 'open' : 'closed'}`}>
              {issue.taskState === 'O' ? <CircleDot size={18} /> : <CheckCircle2 size={18} />}
            </span>
            <div className="issues-row__body">
              <div className="issues-row__title">
                <strong>{issue.taskTitle}</strong>
                <Tag>{getTypeText()[issue.taskClass]}</Tag>
                {labelsOf(issue).map((label) => (
                  <span
                    key={label}
                    className="issues-label"
                    style={{ background: labelColor(label) }}
                  >
                    {label}
                  </span>
                ))}
              </div>
              <div className="issues-row__meta">
                #{issue.issueNo} · {issue.taskReporterName ?? issue.taskReporter}{' '}
                {t('list.updated')} {formatDate(issue.lastUpdateTime)}
              </div>
            </div>
            <div className="issues-row__aside">
              {issue.taskOfficer ? (
                <Tooltip title={issue.taskOfficerName ?? issue.taskOfficer}>
                  <Avatar size={24}>
                    {(issue.taskOfficerName ?? issue.taskOfficer).slice(0, 1)}
                  </Avatar>
                </Tooltip>
              ) : (
                <span className="issues-unassigned">{t('common.unassigned')}</span>
              )}
              <span>
                <MessageSquare size={14} />
                {issue.commentCount ?? 0}
              </span>
            </div>
          </article>
        ))}
      </section>
      <Pagination
        current={snapshot.page}
        pageSize={snapshot.pageSize}
        total={snapshot.total}
        showSizeChanger={false}
        showTotal={(total) => t('list.total', { count: total })}
        onChange={(page) => {
          store.setPage(page);
          void store.loadList(context);
        }}
      />
    </main>
  );
}

function canEditIssue(issue: IssueRecord, capabilities?: IssueCapabilities) {
  return Boolean(
    capabilities &&
    (capabilities.canEditAny ||
      (issue.taskState === 'O' && issue.taskReporter === capabilities.userCode)),
  );
}

export function IssueDetailView({
  context,
  tab,
  store,
  saveRegistry,
}: {
  context: PluginContext;
  tab: WorkbenchViewRenderContext;
  store: IssueStore;
  saveRegistry: IssueSaveRegistry;
}) {
  const { t } = useTranslation('pluginIssues');

  const snapshot = useIssueStore(store);
  const taskId =
    typeof tab.params?.taskId === 'string' ? tab.params.taskId : (tab.instanceId ?? '');
  const issue = snapshot.details[taskId];
  const comments = snapshot.comments[taskId] ?? [];
  const [editing, setEditing] = useState(false);
  const [comment, setComment] = useState('');
  const [posting, setPosting] = useState(false);

  useEffect(() => {
    void store.loadBootstrap(context);
    void Promise.all([
      store.loadDetail(context, taskId),
      store.loadComments(context, taskId),
    ]).catch((error) => {
      getPluginFeedbackAccess(context).notifications?.error?.(
        error instanceof Error ? error.message : String(error),
      );
    });
  }, [context, store, taskId]);

  const handleResourceLink = (href: string, event: MouseEvent) => {
    const match = href.match(/^#locode-resource\/(page|api)\/([^/]+)$/);
    if (!match) return;
    event.preventDefault();
    void getPluginCommandAccess(context).execute('engine.openResource', {
      fileId: decodeURIComponent(match[2] ?? ''),
      preview: true,
    });
  };

  if (!issue)
    return (
      <div className="issues-page">
        <Skeleton active />
      </div>
    );
  if (editing) {
    return (
      <IssueEditor
        context={context}
        tab={tab}
        store={store}
        saveRegistry={saveRegistry}
        issue={issue}
        onCancel={() => setEditing(false)}
        onSaved={() => setEditing(false)}
      />
    );
  }

  const changeState = async () => {
    try {
      await updateState(context, issue.taskId, issue.taskState === 'O' ? 'C' : 'O');
      await store.invalidate(context, issue.taskId);
      await store.loadDetail(context, issue.taskId, true);
    } catch (error) {
      getPluginFeedbackAccess(context).notifications?.error?.(
        error instanceof Error ? error.message : String(error),
      );
    }
  };
  const postComment = async () => {
    if (!comment.trim()) return;
    setPosting(true);
    try {
      await addComment(context, taskId, canonicalizeIssueMarkdown(comment.trim()));
      setComment('');
      await Promise.all([
        store.loadComments(context, taskId),
        store.loadDetail(context, taskId, true),
        store.loadBootstrap(context),
      ]);
    } catch (error) {
      getPluginFeedbackAccess(context).notifications?.error?.(
        error instanceof Error ? error.message : String(error),
      );
    } finally {
      setPosting(false);
    }
  };
  const references = resolveResourceReferences(issue.taskContent ?? '', context);

  return (
    <main className="issues-page issues-detail">
      <header className="issues-detail__header">
        <div>
          <div className="issues-detail__title-line">
            <h1>{issue.taskTitle}</h1>
            <span>#{issue.issueNo}</span>
          </div>
          <p>
            <Tag color={issue.taskState === 'O' ? 'green' : 'purple'}>
              {issue.taskState === 'O' ? t('state.open') : t('state.closed')}
            </Tag>
            {issue.taskReporterName ?? issue.taskReporter} {t('detail.created')}
            {formatDate(issue.createTime)}
          </p>
        </div>
        <Space>
          {canEditIssue(issue, snapshot.capabilities) ? (
            <Button
              onClick={() => {
                setEditing(true);
                void openView(context, {
                  viewId: ISSUES_DETAIL_VIEW_ID,
                  instanceId: taskId,
                  label: `#${issue.issueNo} ${issue.taskTitle}`,
                  preview: false,
                  params: { taskId },
                });
              }}
            >
              {t('common.edit')}
            </Button>
          ) : null}
          {snapshot.capabilities?.canChangeState ? (
            <Button
              icon={issue.taskState === 'O' ? <CheckCircle2 size={14} /> : <RotateCcw size={14} />}
              onClick={() => void changeState()}
            >
              {issue.taskState === 'O' ? t('detail.close') : t('detail.reopen')}
            </Button>
          ) : null}
        </Space>
      </header>
      <div className="issues-detail__grid">
        <section className="issues-detail__main">
          <Card className="issues-markdown-card">
            {issue.taskContent ? (
              <VditorPreview
                value={materializeIssueMarkdown(issue.taskContent, context)}
                onLinkClick={handleResourceLink}
              />
            ) : (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('detail.emptyBody')} />
            )}
          </Card>
          <div className="issues-timeline-title">
            <MessageSquare size={17} />
            {t('detail.comments')}
            {comments.length}
          </div>
          <div className="issues-comments">
            {comments.map((item) => (
              <article key={item.logId} className="issues-comment">
                <header>
                  <Avatar size={26}>{(item.userName ?? item.userCode).slice(0, 1)}</Avatar>
                  <strong>{item.userName ?? item.userCode}</strong>
                  <time>{formatDate(item.logTime)}</time>
                </header>
                <VditorPreview
                  value={materializeIssueMarkdown(item.logContent, context)}
                  onLinkClick={handleResourceLink}
                />
              </article>
            ))}
          </div>
          {snapshot.capabilities?.canComment ? (
            <Card title={t('detail.addComment')} className="issues-comment-editor">
              <VditorContent
                value={comment}
                height={230}
                minHeight={160}
                onChange={setComment}
                options={{
                  hint: { delay: 150, extend: [{ key: '@', hint: createResourceHint(context) }] },
                }}
                upload={{
                  folderPath: 'static/issues',
                  accept: 'image/png,image/jpeg,image/webp,image/gif',
                  allowedMimeTypes: IMAGE_TYPES,
                  maxFileSize: 10 * 1024 * 1024,
                  backend: context.backend,
                  commandExecutor: (commandId, payload) =>
                    getPluginCommandAccess(context).execute(commandId, payload),
                  resolveUrl: getVditorPreviewUrl,
                }}
              />
              <div className="issues-editor-actions">
                <Button
                  type="primary"
                  loading={posting}
                  disabled={!comment.trim()}
                  onClick={() => void postComment()}
                >
                  {t('detail.comments')}
                </Button>
              </div>
            </Card>
          ) : null}
        </section>
        <aside className="issues-detail__aside">
          <MetaItem label={t('common.type')} value={getTypeText()[issue.taskClass]} />
          <MetaItem label={t('common.priority')} value={getPriorityText()[issue.taskPriority]} />
          <MetaItem
            label={t('common.assignee')}
            value={issue.taskOfficerName ?? issue.taskOfficer ?? t('common.unassigned')}
          />
          <MetaItem
            label={t('common.deadline')}
            value={issue.deadlineTime ? formatDate(issue.deadlineTime) : t('common.notSet')}
          />
          <div className="issues-meta-item">
            <label>{t('common.labels')}</label>
            <div>
              {labelsOf(issue).length
                ? labelsOf(issue).map((label) => (
                    <span
                      key={label}
                      className="issues-label"
                      style={{ background: labelColor(label) }}
                    >
                      {label}
                    </span>
                  ))
                : t('common.none')}
            </div>
          </div>
          <div className="issues-meta-item">
            <label>{t('detail.relatedResources')}</label>
            {references.length ? (
              references.map((reference) => (
                <div key={`${reference.type}:${reference.fileId}`} className="issues-reference">
                  <span>
                    {reference.type === 'page' ? t('resource.page') : t('resource.api')} ·{' '}
                    {reference.currentLabel ?? reference.originalLabel}
                    {reference.missing ? t('resource.missing') : ''}
                  </span>
                  <Space size={4}>
                    <Button
                      size="small"
                      type="link"
                      disabled={reference.missing}
                      onClick={() =>
                        void getPluginCommandAccess(context).execute('engine.openResource', {
                          fileId: reference.fileId,
                        })
                      }
                    >
                      {t('resource.openEditor')}
                    </Button>
                    {reference.type === 'page' ? (
                      <Button
                        size="small"
                        type="link"
                        disabled={reference.missing}
                        onClick={() =>
                          void getPluginCommandAccess(context).execute(
                            'engine.openRuntimeResource',
                            {
                              fileId: reference.fileId,
                              issueNo: issue.issueNo,
                              taskId: issue.taskId,
                            },
                          )
                        }
                      >
                        {t('resource.openRuntime')}
                      </Button>
                    ) : null}
                  </Space>
                </div>
              ))
            ) : (
              <span>{t('resource.notLinked')}</span>
            )}
          </div>
        </aside>
      </div>
    </main>
  );
}

function MetaItem({ label, value }: { label: string; value: string }) {
  return (
    <div className="issues-meta-item">
      <label>{label}</label>
      <span>{value}</span>
    </div>
  );
}

function issueToDraft(issue: IssueRecord): IssueDraft {
  return {
    taskTitle: issue.taskTitle,
    taskContent: issue.taskContent ?? '',
    taskClass: issue.taskClass,
    taskPriority: issue.taskPriority,
    labels: labelsOf(issue),
    ...(issue.taskOfficer ? { taskOfficer: issue.taskOfficer } : {}),
    ...(issue.deadlineTime ? { deadlineTime: issue.deadlineTime } : {}),
    ...(issue.moduleId ? { moduleId: issue.moduleId } : {}),
    ...(issue.optMethod ? { optMethod: issue.optMethod } : {}),
    ...(issue.lastUpdateTime ? { lastUpdateTime: issue.lastUpdateTime } : {}),
  };
}

export function IssueComposeView(props: {
  context: PluginContext;
  tab: WorkbenchViewRenderContext;
  store: IssueStore;
  saveRegistry: IssueSaveRegistry;
}) {
  return <IssueEditor {...props} />;
}

function IssueEditor({
  context,
  tab,
  store,
  saveRegistry,
  issue,
  onCancel,
  onSaved,
}: {
  context: PluginContext;
  tab: WorkbenchViewRenderContext;
  store: IssueStore;
  saveRegistry: IssueSaveRegistry;
  issue?: IssueRecord;
  onCancel?: () => void;
  onSaved?: () => void;
}) {
  const { t } = useTranslation('pluginIssues');

  const snapshot = useIssueStore(store);
  const commandAccess = useMemo(() => getPluginCommandAccess(context), [context]);
  const feedbackAccess = useMemo(() => getPluginFeedbackAccess(context), [context]);
  const storageAccess = useMemo(() => getPluginStorageAccess(context), [context]);
  const resourceType =
    tab.params?.issueResourceType === 'api'
      ? 'api'
      : tab.params?.issueResourceType === 'page'
        ? 'page'
        : undefined;
  const resourceId =
    typeof tab.params?.issueResourceId === 'string' ? tab.params.issueResourceId : undefined;
  const resourceName =
    typeof tab.params?.issueResourceName === 'string'
      ? tab.params.issueResourceName
      : t('sidebar.currentResource');
  const linkedResource =
    resourceType && resourceId ? createResourceMarker(resourceType, resourceId, resourceName) : '';
  const requestedTemplateId = isIssueTemplateId(tab.params?.issueTemplateId)
    ? tab.params.issueTemplateId
    : resourceType && resourceId
      ? 'bug'
      : undefined;
  const defaultDraft = issue
    ? issueToDraft(issue)
    : {
        ...EMPTY_DRAFT,
        ...(requestedTemplateId ? { issueTemplateId: requestedTemplateId } : {}),
        ...(isStandardIssueTemplateId(requestedTemplateId)
          ? {
              taskClass: ISSUE_TEMPLATES[requestedTemplateId].taskClass,
              labels: [ISSUE_TEMPLATES[requestedTemplateId].systemLabel],
            }
          : {}),
        ...(requestedTemplateId === 'blank' && linkedResource
          ? { taskContent: `## 关联资源\n${linkedResource}` }
          : {}),
      };
  const defaultComposeDraft = createIssueComposeDraft(defaultDraft, requestedTemplateId, {
    ...(linkedResource ? { relatedResources: linkedResource } : {}),
  });
  const [draft, setDraft] = useState<IssueDraft>(defaultComposeDraft.issueDraft);
  const [templateId, setTemplateId] = useState<IssueTemplateId | undefined>(requestedTemplateId);
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const initialRef = useRef(JSON.stringify(issue ? defaultDraft : defaultComposeDraft));
  const draftKey = `${context.backend?.applicationId ?? 'unknown'}:${context.backend?.userCode ?? 'unknown'}:${tab.fileId}`;

  useEffect(() => {
    void store.loadBootstrap(context);
    let disposed = false;
    void storageAccess.persistence?.getJSON<unknown>('issues.drafts', draftKey).then((saved) => {
      if (disposed) return;
      if (issue) {
        const value = saved && typeof saved === 'object' ? (saved as IssueDraft) : defaultDraft;
        setDraft(value);
        initialRef.current = JSON.stringify(defaultDraft);
      } else {
        const value = restoreIssueComposeDraft(saved, defaultComposeDraft, {
          preferFallbackTemplate: Boolean(requestedTemplateId),
        });
        setDraft(value.issueDraft);
        setTemplateId(value.templateId);
        initialRef.current = JSON.stringify(defaultComposeDraft);
      }
      setReady(true);
    });
    if (!storageAccess.persistence) setReady(true);
    return () => {
      disposed = true;
    };
  }, []);

  const persistedDraft: IssueDraft | IssueComposeDraft = issue
    ? draft
    : {
        version: ISSUE_COMPOSE_DRAFT_VERSION,
        ...(templateId ? { templateId } : {}),
        templateVersion: isStandardIssueTemplateId(templateId)
          ? ISSUE_TEMPLATES[templateId].version
          : 1,
        issueDraft: draft,
      };
  const persistedDraftJson = JSON.stringify(persistedDraft);
  const dirty = ready && persistedDraftJson !== initialRef.current;
  useEffect(() => {
    if (!ready) return;
    void commandAccess.execute('tab.syncState', { fileId: tab.fileId, isDirty: dirty });
    if (dirty)
      void storageAccess.persistence?.setJSON(
        'issues.drafts',
        draftKey,
        JSON.parse(persistedDraftJson),
      );
  }, [
    commandAccess,
    draftKey,
    dirty,
    persistedDraftJson,
    ready,
    storageAccess.persistence,
    tab.fileId,
  ]);

  const selectTemplate = useCallback(
    async (nextTemplateId: IssueTemplateId) => {
      if (
        templateId &&
        templateId !== nextTemplateId &&
        hasIssueTemplateContent(draft, templateId)
      ) {
        const confirmed =
          (await feedbackAccess.dialogs?.confirm?.(issueText('editor.changeTemplateConfirm'))) ??
          true;
        if (!confirmed) return;
      }
      const previousSystemLabels = new Set(['bug', 'feature', 'task']);
      const nextTemplate = isStandardIssueTemplateId(nextTemplateId)
        ? ISSUE_TEMPLATES[nextTemplateId]
        : undefined;
      setTemplateId(nextTemplateId);
      setSubmitted(false);
      setDraft((current) => ({
        ...current,
        issueTemplateId: nextTemplateId,
        taskClass: nextTemplate?.taskClass ?? current.taskClass,
        labels: [
          ...(nextTemplate ? [nextTemplate.systemLabel] : []),
          ...current.labels.filter((label) => !previousSystemLabels.has(label.toLowerCase())),
        ],
        taskContent: isStandardIssueTemplateId(nextTemplateId)
          ? createIssueTemplateMarkdown(nextTemplateId, {
              ...(linkedResource ? { relatedResources: linkedResource } : {}),
            })
          : linkedResource
            ? `## 关联资源\n\n${linkedResource}`
            : '',
      }));
    },
    [draft, feedbackAccess.dialogs, linkedResource, templateId],
  );

  const returnToTemplateChooser = useCallback(async () => {
    if (hasIssueTemplateContent(draft, templateId)) {
      const confirmed =
        (await feedbackAccess.dialogs?.confirm?.(issueText('editor.changeTemplateConfirm'))) ??
        true;
      if (!confirmed) return;
    }
    setTemplateId(undefined);
    setSubmitted(false);
    setDraft((current) => ({
      ...current,
      issueTemplateId: undefined,
      taskContent: '',
      labels: current.labels.filter(
        (label) => !['bug', 'feature', 'task'].includes(label.toLowerCase()),
      ),
    }));
  }, [draft, feedbackAccess.dialogs, templateId]);

  const discard = useCallback(async () => {
    if (dirty) {
      const confirmed =
        (await feedbackAccess.dialogs?.confirm?.(issueText('editor.discardConfirm'))) ?? true;
      if (!confirmed) return;
    }
    await storageAccess.persistence?.remove('issues.drafts', draftKey);
    await commandAccess.execute('tab.syncState', { fileId: tab.fileId, isDirty: false });
    if (onCancel) {
      onCancel();
    } else {
      await commandAccess.execute('tab.close', { fileId: tab.fileId });
    }
  }, [
    commandAccess,
    dirty,
    draftKey,
    feedbackAccess.dialogs,
    onCancel,
    storageAccess.persistence,
    tab.fileId,
  ]);

  const save = useCallback(async () => {
    if (!draft.taskTitle.trim() || saving || (!issue && !templateId)) return;
    setSubmitted(true);
    if (!issue && isStandardIssueTemplateId(templateId)) {
      const missingFields = getMissingTemplateFields(templateId, draft.taskContent);
      if (missingFields.length > 0) {
        feedbackAccess.notifications?.error?.(
          issueText('editor.missingFields', {
            fields: missingFields
              .map((field) => issueText(`templates.${templateId}.fields.${field.id}`))
              .join(issueText('fields.separator')),
          }),
        );
        return;
      }
    }
    setSaving(true);
    try {
      if (issue?.lastUpdateTime) {
        const latest = await getIssue(context, issue.taskId);
        if (latest.lastUpdateTime && latest.lastUpdateTime !== issue.lastUpdateTime) {
          const overwrite = await feedbackAccess.dialogs?.confirm?.(
            issueText('editor.overwriteConfirm'),
          );
          if (!overwrite) return;
        }
      }
      const template = isStandardIssueTemplateId(templateId)
        ? ISSUE_TEMPLATES[templateId]
        : undefined;
      const normalizedDraft: IssueDraft = {
        ...draft,
        taskTitle: draft.taskTitle.trim(),
        taskContent: canonicalizeIssueMarkdown(draft.taskContent),
        ...(!issue && templateId ? { issueTemplateId: templateId } : {}),
        ...(template
          ? {
              taskClass: template.taskClass,
              labels: [
                template.systemLabel,
                ...draft.labels.filter(
                  (label) => label.toLowerCase() !== template.systemLabel.toLowerCase(),
                ),
              ],
            }
          : {}),
      };
      let saved: IssueRecord;
      if (issue) {
        saved = await updateIssue(context, issue.taskId, normalizedDraft);
        if (snapshot.capabilities?.canManageLabels)
          saved = await updateLabels(context, issue.taskId, normalizedDraft.labels);
        if (snapshot.capabilities?.canAssign)
          saved = await updateAssignee(context, issue.taskId, normalizedDraft.taskOfficer);
      } else {
        saved = await createIssue(context, normalizedDraft);
      }
      initialRef.current = JSON.stringify(normalizedDraft);
      setDraft(normalizedDraft);
      await storageAccess.persistence?.remove('issues.drafts', draftKey);
      await commandAccess.execute('tab.syncState', { fileId: tab.fileId, isDirty: false });
      await store.invalidate(context, saved.taskId);
      feedbackAccess.notifications?.success?.(
        issue ? issueText('editor.saved') : issueText('editor.created', { number: saved.issueNo }),
      );
      if (!issue) {
        await openView(context, {
          viewId: ISSUES_DETAIL_VIEW_ID,
          instanceId: saved.taskId,
          label: `#${saved.issueNo} ${saved.taskTitle}`,
          preview: false,
          params: { taskId: saved.taskId },
        });
        await commandAccess.execute('tab.close', { fileId: tab.fileId });
      }
      onSaved?.();
    } catch (error) {
      feedbackAccess.notifications?.error?.(error instanceof Error ? error.message : String(error));
    } finally {
      setSaving(false);
    }
  }, [
    commandAccess,
    context,
    draft,
    draftKey,
    feedbackAccess.dialogs,
    feedbackAccess.notifications,
    issue,
    onSaved,
    saving,
    snapshot.capabilities,
    storageAccess.persistence,
    store,
    tab.fileId,
    templateId,
  ]);

  useEffect(() => saveRegistry.register(save), [save, saveRegistry]);
  if (!ready)
    return (
      <div className="issues-page">
        <Skeleton active />
      </div>
    );
  const deadlineValue =
    draft.deadlineTime && dayjs(draft.deadlineTime).isValid() ? dayjs(draft.deadlineTime) : null;
  const activeTemplate = isStandardIssueTemplateId(templateId)
    ? ISSUE_TEMPLATES[templateId]
    : undefined;
  const missingTemplateFields =
    submitted && activeTemplate
      ? getMissingTemplateFields(activeTemplate.id, draft.taskContent)
      : [];
  const canSave = Boolean(draft.taskTitle.trim() && (issue || templateId));

  if (!issue && !templateId) {
    const templateCards = Object.values(ISSUE_TEMPLATES);
    const templateIcons = {
      bug: <Bug size={22} />,
      feature: <Lightbulb size={22} />,
      task: <Wrench size={22} />,
    };
    return (
      <main className="issues-page issues-template-page">
        <header className="issues-page__header">
          <div>
            <h1>{t('navigation.create')}</h1>
            <p>{t('editor.chooserDescription')}</p>
          </div>
          <Button onClick={() => void discard()}>{t('common.discard')}</Button>
        </header>
        <section className="issues-template-chooser" aria-label={t('editor.chooserLabel')}>
          {templateCards.map((template) => (
            <button
              key={template.id}
              type="button"
              className={`issues-template-card is-${template.id}`}
              onClick={() => void selectTemplate(template.id)}
            >
              <span className="issues-template-card__icon">{templateIcons[template.id]}</span>
              <span className="issues-template-card__body">
                <strong>{t(`templates.${template.id}.name`)}</strong>
                <span>{t(`templates.${template.id}.summary`)}</span>
                <small>{t(`templates.${template.id}.scenario`)}</small>
              </span>
              <span className="issues-template-card__action">{t('editor.useTemplate')}</span>
            </button>
          ))}
          {snapshot.capabilities?.canCreateBlank ? (
            <button
              type="button"
              className="issues-template-card is-blank"
              onClick={() => void selectTemplate('blank')}
            >
              <span className="issues-template-card__icon">
                <FileText size={22} />
              </span>
              <span className="issues-template-card__body">
                <strong>{t('editor.blankTitle')}</strong>
                <span>{t('editor.blankDescription')}</span>
                <small>{t('editor.blankScenario')}</small>
              </span>
              <span className="issues-template-card__action">{t('editor.createBlank')}</span>
            </button>
          ) : null}
        </section>
      </main>
    );
  }

  return (
    <main className="issues-page issues-editor-page">
      <header className="issues-page__header">
        <div>
          <h1>
            {issue
              ? t('editor.editNumber', { number: issue.issueNo })
              : activeTemplate
                ? t(`templates.${activeTemplate.id}.composeTitle`)
                : t('navigation.create')}
          </h1>
          <p>
            {activeTemplate
              ? t('editor.templateHelp', { name: t(`templates.${activeTemplate.id}.name`) })
              : t('editor.bodyHelp')}
          </p>
        </div>
        <Space>
          <Button onClick={() => void discard()}>{t('common.discard')}</Button>
          <Button type="primary" loading={saving} disabled={!canSave} onClick={() => void save()}>
            {t('common.save')}
            <span className="issues-save-hint">Ctrl/⌘ S</span>
          </Button>
        </Space>
      </header>
      <div className="issues-editor-grid">
        <section className="issues-editor-main">
          <Input
            size="large"
            value={draft.taskTitle}
            maxLength={200}
            showCount
            placeholder={t('editor.titlePlaceholder')}
            onChange={(event) =>
              setDraft((current) => ({ ...current, taskTitle: event.target.value }))
            }
          />
          {missingTemplateFields.length > 0 ? (
            <Alert
              type="error"
              showIcon
              message={t('editor.missingSections', {
                fields: missingTemplateFields
                  .map((field) => t(`templates.${activeTemplate?.id}.fields.${field.id}`))
                  .join(t('fields.separator')),
              })}
            />
          ) : linkedResource ? (
            <Alert
              type="info"
              showIcon
              message={t('editor.linkedResource', { name: resourceName })}
            />
          ) : null}
          <div className="issues-editor-vditor">
            <VditorContent
              value={materializeIssueMarkdown(draft.taskContent, context)}
              className="issues-editor-vditor__content"
              height="100%"
              minHeight={360}
              onChange={(value) =>
                setDraft((current) => ({
                  ...current,
                  taskContent: canonicalizeIssueMarkdown(value),
                }))
              }
              options={{
                hint: {
                  delay: 150,
                  extend: [{ key: '@', hint: createResourceHint(context, resourceId) }],
                },
              }}
              upload={{
                folderPath: 'static/issues',
                accept: 'image/png,image/jpeg,image/webp,image/gif',
                allowedMimeTypes: IMAGE_TYPES,
                maxFileSize: 10 * 1024 * 1024,
                backend: context.backend,
                commandExecutor: (commandId, payload) => commandAccess.execute(commandId, payload),
                resolveUrl: getVditorPreviewUrl,
              }}
            />
          </div>
        </section>
        <aside className="issues-editor-aside">
          {!issue ? (
            <Button onClick={() => void returnToTemplateChooser()}>
              {t('editor.changeTemplate')}
            </Button>
          ) : null}
          <label>{t('common.type')}</label>
          <Select
            value={draft.taskClass}
            disabled={Boolean(activeTemplate)}
            onChange={(taskClass) => setDraft((current) => ({ ...current, taskClass }))}
            options={Object.entries(getTypeText()).map(([value, label]) => ({ value, label }))}
          />
          <label>{t('common.priority')}</label>
          <Select
            value={draft.taskPriority}
            onChange={(taskPriority) => setDraft((current) => ({ ...current, taskPriority }))}
            options={Object.entries(getPriorityText()).map(([value, label]) => ({ value, label }))}
          />
          <label>{t('common.assignee')}</label>
          <Select
            allowClear
            showSearch
            disabled={!snapshot.capabilities?.canAssign}
            value={draft.taskOfficer ?? null}
            placeholder={t('common.unassigned')}
            optionFilterProp="label"
            onChange={(taskOfficer) =>
              setDraft((current) => ({ ...current, taskOfficer: taskOfficer || undefined }))
            }
            options={snapshot.members.map((member) => ({
              value: member.userCode,
              label: member.userName ?? member.userCode,
            }))}
          />
          <label>{t('common.labels')}</label>
          <Select
            mode="tags"
            disabled={!snapshot.capabilities?.canManageLabels}
            value={draft.labels}
            tokenSeparators={[',']}
            onChange={(labels) =>
              setDraft((current) => ({
                ...current,
                labels: [
                  ...(activeTemplate ? [activeTemplate.systemLabel] : []),
                  ...new Set(
                    labels
                      .map((label) => label.trim())
                      .filter(
                        (label) =>
                          Boolean(label) &&
                          (!activeTemplate ||
                            label.toLowerCase() !== activeTemplate.systemLabel.toLowerCase()),
                      ),
                  ),
                ],
              }))
            }
            options={snapshot.labelSuggestions.map((label) => ({ value: label, label }))}
          />
          <label>{t('common.deadline')}</label>
          <DatePicker
            showTime
            value={deadlineValue}
            placeholder={t('editor.deadlinePlaceholder')}
            onChange={(value) =>
              setDraft((current) => ({
                ...current,
                deadlineTime: value ? value.toISOString() : undefined,
              }))
            }
          />
          <div className="issues-editor-note">
            <CalendarClock size={15} />
            <span>{t('editor.draftHelp')}</span>
          </div>
        </aside>
      </div>
    </main>
  );
}

export function IssuesStatsView({ context, store }: { context: PluginContext; store: IssueStore }) {
  const { t } = useTranslation('pluginIssues');

  const snapshot = useIssueStore(store);
  const [state, setState] = useState<'O' | 'C' | 'all'>('O');
  const [days, setDays] = useState<7 | 30 | 90>(30);
  useEffect(() => {
    void Promise.all([store.loadBootstrap(context), store.loadStats(context, state, days)]);
  }, [context, days, state, store]);
  const stats = snapshot.stats;
  const drill = (token: string) => {
    const stateToken = state === 'O' ? 'is:open' : state === 'C' ? 'is:closed' : 'is:all';
    const query = token.startsWith('is:') ? token : `${stateToken}${token ? ` ${token}` : ''}`;
    store.setQuery(query);
    void openView(context, {
      viewId: ISSUES_LIST_VIEW_ID,
      label: t('navigation.list'),
      preview: false,
      params: { query },
    });
  };
  const typeNames: Record<string, string> = {
    B: t('type.bug'),
    F: t('type.feature'),
    T: t('type.task'),
  };
  return (
    <main className="issues-page">
      <header className="issues-page__header">
        <div>
          <h1>{t('navigation.stats')}</h1>
          <p>{t('stats.subtitle')}</p>
        </div>
        <Space>
          <Select
            value={state}
            onChange={setState}
            options={[
              { value: 'O', label: t('state.open') },
              { value: 'C', label: t('state.closed') },
              { value: 'all', label: t('common.all') },
            ]}
          />
          <Select
            value={days}
            onChange={setDays}
            options={[7, 30, 90].map((value) => ({
              value,
              label: t('stats.recentDays', { count: value }),
            }))}
          />
        </Space>
      </header>
      {snapshot.loadingStats || !stats ? (
        <Skeleton active />
      ) : (
        <>
          <section className="issues-stat-cards">
            <Card onClick={() => drill('is:all')}>
              <Statistic title={t('common.all')} value={stats.totals.totalCount} />
            </Card>
            <Card onClick={() => drill('is:open')}>
              <Statistic
                title={t('state.open')}
                value={stats.totals.openCount}
                valueStyle={{ color: '#20a162' }}
              />
            </Card>
            <Card onClick={() => drill('is:closed')}>
              <Statistic
                title={t('state.closed')}
                value={stats.totals.closedCount}
                valueStyle={{ color: '#7c3aed' }}
              />
            </Card>
            <Card onClick={() => drill('is:open assignee:none')}>
              <Statistic title={t('common.unassigned')} value={stats.totals.unassignedCount} />
            </Card>
            <Card onClick={() => drill('is:open assignee:@me')}>
              <Statistic title={t('common.mine')} value={stats.totals.mineCount} />
            </Card>
          </section>
          <section className="issues-chart-grid">
            <Card title={t('stats.trend', { count: days })} className="is-wide">
              <Suspense fallback={<Spin />}>
                <LazyIssueTrendChart stats={stats} />
              </Suspense>
            </Card>
            <Card title={t('stats.typeDistribution')}>
              <Suspense fallback={<Spin />}>
                <LazyIssueDistributionChart
                  data={stats.byType.map((item) => ({
                    ...item,
                    name: typeNames[item.key] ?? item.key,
                  }))}
                  onSelect={(key: string) => drill(`type:${key}`)}
                />
              </Suspense>
            </Card>
            <Card title={t('stats.priorityDistribution')}>
              <Suspense fallback={<Spin />}>
                <LazyIssueDistributionChart
                  data={stats.byPriority.map((item) => ({
                    ...item,
                    name: getPriorityText()[item.key as IssuePriority] ?? item.name ?? item.key,
                  }))}
                  onSelect={(key: string) => drill(`priority:${key}`)}
                />
              </Suspense>
            </Card>
            <Card title={t('stats.assigneeDistribution')}>
              <Suspense fallback={<Spin />}>
                <LazyIssueDistributionChart
                  data={stats.byAssignee.map((item) => ({
                    ...item,
                    name:
                      snapshot.members.find((member) => member.userCode === item.key)?.userName ??
                      (item.key === '__unassigned__' ? t('common.unassigned') : item.key),
                  }))}
                  onSelect={(key: string) =>
                    drill(key === '__unassigned__' ? 'assignee:none' : `assignee:${key}`)
                  }
                />
              </Suspense>
            </Card>
            <Card title={t('stats.labelDistribution')}>
              <Suspense fallback={<Spin />}>
                <LazyIssueDistributionChart
                  data={stats.byLabel}
                  onSelect={(key: string) => drill(`label:"${key}"`)}
                />
              </Suspense>
            </Card>
          </section>
        </>
      )}
    </main>
  );
}
