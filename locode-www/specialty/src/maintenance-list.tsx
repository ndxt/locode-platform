import { lazy, Suspense, useContext, useEffect, useState, type ReactNode } from 'react';
import { Button, ConfigProvider, Tooltip } from 'antd';
import {
  Account,
  Loading,
  PageTitle,
  completeWebOperation,
  format,
  lastWebOperationId,
  maintenanceUrl,
  url,
  useHost,
  useQuery,
} from './shared';
import { statuses, type Candidate, type Entry } from './types';
import { SpecialtyDateRange } from './specialty-date-range';
import { SelectField, filterSelectTheme } from './select-field';
import './maintenance-list.css';

interface MaintenanceRecord extends Pick<Candidate, 'candidateId' | 'revision' | 'status'> {
  entry: Pick<Entry, 'entryId' | 'version' | 'title'>;
  updatedAt: number | null;
}

interface OperationResult {
  operationId: string;
  status?: 'pending';
  result?: object;
}

function OperationReceipt({ userId, children }: { userId: string; children: ReactNode }) {
  const host = useHost();
  const [input, setInput] = useState(() => lastWebOperationId(userId));
  const [query, setQuery] = useState({ id: '', count: 0 });
  const receipt = useQuery(JSON.stringify(query), async (signal) => {
    if (!query.id) return null;
    const result = await host.request<OperationResult>(
      'operation_read',
      { operationId: query.id },
      signal,
    );
    if (!signal.aborted && result.status !== 'pending')
      completeWebOperation(userId, result.operationId);
    return result;
  });
  const loading = Boolean(query.id) && !receipt;
  return (
    <section className="maintenance-receipt" aria-label="操作结果查询">
      <div className="maintenance-toolbar">
        <form
          className="maintenance-receipt-form"
          onSubmit={(event) => {
            event.preventDefault();
            if (loading || !input.trim()) return;
            setQuery({ id: input.trim(), count: query.count + 1 });
          }}
        >
          <Tooltip
            title="网页写入超时后，用原编号查询结果。此处预填当前账号在本标签页最近一次网页写入的编号。通过 MCP 批量发布候选，或发行仍待确认时，请用发起操作的身份和渠道回查。"
            trigger={['hover', 'focus', 'click']}
          >
            <button type="button" className="maintenance-help" aria-label="操作编号说明">
              ?
            </button>
          </Tooltip>
          <label htmlFor="maintenance-operation-id">操作编号</label>
          <input
            id="maintenance-operation-id"
            placeholder="请输入操作编号"
            value={input}
            required
            onChange={(event) => {
              setInput(event.target.value);
              setQuery({ id: '', count: 0 });
            }}
          />
          <button type="submit" disabled={!input.trim() || loading} aria-busy={loading}>
            检索
          </button>
        </form>
        {children}
      </div>
      {query.id &&
        (receipt?.data ? (
          <>
            <p role="status">
              {receipt.data.status === 'pending'
                ? '操作尚未完成。请在发起操作的标签页返回原页面，以相同内容重试发布或撤回，系统会沿用原操作编号。'
                : '操作已完成。'}
            </p>
            <details>
              <summary>查看回执详情</summary>
              <pre>{format(receipt.data)}</pre>
            </details>
          </>
        ) : receipt?.error ? (
          <Loading error={receipt?.error} />
        ) : null)}
    </section>
  );
}

function localDayBoundary(date: string, nextDay = false) {
  if (!date) return undefined;
  const midnight = new Date(date + 'T00:00:00');
  if (!Number.isFinite(midnight.getTime())) throw new Error('请输入有效的更新日期。');
  if (nextDay) midnight.setDate(midnight.getDate() + 1);
  return midnight.getTime();
}

const pageSize = 30;
const dateFormat = new Intl.DateTimeFormat('zh-CN', {
  dateStyle: 'medium',
  timeStyle: 'short',
});

export function MaintenanceList() {
  const host = useHost();
  const user = useContext(Account);
  const [revision, refresh] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  useEffect(() => {
    const restoreForm = () => setSubmitting(false);
    window.addEventListener('pageshow', restoreForm);
    return () => window.removeEventListener('pageshow', restoreForm);
  }, []);
  const [showMcp, setShowMcp] = useState(false);
  const [McpSetupDialog] = useState(() => lazy(host.loadMcpSetup));
  const params = new URLSearchParams(location.search);
  const status = params.get('status') || 'draft';
  const from = params.get('from') || '';
  const to = params.get('to') || '';
  const [statusInput, setStatusInput] = useState(status);
  const number = Number(params.get('page'));
  const page = Number.isSafeInteger(number) && number >= 1 ? number : 1;
  const records = useQuery(JSON.stringify([status, from, to, page, revision]), async (signal) =>
    host.request<{ items: MaintenanceRecord[]; total: number }>(
      'candidate_list',
      {
        status: status === 'all' ? undefined : status,
        updatedFrom: localDayBoundary(from),
        updatedBefore: localDayBoundary(to, true),
        offset: (page - 1) * pageSize,
        limit: pageSize,
      },
      signal,
    ),
  );
  const last = records?.data ? Math.max(1, Math.ceil(records.data.total / pageSize)) : 1;
  const listBusy = !records || submitting;
  const canCreate = user.actions.includes('candidate_create');
  const canRegister = user.actions.includes('source_register');
  const tools = (canCreate || canRegister) && (
    <div className="maintenance-tools">
      {user.actions.includes('submission_review') && (
        <Button href={url('manage', { submissions: '1' })}>项目投稿</Button>
      )}
      {user.id && canCreate && <Button onClick={() => setShowMcp(true)}>Locode MCP 配置</Button>}
      {canCreate && <Button href={maintenanceUrl({ new: '1' })}>新建草稿</Button>}
      {canRegister && <Button href={maintenanceUrl({ register: '1' })}>手工登记来源</Button>}
    </div>
  );
  return (
    <>
      <PageTitle title="维护工作台" />
      <h1>维护工作台</h1>
      {user.id && user.actions.includes('operation_read') ? (
        <OperationReceipt userId={user.id}>{tools}</OperationReceipt>
      ) : (
        tools
      )}
      {showMcp && (
        <Suspense fallback={<Loading />}>
          <McpSetupDialog onClose={() => setShowMcp(false)} />
        </Suspense>
      )}
      <h2>知识维护记录</h2>
      <form
        className="panel maintenance-list-filters"
        action={url('manage')}
        onSubmit={(event) => {
          if (listBusy) event.preventDefault();
          else setSubmitting(true);
        }}
      >
        <ConfigProvider theme={filterSelectTheme}>
          <SelectField
            className="maintenance-status-filter"
            name="status"
            label="状态"
            size="middle"
            value={statusInput}
            onChange={setStatusInput}
            allowClear={false}
            options={[
              ...Object.entries(statuses).map(([value, label]) => ({ value, label })),
              { value: 'all', label: '全部状态' },
            ]}
          />
        </ConfigProvider>
        <div className="maintenance-date-range" role="group" aria-label="更新日期">
          <span>更新日期</span>
          <SpecialtyDateRange
            fromName="from"
            toName="to"
            fromLabel="更新起始日期"
            toLabel="更新结束日期"
            initialFrom={from}
            initialTo={to}
          />
        </div>
        <div className="maintenance-filter-actions">
          <button
            disabled={listBusy}
            aria-busy={submitting || (!records && revision === 0 && params.has('status'))}
          >
            筛选
          </button>
          <button
            className="secondary"
            type="button"
            disabled={listBusy}
            aria-busy={!records && revision > 0}
            onClick={() => refresh((n) => n + 1)}
          >
            刷新
          </button>
        </div>
      </form>
      {records?.data ? (
        <>
          <p className="meta">共 {records.data.total} 条</p>
          {page > last ? (
            <p className="empty">
              当前筛选结果共 {last} 页。<a href={maintenanceUrl({ page: last })}>返回末页</a>
            </p>
          ) : !records.data.items.length ? (
            <p className="empty">没有符合条件的维护记录。</p>
          ) : (
            <div className="maintenance-table-wrap">
              <table className="maintenance-table">
                <thead>
                  <tr>
                    <th>条目名称</th>
                    <th>版本</th>
                    <th>状态</th>
                    <th>修订</th>
                    <th>更新时间</th>
                  </tr>
                </thead>
                <tbody>
                  {records.data.items.map((item) => (
                    <tr key={item.candidateId}>
                      <th scope="row">
                        <a href={maintenanceUrl({ candidate: item.candidateId })}>
                          {item.entry.title}
                        </a>
                        <small>{item.entry.entryId}</small>
                      </th>
                      <td>{item.entry.version}</td>
                      <td>
                        <span className="chip" data-status={item.status}>
                          {statuses[item.status]}
                        </span>
                      </td>
                      <td>{item.revision}</td>
                      <td>
                        {item.updatedAt == null ? (
                          '更新时间未知'
                        ) : (
                          <time dateTime={new Date(item.updatedAt).toISOString()}>
                            {dateFormat.format(item.updatedAt)}
                          </time>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {last > 1 && page <= last && (
            <nav aria-label="维护记录分页" className="actions">
              {page > 1 && <a href={maintenanceUrl({ page: page - 1 })}>上一页</a>}
              <span>
                第 {page} 页，共 {last} 页
              </span>
              {page < last && <a href={maintenanceUrl({ page: page + 1 })}>下一页</a>}
            </nav>
          )}
        </>
      ) : (
        <Loading error={records?.error} />
      )}
    </>
  );
}
