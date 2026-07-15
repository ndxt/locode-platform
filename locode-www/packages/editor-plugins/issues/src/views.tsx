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
  CalendarClock,
  CheckCircle2,
  CircleDot,
  ClipboardList,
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
  getPluginStorageAccess,
  type PluginContext,
  type SidebarTabRenderContext,
  type WorkbenchViewRenderContext,
} from '@shenbi/editor-plugin-api';
import { VditorContent, VditorPreview } from '@shenbi/vditor-tools';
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
import type {
  IssueCapabilities,
  IssueClass,
  IssueDraft,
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
const EMPTY_DRAFT: IssueDraft = {
  taskTitle: '',
  taskContent: '',
  taskClass: 'T',
  taskPriority: 'C',
  labels: [],
};

const TYPE_TEXT: Record<IssueClass, string> = { B: 'Bug', F: '功能', T: '任务' };
const PRIORITY_TEXT: Record<IssuePriority, string> = {
  A: 'A · 紧急',
  B: 'B · 高',
  C: 'C · 中',
  D: 'D · 低',
  E: 'E · 最低',
};

function formatDate(value?: string) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('zh-CN', { hour12: false });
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
  const pluginContext = context.environment.pluginContext;
  const snapshot = useIssueStore(store);
  const openedRef = useRef(false);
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
        label: 'Issue 列表',
        preview: false,
        ...(query !== undefined ? { params: { query } } : {}),
      });
    },
    [pluginContext, store],
  );

  useEffect(() => {
    if (!pluginContext) return;
    store.ensureApplication(pluginContext);
    void store.loadBootstrap(pluginContext);
    if (!openedRef.current) {
      openedRef.current = true;
      showList();
    }
  }, [pluginContext, showList, store]);

  if (!pluginContext)
    return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Issue 服务未就绪" />;
  const currentResource = lastResourceRef.current;

  return (
    <div className="issues-sidebar">
      <div className="issues-sidebar__brand">
        <span className="issues-sidebar__logo">
          <ClipboardList size={19} />
        </span>
        <div>
          <strong>Issues</strong>
          <small>项目问题与需求协作</small>
        </div>
      </div>
      <nav className="issues-sidebar__nav">
        <button type="button" onClick={() => showList()}>
          <ListFilter size={16} />
          <span>Issue 列表</span>
        </button>
        <button
          type="button"
          onClick={() =>
            void openView(pluginContext, {
              viewId: ISSUES_STATS_VIEW_ID,
              label: 'Issue 统计',
              preview: false,
            })
          }
        >
          <BarChart3 size={16} />
          <span>Issue 统计</span>
        </button>
      </nav>
      <div className="issues-sidebar__section-title">快捷筛选</div>
      <div className="issues-sidebar__quick">
        <button type="button" onClick={() => showList('is:open')}>
          <CircleDot size={14} />
          全部 Open <b>{snapshot.counts.openCount}</b>
        </button>
        <button type="button" onClick={() => showList('is:open assignee:@me')}>
          <UserRound size={14} />
          我负责的
        </button>
        <button type="button" onClick={() => showList('is:open assignee:none')}>
          <PanelLeftOpen size={14} />
          未分配
        </button>
        <button
          type="button"
          disabled={!currentResource?.id}
          onClick={() => currentResource?.id && showList(`is:open ${currentResource.id}`)}
        >
          <Search size={14} />
          当前资源相关
        </button>
      </div>
      {currentResource?.name ? (
        <div className="issues-sidebar__resource">
          <small>当前资源</small>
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
          <h1>Issues</h1>
          <p>集中跟踪项目中的缺陷、需求与研发任务</p>
        </div>
        <Button
          type="primary"
          icon={<Plus size={15} />}
          onClick={() =>
            void openView(context, {
              viewId: ISSUES_COMPOSE_VIEW_ID,
              instanceId: 'new',
              label: '新建 Issue',
              preview: false,
            })
          }
        >
          新建 Issue
        </Button>
      </header>
      <section className="issues-list-toolbar">
        <Input
          value={search}
          prefix={<Search size={15} />}
          placeholder={'搜索或输入 is:open label:"need-review" assignee:@me'}
          onChange={(event) => setSearch(event.target.value)}
          onPressEnter={submitQuery}
          allowClear
        />
        <Button onClick={submitQuery}>查询</Button>
        <Button icon={<RefreshCw size={14} />} onClick={() => void store.loadList(context)} />
      </section>
      <section className="issues-filter-bar" aria-label="Issue 筛选器">
        <Select
          allowClear
          placeholder="类型"
          options={Object.entries(TYPE_TEXT).map(([value, label]) => ({ value, label }))}
          onChange={(value) => applyFilter('type', value)}
        />
        <Select
          allowClear
          placeholder="优先级"
          options={Object.entries(PRIORITY_TEXT).map(([value, label]) => ({ value, label }))}
          onChange={(value) => applyFilter('priority', value)}
        />
        <Select
          allowClear
          showSearch
          optionFilterProp="label"
          placeholder="负责人"
          options={[
            { value: '@me', label: '我负责的' },
            { value: 'none', label: '未分配' },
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
          placeholder="创建人"
          options={snapshot.members.map((member) => ({
            value: member.userCode,
            label: member.userName ?? member.userCode,
          }))}
          onChange={(value) => applyFilter('author', value)}
        />
        <Select
          allowClear
          showSearch
          placeholder="标签"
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
          Open <b>{snapshot.counts.openCount}</b>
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
          Closed <b>{snapshot.counts.closedCount}</b>
        </button>
      </section>
      <section className="issues-list-card">
        {snapshot.loadingList ? (
          <div className="issues-loading">
            <Spin />
          </div>
        ) : null}
        {!snapshot.loadingList && snapshot.rows.length === 0 ? (
          <Empty description="没有匹配的 Issue" />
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
                <Tag>{TYPE_TEXT[issue.taskClass]}</Tag>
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
                #{issue.issueNo} · {issue.taskReporterName ?? issue.taskReporter} 创建 · 更新于{' '}
                {formatDate(issue.lastUpdateTime)}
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
                <span className="issues-unassigned">未分配</span>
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
        showTotal={(total) => `共 ${total} 条`}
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
              {issue.taskState === 'O' ? 'Open' : 'Closed'}
            </Tag>
            {issue.taskReporterName ?? issue.taskReporter} 创建于 {formatDate(issue.createTime)}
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
              编辑
            </Button>
          ) : null}
          {snapshot.capabilities?.canChangeState ? (
            <Button
              icon={issue.taskState === 'O' ? <CheckCircle2 size={14} /> : <RotateCcw size={14} />}
              onClick={() => void changeState()}
            >
              {issue.taskState === 'O' ? '关闭 Issue' : '重新打开'}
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
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无正文" />
            )}
          </Card>
          <div className="issues-timeline-title">
            <MessageSquare size={17} />
            评论 {comments.length}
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
            <Card title="添加评论" className="issues-comment-editor">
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
                  resolveUrl: (file) => (file.fileId ? `#locode-file/${file.fileId}` : ''),
                }}
              />
              <div className="issues-editor-actions">
                <Button
                  type="primary"
                  loading={posting}
                  disabled={!comment.trim()}
                  onClick={() => void postComment()}
                >
                  评论
                </Button>
              </div>
            </Card>
          ) : null}
        </section>
        <aside className="issues-detail__aside">
          <MetaItem label="类型" value={TYPE_TEXT[issue.taskClass]} />
          <MetaItem label="优先级" value={PRIORITY_TEXT[issue.taskPriority]} />
          <MetaItem label="负责人" value={issue.taskOfficerName ?? issue.taskOfficer ?? '未分配'} />
          <MetaItem
            label="截止时间"
            value={issue.deadlineTime ? formatDate(issue.deadlineTime) : '未设置'}
          />
          <div className="issues-meta-item">
            <label>标签</label>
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
                : '无'}
            </div>
          </div>
          <div className="issues-meta-item">
            <label>关联页面/API</label>
            {references.length ? (
              references.map((reference) => (
                <div key={`${reference.type}:${reference.fileId}`} className="issues-reference">
                  <span>
                    {reference.type === 'page' ? '页面' : '接口'} ·{' '}
                    {reference.currentLabel ?? reference.originalLabel}
                    {reference.missing ? '（资源已不存在）' : ''}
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
                      在编辑器打开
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
                        运行页
                      </Button>
                    ) : null}
                  </Space>
                </div>
              ))
            ) : (
              <span>未关联</span>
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
    typeof tab.params?.issueResourceName === 'string' ? tab.params.issueResourceName : '当前资源';
  const linkedContent =
    resourceType && resourceId
      ? `\n\n关联资源：${createResourceMarker(resourceType, resourceId, resourceName)}`
      : '';
  const defaultDraft = issue
    ? issueToDraft(issue)
    : { ...EMPTY_DRAFT, taskContent: linkedContent.trim() };
  const [draft, setDraft] = useState<IssueDraft>(defaultDraft);
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const initialRef = useRef(JSON.stringify(defaultDraft));
  const draftKey = `${context.backend?.applicationId ?? 'unknown'}:${context.backend?.userCode ?? 'unknown'}:${tab.fileId}`;

  useEffect(() => {
    void store.loadBootstrap(context);
    let disposed = false;
    void storageAccess.persistence?.getJSON<IssueDraft>('issues.drafts', draftKey).then((saved) => {
      if (disposed) return;
      const value = saved ?? defaultDraft;
      setDraft(value);
      initialRef.current = JSON.stringify(defaultDraft);
      setReady(true);
    });
    if (!storageAccess.persistence) setReady(true);
    return () => {
      disposed = true;
    };
  }, []);

  const dirty = ready && JSON.stringify(draft) !== initialRef.current;
  useEffect(() => {
    if (!ready) return;
    void commandAccess.execute('tab.syncState', { fileId: tab.fileId, isDirty: dirty });
    if (dirty) void storageAccess.persistence?.setJSON('issues.drafts', draftKey, draft);
  }, [commandAccess, draft, draftKey, dirty, ready, storageAccess.persistence, tab.fileId]);

  const discard = useCallback(async () => {
    if (dirty) {
      const confirmed =
        (await feedbackAccess.dialogs?.confirm?.('确认放弃当前 Issue 草稿吗？')) ?? true;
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
    if (!draft.taskTitle.trim() || saving) return;
    setSaving(true);
    try {
      if (issue?.lastUpdateTime) {
        const latest = await getIssue(context, issue.taskId);
        if (latest.lastUpdateTime && latest.lastUpdateTime !== issue.lastUpdateTime) {
          const overwrite = await feedbackAccess.dialogs?.confirm?.(
            '该 Issue 已被其他人更新。仍要覆盖当前可编辑字段吗？',
          );
          if (!overwrite) return;
        }
      }
      const normalizedDraft = {
        ...draft,
        taskTitle: draft.taskTitle.trim(),
        taskContent: canonicalizeIssueMarkdown(draft.taskContent),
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
        issue ? 'Issue 已保存' : `Issue #${saved.issueNo} 已创建`,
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

  return (
    <main className="issues-page issues-editor-page">
      <header className="issues-page__header">
        <div>
          <h1>{issue ? `编辑 #${issue.issueNo}` : '新建 Issue'}</h1>
          <p>支持 Markdown、图片上传以及 @页面 / @接口 引用</p>
        </div>
        <Space>
          <Button onClick={() => void discard()}>放弃</Button>
          <Button
            type="primary"
            loading={saving}
            disabled={!draft.taskTitle.trim()}
            onClick={() => void save()}
          >
            保存 <span className="issues-save-hint">Ctrl/⌘ S</span>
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
            placeholder="Issue 标题"
            onChange={(event) =>
              setDraft((current) => ({ ...current, taskTitle: event.target.value }))
            }
          />
          <VditorContent
            value={materializeIssueMarkdown(draft.taskContent, context)}
            height="calc(100vh - 275px)"
            minHeight={420}
            onChange={(value) =>
              setDraft((current) => ({ ...current, taskContent: canonicalizeIssueMarkdown(value) }))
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
              resolveUrl: (file) => (file.fileId ? `#locode-file/${file.fileId}` : ''),
            }}
          />
        </section>
        <aside className="issues-editor-aside">
          <label>类型</label>
          <Select
            value={draft.taskClass}
            onChange={(taskClass) => setDraft((current) => ({ ...current, taskClass }))}
            options={Object.entries(TYPE_TEXT).map(([value, label]) => ({ value, label }))}
          />
          <label>优先级</label>
          <Select
            value={draft.taskPriority}
            onChange={(taskPriority) => setDraft((current) => ({ ...current, taskPriority }))}
            options={Object.entries(PRIORITY_TEXT).map(([value, label]) => ({ value, label }))}
          />
          <label>负责人</label>
          <Select
            allowClear
            showSearch
            disabled={!snapshot.capabilities?.canAssign}
            value={draft.taskOfficer ?? null}
            placeholder="未分配"
            optionFilterProp="label"
            onChange={(taskOfficer) =>
              setDraft((current) => ({ ...current, taskOfficer: taskOfficer || undefined }))
            }
            options={snapshot.members.map((member) => ({
              value: member.userCode,
              label: member.userName ?? member.userCode,
            }))}
          />
          <label>标签</label>
          <Select
            mode="tags"
            disabled={!snapshot.capabilities?.canManageLabels}
            value={draft.labels}
            tokenSeparators={[',']}
            onChange={(labels) =>
              setDraft((current) => ({
                ...current,
                labels: [...new Set(labels.map((label) => label.trim()).filter(Boolean))],
              }))
            }
            options={snapshot.labelSuggestions.map((label) => ({ value: label, label }))}
          />
          <label>截止时间</label>
          <DatePicker
            showTime
            value={deadlineValue}
            placeholder="选择截止时间"
            onChange={(value) =>
              setDraft((current) => ({
                ...current,
                deadlineTime: value ? value.toISOString() : undefined,
              }))
            }
          />
          <div className="issues-editor-note">
            <CalendarClock size={15} />
            <span>草稿会按当前应用和用户自动保存；提交成功后自动清理。</span>
          </div>
        </aside>
      </div>
    </main>
  );
}

export function IssuesStatsView({ context, store }: { context: PluginContext; store: IssueStore }) {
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
      label: 'Issue 列表',
      preview: false,
      params: { query },
    });
  };
  const typeNames: Record<string, string> = { B: 'Bug', F: '功能', T: '任务' };
  return (
    <main className="issues-page">
      <header className="issues-page__header">
        <div>
          <h1>Issue 统计</h1>
          <p>查看 backlog、趋势与责任分布，点击图表可下钻列表</p>
        </div>
        <Space>
          <Select
            value={state}
            onChange={setState}
            options={[
              { value: 'O', label: 'Open' },
              { value: 'C', label: 'Closed' },
              { value: 'all', label: '全部' },
            ]}
          />
          <Select
            value={days}
            onChange={setDays}
            options={[7, 30, 90].map((value) => ({ value, label: `近 ${value} 天` }))}
          />
        </Space>
      </header>
      {snapshot.loadingStats || !stats ? (
        <Skeleton active />
      ) : (
        <>
          <section className="issues-stat-cards">
            <Card onClick={() => drill('is:all')}>
              <Statistic title="全部" value={stats.totals.totalCount} />
            </Card>
            <Card onClick={() => drill('is:open')}>
              <Statistic
                title="Open"
                value={stats.totals.openCount}
                valueStyle={{ color: '#20a162' }}
              />
            </Card>
            <Card onClick={() => drill('is:closed')}>
              <Statistic
                title="Closed"
                value={stats.totals.closedCount}
                valueStyle={{ color: '#7c3aed' }}
              />
            </Card>
            <Card onClick={() => drill('is:open assignee:none')}>
              <Statistic title="未分配" value={stats.totals.unassignedCount} />
            </Card>
            <Card onClick={() => drill('is:open assignee:@me')}>
              <Statistic title="我负责的" value={stats.totals.mineCount} />
            </Card>
          </section>
          <section className="issues-chart-grid">
            <Card title={`近 ${days} 天创建/关闭趋势`} className="is-wide">
              <Suspense fallback={<Spin />}>
                <LazyIssueTrendChart stats={stats} />
              </Suspense>
            </Card>
            <Card title="类型分布">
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
            <Card title="优先级分布">
              <Suspense fallback={<Spin />}>
                <LazyIssueDistributionChart
                  data={stats.byPriority}
                  onSelect={(key: string) => drill(`priority:${key}`)}
                />
              </Suspense>
            </Card>
            <Card title="负责人分布">
              <Suspense fallback={<Spin />}>
                <LazyIssueDistributionChart
                  data={stats.byAssignee.map((item) => ({
                    ...item,
                    name:
                      snapshot.members.find((member) => member.userCode === item.key)?.userName ??
                      (item.key === '__unassigned__' ? '未分配' : item.key),
                  }))}
                  onSelect={(key: string) =>
                    drill(key === '__unassigned__' ? 'assignee:none' : `assignee:${key}`)
                  }
                />
              </Suspense>
            </Card>
            <Card title="标签分布">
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
