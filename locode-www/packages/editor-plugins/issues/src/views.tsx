import { i18n, useTranslation } from '@shenbi/i18n';
import { issueText } from './i18n';
import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  Avatar,
  Button,
  Card,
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
  CheckCircle2,
  CircleDot,
  ListFilter,
  MessageSquare,
  PanelLeftOpen,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  UserRound,
} from 'lucide-react';
import {
  getPluginCommandAccess,
  getPluginFeedbackAccess,
  type PluginContext,
  type SidebarTabRenderContext,
  type WorkbenchViewRenderContext,
} from '@shenbi/editor-plugin-api';
import { getVditorPreviewUrl, VditorContent, VditorPreview } from '@shenbi/vditor-tools';
import { IssueEditor as SharedIssueEditor } from './IssueEditor';
import { addComment, updateAssignee, updateState } from './api';
import {
  ISSUES_COMPOSE_VIEW_ID,
  ISSUES_DETAIL_VIEW_ID,
  ISSUES_LIST_VIEW_ID,
  ISSUES_STATS_VIEW_ID,
} from './constants';
import {
  canonicalizeIssueMarkdown,
  createResourceHint,
  materializeIssueMarkdown,
  resolveResourceReferences,
} from './markdown';
import { appendIssueQueryToken } from './query';
import { IssueSaveRegistry } from './save-registry';
import { IssueStore, useIssueStore } from './store';
import type {
  IssueCapabilities,
  IssueClass,
  IssuePriority,
  IssueRecord,
  IssueState,
} from './types';

const LazyIssueTrendChart = React.lazy(() =>
  import('./IssueCharts').then((module) => ({ default: module.IssueTrendChart })),
);
const LazyIssueDistributionChart = React.lazy(() =>
  import('./IssueCharts').then((module) => ({ default: module.IssueDistributionChart })),
);
const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];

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
}: {
  context: SidebarTabRenderContext;
  store: IssueStore;
}) {
  const { t } = useTranslation('pluginIssues');

  const pluginContext = context.environment.pluginContext;
  const snapshot = useIssueStore(store);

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

  return (
    <div className="issues-sidebar">
      <div className="issues-sidebar__brand">
        <span className="issues-sidebar__logo">
          <CircleDot size={19} />
        </span>
        <div>
          <strong>{t('navigation.issues')}</strong>
          <small>{t('sidebar.subtitle')}</small>
        </div>
      </div>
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
      </div>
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
  const [assigning, setAssigning] = useState(false);
  const assigningRef = useRef(false);
  const assignmentScopeRef = useRef({
    active: true,
    applicationId: context.backend?.applicationId,
    taskId,
  });

  useEffect(() => {
    const assignmentScope = {
      active: true,
      applicationId: context.backend?.applicationId,
      taskId,
    };
    assignmentScopeRef.current = assignmentScope;
    assigningRef.current = false;
    setAssigning(false);
    void store.loadBootstrap(context);
    void Promise.all([
      store.loadDetail(context, taskId),
      store.loadComments(context, taskId),
    ]).catch((error) => {
      getPluginFeedbackAccess(context).notifications?.error?.(
        error instanceof Error ? error.message : String(error),
      );
    });
    return () => {
      assignmentScope.active = false;
    };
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
  const changeAssignee = async (userCode?: string) => {
    if (
      !snapshot.capabilities?.canAssign ||
      assigningRef.current ||
      (userCode || undefined) === (issue.taskOfficer || undefined)
    )
      return;
    assigningRef.current = true;
    setAssigning(true);
    const assignmentScope = assignmentScopeRef.current;
    const isCurrentAssignment = () =>
      assignmentScope.active &&
      assignmentScopeRef.current === assignmentScope &&
      store.getSnapshot().applicationId === assignmentScope.applicationId;
    try {
      await updateAssignee(context, taskId, userCode);
      if (!isCurrentAssignment()) return;
      await Promise.all([
        store.loadDetail(context, taskId, true),
        store.loadBootstrap(context),
        store.loadList(context),
      ]);
    } catch (error) {
      if (!isCurrentAssignment()) return;
      getPluginFeedbackAccess(context).notifications?.error?.(
        error instanceof Error ? error.message : String(error),
      );
    } finally {
      if (isCurrentAssignment()) {
        assigningRef.current = false;
        setAssigning(false);
      }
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
          {snapshot.capabilities?.canAssign ? (
            <div className="issues-meta-item">
              <label>{t('common.assignee')}</label>
              <div>
                <Select
                  style={{ width: '100%' }}
                  aria-label={t('common.assignee')}
                  allowClear
                  showSearch
                  labelInValue
                  optionFilterProp="label"
                  placeholder={t('common.unassigned')}
                  disabled={assigning}
                  loading={assigning}
                  value={
                    issue.taskOfficer
                      ? {
                          value: issue.taskOfficer,
                          label:
                            issue.taskOfficerName ??
                            snapshot.members.find((member) => member.userCode === issue.taskOfficer)
                              ?.userName ??
                            issue.taskOfficer,
                        }
                      : undefined
                  }
                  options={snapshot.members.map((member) => ({
                    value: member.userCode,
                    label: member.userName ?? member.userCode,
                  }))}
                  onChange={(value) => void changeAssignee(value?.value)}
                />
              </div>
            </div>
          ) : (
            <MetaItem
              label={t('common.assignee')}
              value={issue.taskOfficerName ?? issue.taskOfficer ?? t('common.unassigned')}
            />
          )}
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

export function IssueComposeView(props: {
  context: PluginContext;
  tab: WorkbenchViewRenderContext;
  store: IssueStore;
  saveRegistry: IssueSaveRegistry;
}) {
  return <IssueEditor {...props} />;
}

function IssueEditor(props: {
  context: PluginContext;
  tab: WorkbenchViewRenderContext;
  store: IssueStore;
  saveRegistry: IssueSaveRegistry;
  issue?: IssueRecord;
  onCancel?: () => void;
  onSaved?: () => void;
}) {
  const snapshot = useIssueStore(props.store);
  return (
    <SharedIssueEditor
      {...props}
      metadata={snapshot}
      onInitialize={() => props.store.loadBootstrap(props.context)}
      onSavedIssue={(saved) => props.store.invalidate(props.context, saved.taskId)}
    />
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
