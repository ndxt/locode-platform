type Props = {
  React: typeof import('react');
  antd: typeof import('antd');
  icons: typeof import('lucide-react');
  locode: { gateway: (id: string, request?: any) => Promise<any> };
};

type Row = Record<string, any>;
const API = {
  overview: 'a18840f46c2cad686e74d03d05edefbb', configure: 'e4426926928e79e6f6cac65e1639f5d9',
  compare: '6e163e7e03a702957ba230a762fa3642', differences: '99eccff39b808fc0751c0875a8e45638',
  detail: '61f5090c2bd5fbf3cfaae9d63c4ac4a9', preview: '41bd89c8d4b6b2592086bdc7d77acfcf',
  synchronize: '0fe30eab14d738501b0f7508c3cd6ffc', runs: '3f453e6c0a7e894497d4dd61d313bd3d',
  run: '39bef387244676636143f37cbda01bdb', results: 'd77862c80e3384c772d6d56e3963a0b9',
  retry: '0f4176b61e88b1c23b73422125ada4bd', groups: '557706457ceca165780c01acaa8e3ec6',
  groupPreview: '5ce6126b66bc3988642f7bdd1cad00ea', groupDecide: 'ad2b36c114ab176111f97c8ad0b3b663',
  report: '87c72f5520e2f255466e9ea7ae7001f4',
};
const TYPES: Row = { DICTIONARY: '数据字典', POSITION: '岗位、职务与机构类别', UNIT: '机构', USER: '用户', ROLE: '角色', USER_UNIT: '机构岗位关系', USER_ROLE: '角色成员' };
const STATUS: Row = { NEW: '待新增', UPDATE: '可更新', EQUAL: '已一致', TARGET_PRESERVED: '保留目标', CONFLICT: '待处理异常', MATCH_REQUIRED: '待确认绑定', DEPENDENCY: '前置条件未满足', HISTORICAL: '停用 / 历史', TARGET_ONLY: '仅目标存在', READ_FAILED: '读取失败', IGNORED: '已忽略', READY: '预检完成', STALE: '规则已改变，请重新预检', RUNNING: '正在执行', QUEUED: '已排队', COMPLETED: '已完成', PARTIAL: '部分完成', FAILED: '执行失败', INTERRUPTED: '任务中断', SUCCESS: '成功', SKIPPED: '跳过' };
const REASON: Row = {
  DICTIONARY_STATUS_SEMANTICS: '确认字典状态含义', DICTIONARY_PARENT_MISSING: '字典父项未找到', DICTIONARY_CYCLE: '核对字典层级环路',
  DUPLICATE_SOURCE_KEY: '源端主键重复', CROSS_TENANT_LOGIN: '登录名属于其他租户', PRIMARY_KEY_OCCUPIED: '旧主键已被其他范围占用',
  PRIMARY_IDENTITY_MISMATCH: '相同主键的账号身份不一致', INVALID_PRIMARY_KEY: '旧主键格式不符合要求', INITIAL_UNIT_CONFIRMATION: '确认初始机构岗位规则',
  MULTIPLE_PRIMARY: '存在多个主部门', ROOT_MAPPING_REQUIRED: '配置机构根节点', DEPENDENCY: '依赖对象尚不可迁移',
  MISSING_PARENT: '缺少父机构', UNIT_CYCLE: '机构树存在环路', NO_INITIAL_UNIT: '缺少初始机构关系',
  BUILTIN_PROTECTED: '保留平台内置项', STATUS_CHANGE_REVIEW: '确认有效状态变化', FINITE_ROLE_PERIOD: '有限期授权不能改为永久授权',
  MATCH_REQUIRED: '确认唯一匹配候选', CONFLICT: '确认两边字段差异', CATALOG_SEMANTICS: '确认字典目录结构',
  DICTIONARY_CODE_MEANING_CONFLICT: '相同字典编码含义不同', MAPPED_TARGET_MISSING: '原映射目标已不存在', NATIVE_CATALOG_MISSING: '原生字典目录尚未建立',
};
const text = (v: any) => v == null ? '—' : typeof v === 'object' ? JSON.stringify(v) : String(v);
const count = (v: Row = {}, keys: string[]) => keys.reduce((sum, key) => sum + Number(v[key] || 0), 0);

export default function MigrationWorkbench({ React, antd, icons, locode }: Props) {
  const { useState, useEffect, useRef } = React;
  const { Button, Card, Space, Typography, Tag, Alert, Steps, Row: GridRow, Col, Statistic, Switch, Select, Modal, Drawer, Table, Tabs, Progress, Empty, Collapse, Input, Checkbox, Spin, Tooltip } = antd;
  const { Title, Text, Paragraph } = Typography;
  const { ArrowRight, ArrowDown, Database, Building2, Users, ShieldCheck, Network, UserCheck, RefreshCw, Play, Settings2, Download, CircleCheck, AlertTriangle, Search, ListFilter, FileCode2 } = icons;
  const stepIcons = [Database, Building2, Users, ShieldCheck, Network, UserCheck];
  const [overview, setOverview] = useState<Row>({});
  const [groups, setGroups] = useState<Row[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [loading, setLoading] = useState(true);
  const [includeInactive, setIncludeInactive] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);
  const [sourceRoot, setSourceRoot] = useState<string>();
  const [targetRoot, setTargetRoot] = useState<string>();
  const [initialRule, setInitialRule] = useState(false);
  const [activeTab, setActiveTab] = useState('workbench');
  const [drawer, setDrawer] = useState<Row | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<string>();
  const [selected, setSelected] = useState<string[]>([]);
  const [details, setDetails] = useState<Row | null>(null);
  const [decisionGroup, setDecisionGroup] = useState<Row | null>(null);
  const [decision, setDecision] = useState('IGNORE');
  const [decisionPreview, setDecisionPreview] = useState<Row | null>(null);
  const [syncPreview, setSyncPreview] = useState<Row | null>(null);
  const [history, setHistory] = useState<Row[]>([]);
  const [message, setMessage] = useState('');
  const active = useRef(true), refreshInFlight = useRef(false), current = useRef<Row>({});
  current.current = overview;
  const comparison = overview.latestComparison;
  const run = overview.latestRun;
  const ready = comparison?.state === 'READY';
  const running = ['QUEUED', 'RUNNING'].includes(run?.state);
  const comparing = comparison?.state === 'RUNNING';
  const configuration = overview.configuration;
  const configured = Object.keys(configuration?.data?.roots || {}).length > 0;
  const stages: Row[] = (includeInactive ? overview.stages : overview.activeStages) || overview.stages || [];
  const allStages: Row[] = overview.stages || [];
  const sourceTotal = allStages.reduce((sum, stage) => sum + Object.entries(stage.counts || {}).filter(([key]) => key !== 'TARGET_ONLY').reduce((n, [, value]) => n + Number(value), 0), 0);
  const totals: Row = {};
  stages.forEach(stage => Object.entries(stage.counts || {}).forEach(([key, value]) => { totals[key] = (totals[key] || 0) + Number(value); }));
  const executable = count(totals, ['NEW', 'UPDATE', 'EQUAL', 'TARGET_PRESERVED']);

  const requestScope = () => ({ comparisonId: comparison?.id, comparisonVersion: comparison?.version, includeInactive });
  async function api(name: keyof typeof API, body: Row = {}, method = 'POST') {
    const response = await locode.gateway(API[name], method === 'GET' ? { method, query: body } : { method, body });
    if (response && typeof response.code === 'number' && response.code !== 0 && response.code !== 200) { throw new Error(response.message || '请求失败'); }
    return response && typeof response.code === 'number' ? response.data : response;
  }
  async function action(label: string, work: () => Promise<void>) {
    setBusy(label); setError(''); setMessage('');
    try { await work(); } catch (e: any) { setError(e?.message || '操作失败，请刷新后重试'); }
    finally { if (active.current) setBusy(''); }
  }
  async function refresh() {
    if (refreshInFlight.current) return;
    refreshInFlight.current = true;
    try {
      const result = await api('overview', {}, 'GET');
      if (!active.current) return;
      setOverview(result); setInitialRule(Boolean(result.configuration?.data?.initialRelationRule));
      if (result.latestComparison?.state === 'READY') {
        const grouped = await api('groups', { comparisonId: result.latestComparison.id });
        if (active.current) setGroups(grouped.groups || []);
      } else setGroups([]);
    } catch (e: any) { if (active.current) setError(e?.message || '无法读取迁移状态'); }
    finally { refreshInFlight.current = false; if (active.current) setLoading(false); }
  }
  useEffect(() => {
    active.current = true; void refresh();
    const timer = setInterval(() => {
      const value = current.current;
      if (value.latestComparison?.state === 'RUNNING' || ['QUEUED', 'RUNNING'].includes(value.latestRun?.state)) void refresh();
    }, 2500);
    return () => { active.current = false; clearInterval(timer); };
  }, []);
  async function compare() {
    await action('预检', async () => { await api('compare'); setSelected([]); setMessage('已开始全局只读预检，完成后将自动显示结果。'); await refresh(); });
  }
  async function loadRows(view: Row, pageNo = 1, search = query, state = filter) {
    const body: Row = { pageNo, pageSize: 20, ...(search ? { query: search } : {}), ...(state ? { status: state } : {}) };
    if (view.runId) body.runId = view.runId;
    else { body.comparisonId = comparison.id; if (view.type) body.objectType = view.type; if (view.groupId) body.groupId = view.groupId; }
    const data = await api(view.runId ? 'results' : 'differences', body, 'GET');
    setRows(data.objList || []); setTotal(data.pageDesc?.totalRows || 0); setPage(pageNo);
  }
  async function openDrawer(view: Row) {
    setQuery(''); setFilter(undefined); setSelected([]); setDrawer(view);
    await action('加载明细', () => loadRows(view, 1, '', undefined));
  }
  async function saveSetup() {
    await action('保存配置', async () => {
      const roots = { ...(configuration?.data?.roots || {}) };
      if (sourceRoot && targetRoot) roots[sourceRoot] = targetRoot;
      if (!Object.keys(roots).length) throw new Error('请先选择旧机构根节点及对应的目标机构');
      await api('configure', { roots, ...(configuration ? { version: configuration.version } : {}), initialRelationRule: initialRule });
      setSetupOpen(false); setMessage('迁移范围和初始关系规则已保存，请重新预检。'); await refresh();
    });
  }
  async function previewSync(ids?: string[]) {
    await action('预览迁移', async () => {
      const request = { ...requestScope(), ...(ids?.length ? { itemIds: ids } : {}) };
      const preview = await api('preview', { ...request, ...(ids?.length ? { itemIds: JSON.stringify(ids) } : {}) }, 'GET');
      setSyncPreview({ ...preview, request, idempotencyKey: crypto.randomUUID() });
    });
  }
  async function previewRetry(previousRunId: string) {
    await action('预览补迁', async () => {
      const request = { ...requestScope(), previousRunId };
      const preview = await api('retry', { ...request, previewOnly: true });
      setSyncPreview({ ...preview, request, retry: true, idempotencyKey: crypto.randomUUID() });
    });
  }
  async function startSync() {
    if (!syncPreview) return;
    await action('启动迁移', async () => {
      await api(syncPreview.retry ? 'retry' : 'synchronize', { ...syncPreview.request, idempotencyKey: syncPreview.idempotencyKey });
      setSyncPreview(null); setDrawer(null); setSelected([]); setMessage('迁移任务已启动，关闭页面不会取消任务。'); await refresh();
    });
  }
  async function previewGroup() {
    if (!decisionGroup) return;
    await action('预览整组规则', async () => setDecisionPreview(await api('groupPreview', { ...requestScope(), groupId: decisionGroup.groupId, decision })));
  }
  async function saveGroup() {
    if (!decisionGroup || !decisionPreview) return;
    await action('保存整组规则', async () => {
      await api('groupDecide', { ...requestScope(), groupId: decisionGroup.groupId, decision, receipt: decisionPreview.receipt });
      setDecisionGroup(null); setDecisionPreview(null); setMessage('整组决议已保存，重新预检后生效。'); await refresh();
    });
  }
  async function exportReport(runId: string) {
    await action('导出报告', async () => {
      const report = await api('report', { runId });
      const url = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }));
      const link = document.createElement('a'); link.href = url; link.download = `迁移报告-${runId}.json`; link.click(); URL.revokeObjectURL(url);
    });
  }
  const issueOptions = () => {
    const result = [{ value: 'IGNORE', label: '忽略本组记录' }];
    if (decisionGroup?.reason === 'MATCH_REQUIRED') result.unshift({ value: 'BIND_UNIQUE', label: '确认整组唯一候选绑定' });
    if (decisionGroup?.samples?.every((row: Row) => row.target)) result.unshift({ value: 'TARGET', label: '整组保留目标字段' }, { value: 'SOURCE', label: '整组采用源字段（受保护项仍拦截）' });
    if (decisionGroup?.reason === 'DICTIONARY_STATUS_SEMANTICS') result.unshift({ value: 'STATUS_T', label: '本目录这一组状态按有效迁移' }, { value: 'STATUS_F', label: '本目录这一组状态按停用迁移' });
    if (['DICTIONARY_PARENT_MISSING', 'DICTIONARY_CYCLE'].includes(decisionGroup?.reason)) result.unshift({ value: 'ROOT_PARENT', label: '确认本目录此父编码是根占位值（以后沿用）' });
    if (['PRIMARY_KEY_OCCUPIED', 'INVALID_PRIMARY_KEY'].includes(decisionGroup?.reason)) result.unshift({ value: 'NEW_ID', label: '为本组生成新目标编码，关系随映射转换' });
    return result;
  };
  const rowColumns = [
    { title: '旧主键', render: (_: any, row: Row) => <Text copyable>{row.data?.sourceKey || '—'}</Text>, width: 200 },
    { title: '目标编码', render: (_: any, row: Row) => row.data?.targetKey || row.data?.plannedTargetKey || '—', width: 180 },
    { title: '对象', render: (_: any, row: Row) => TYPES[row.data?.objectType] },
    { title: '状态', render: (_: any, row: Row) => <Tag color={['CONFLICT', 'FAILED', 'READ_FAILED'].includes(row.state) ? 'red' : row.state === 'SUCCESS' ? 'green' : 'blue'}>{STATUS[row.state] || row.state}</Tag> },
    { title: '说明', render: (_: any, row: Row) => REASON[row.data?.problem] || row.data?.failureReason || row.data?.reason || (row.data?.waitingFor?.length ? '等待本次前置步骤完成' : '—') },
    { title: '详情', render: (_: any, row: Row) => <Button type="link" onClick={() => action('读取详情', async () => setDetails(drawer?.runId ? row : await api('detail', { itemId: row.id }, 'GET')))}>查看</Button> },
  ];
  const summary = [
    ['来源记录', sourceTotal, '#172b4d'], ['预检可迁移', executable, '#1677ff'], ['待确认规则组', groups.length, '#ad6800'],
    ['异常 / 读取失败', count(totals, ['CONFLICT', 'READ_FAILED']), '#cf1322'], ['本次已成功', run?.data?.counts?.SUCCESS || 0, '#389e0d'],
  ];
  const phase = !configured ? 0 : running ? 2 : run?.state === 'COMPLETED' || run?.state === 'PARTIAL' ? 3 : comparison ? 1 : 0;
  if (!loading && !overview.applicationId) {
    return <main style={{ padding: 32 }}><antd.Result status="error" title="无法读取迁移工作台" subTitle={error || '未取得迁移数据，请稍后重试。'} extra={<Button type="primary" loading={busy === '刷新'} onClick={() => action('刷新', refresh)}>重新加载</Button>} /></main>;
  }
  return <main style={{ background: '#f4f7fb', minHeight: '100vh', padding: '16px clamp(16px, 3vw, 40px)', color: '#172b4d' }}>
    <div style={{ maxWidth: 1440, margin: '0 auto' }}>
      <GridRow align="middle" justify="space-between" gutter={[16, 16]}>
        <Col><Space><div style={{ background: '#e6f4ff', color: '#1677ff', padding: 12, borderRadius: 14 }}><Database size={26} /></div><div><Title level={3} style={{ margin: 0 }}>基础数据迁移</Title><Text type="secondary">在当前租户统一预检、处理规则并按依赖顺序迁移</Text></div></Space></Col>
        <Col><Space wrap><Tag color="blue">江苏省商务厅</Tag><Button icon={<Settings2 size={15} />} disabled={running} onClick={() => setSetupOpen(true)}>迁移配置</Button><Button icon={<RefreshCw size={15} />} loading={busy === '刷新'} onClick={() => action('刷新', refresh)}>刷新</Button></Space></Col>
      </GridRow>
      <Card variant="borderless" style={{ marginTop: 12, borderRadius: 14 }} styles={{ body: { padding: 14 } }}>
        <Space wrap style={{ marginBottom: 10 }}><Tag>旧商务审批库</Tag><ArrowRight size={15} /><Text strong>当前租户基础数据</Text><Text type="secondary">业务角色限定：商务厅行政审批系统</Text></Space>
        <Steps current={phase} size="small" items={[{ title: '准备迁移', description: configured ? '根机构已配置' : '确认根机构与规则' }, { title: '全局预检', description: comparing ? '正在读取并比对' : STATUS[comparison?.state] || '归类差异与异常' }, { title: '顺序执行', description: running ? '后台任务执行中' : '按依赖自动推进' }, { title: '结果验收', description: '汇总结果与异常补迁' }]} />
      </Card>
      <Space orientation="vertical" style={{ width: '100%', marginTop: 10 }}>
        {error && <Alert type="error" showIcon title="操作未完成" description={error} closable onClose={() => setError('')} />}
        {message && <Alert type="success" showIcon title={message} closable onClose={() => setMessage('')} />}
        {overview.scriptStatus === 'UNAVAILABLE' && <Alert type="error" showIcon title="迁移 SQL 方案尚未就绪" description="请先发布全部阶段接口；当前不能预检或执行迁移。" />}
        {!configured && <Alert type="info" showIcon title="请先确认根机构对应关系；只读预检可提前执行" action={<Button onClick={() => setSetupOpen(true)}>开始配置</Button>} />}
        {comparison?.state === 'STALE' && <Alert type="warning" showIcon title="规则已保存，请重新预检" description="旧预检结果不会被直接用于写入。" action={<Button onClick={compare}>重新预检</Button>} />}
      </Space>
      <Spin spinning={loading}>
        <GridRow gutter={[12, 12]} style={{ marginTop: 10 }}>{summary.map(([label, value, color]) => <Col key={String(label)} xs={12} md={label === '来源记录' ? 8 : 4}><Card variant="borderless" styles={{ body: { padding: '10px 16px' } }}><Statistic title={label} value={Number(value)} styles={{ content: { color: String(color), fontSize: 24, fontWeight: 650 } }} /></Card></Col>)}</GridRow>
        <Tabs activeKey={activeTab} style={{ marginTop: 6 }} onChange={key => { setActiveTab(key); if (key === 'history') void action('读取历史', async () => setHistory((await api('runs', { pageNo: 1, pageSize: 100 }, 'GET')).objList || [])); }} items={[
          { key: 'workbench', label: '迁移工作台', children: <GridRow gutter={[20, 20]}>
            <Col xs={24} xl={16}>
              <Card variant="borderless" title="按依赖顺序迁移" extra={<Text type="secondary">先实体 · 后关系</Text>} style={{ borderRadius: 14 }} styles={{ body: { padding: 14 } }}>
                {!stages.length && <Empty description="发起预检后显示迁移步骤与数量" />}
                {stages.map((stage, index) => {
                  const Icon = stepIcons[index]; const c = stage.counts || {};
                  const blocked = count(c, ['CONFLICT', 'DEPENDENCY', 'READ_FAILED', 'MATCH_REQUIRED']);
                  const activeStage = running && run?.data?.stage === stage.step;
                  return <React.Fragment key={stage.step}>
                    <div style={{ border: `1px solid ${activeStage ? '#91caff' : '#e8edf4'}`, borderRadius: 12, padding: '10px 12px', background: activeStage ? '#f0f7ff' : '#fff' }}>
                      <GridRow justify="space-between" align="middle" gutter={[12, 12]}>
                        <Col flex="auto"><Space align="start"><div style={{ background: '#edf3fc', color: '#2862a7', padding: 10, borderRadius: 10 }}><Icon size={21} /></div><div><Space wrap><Text type="secondary">0{stage.step}</Text><Text strong>{stage.name}</Text>{activeStage && <Tag color="processing">执行中</Tag>}</Space><div style={{ marginTop: 5 }}><Text type="secondary" style={{ fontSize: 12 }}>{index === 0 ? '先目录，再明细；父项优先' : index === 1 ? '先根机构，再沿机构树向下迁移' : index === 2 ? '用户与初始机构岗位关系一起提交' : index === 3 ? '本应用业务角色，保留已有授权' : index === 4 ? '补齐兼职与其他岗位关系' : '用户和角色成功后再授予成员关系'}</Text></div></div></Space></Col>
                        <Col><Button disabled={!ready} onClick={() => openDrawer({ title: stage.name, type: stage.types[0], types: stage.types })}>查看明细</Button></Col>
                      </GridRow>
                      <Space wrap size={[16, 8]} style={{ marginTop: 8, paddingLeft: 51 }}><Text>新增 <b>{c.NEW || 0}</b></Text><Text>更新 <b>{c.UPDATE || 0}</b></Text><Text type="secondary">保留 / 一致 <b>{count(c, ['EQUAL', 'TARGET_PRESERVED'])}</b></Text><Text style={{ color: blocked ? '#ad6800' : '#8c8c8c' }}>待处理 <b>{blocked}</b></Text></Space>
                    </div>
                    {index < stages.length - 1 && <div style={{ padding: '2px 0 2px 28px', color: '#b3c0d2' }}><ArrowDown size={19} /></div>}
                  </React.Fragment>;
                })}
              </Card>
              {run && <Card variant="borderless" style={{ marginTop: 16, borderRadius: 14 }} title="最近一次执行" extra={<Tag color={running ? 'processing' : run.state === 'COMPLETED' ? 'success' : 'warning'}>{STATUS[run.state] || run.state}</Tag>}>
                <Progress percent={run.data?.total ? Math.floor((run.data.completed || 0) * 100 / run.data.total) : run.state === 'COMPLETED' ? 100 : 0} status={running ? 'active' : run.state === 'FAILED' ? 'exception' : undefined} />
                <Space wrap style={{ marginTop: 12 }}><Text>成功 {run.data?.counts?.SUCCESS || 0}</Text><Text>跳过 {run.data?.counts?.SKIPPED || 0}</Text><Text>失败 {run.data?.counts?.FAILED || 0}</Text><Button onClick={() => openDrawer({ title: '逐项执行结果', runId: run.id })}>查看结果</Button><Button icon={<Download size={14} />} onClick={() => exportReport(run.id)}>下载报告</Button></Space>
              </Card>}
            </Col>
            <Col xs={24} xl={8}>
              <Card variant="borderless" title="本次迁移方案" style={{ borderRadius: 14 }}><Space orientation="vertical" size={12} style={{ width: '100%' }}>
                <div><Text type="secondary">主键策略</Text><div><Text strong>优先沿用旧编码</Text></div></div>
                <div><Text type="secondary">已有数据</Text><div>保留目标独立修改，冲突按规则处理</div></div>
                <div><Text type="secondary">异常策略</Text><div>跳过异常及其依赖，继续可迁移部分</div></div>
                <Space><Switch checked={includeInactive} disabled={running} onChange={setIncludeInactive} size="small" /><Text>包含停用数据</Text></Space>
                <Text type="secondary" style={{ fontSize: 12 }}>不迁旧密码，不复制旧菜单/API 授权，不自动删除目标数据。</Text>
              </Space></Card>
              <Card variant="borderless" title={`待处理问题 · ${groups.length} 组`} style={{ marginTop: 16, borderRadius: 14 }} extra={<ListFilter size={16} />}>
                {!groups.length ? <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={ready ? '没有待处理问题组' : '预检完成后按原因自动归组'} /> : <div style={{ maxHeight: 530, overflowY: 'auto' }}>{groups.map(group => <div key={group.groupId} style={{ padding: '14px 0', borderBottom: '1px solid #f0f0f0' }}>
                  <Space align="start"><AlertTriangle size={17} color="#d48806" /><div><Text strong>{REASON[group.reason] || group.reason}</Text><div><Text type="secondary" style={{ fontSize: 12 }}>{TYPES[group.objectType]}{group.catalog ? ` · ${group.catalog}` : ''}</Text></div></div></Space>
                  <Space style={{ marginTop: 10, width: '100%', justifyContent: 'space-between' }}><Tag>{group.count} 条</Tag><Space size={0}><Button type="link" size="small" onClick={() => openDrawer({ title: REASON[group.reason] || group.reason, groupId: group.groupId })}>明细</Button><Button type="link" size="small" disabled={!configured || running} onClick={() => { setDecisionGroup(group); setDecisionPreview(null); setDecision('IGNORE'); }}>整组处理</Button></Space></Space>
                </div>)}</div>}
              </Card>
              <Collapse ghost style={{ marginTop: 12 }} items={[{ key: 'sql', label: <Space><FileCode2 size={15} />高级信息</Space>, children: <Space orientation="vertical" size={8}><Text type="secondary">SQL 在阶段 Gateway 接口中维护，执行固定已发布版本。</Text>{(overview.scripts || []).map((script: Row) => <div key={script.apiId}><Text>{script.name}</Text><div><Text copyable code>{script.apiId}</Text></div></div>)}<Text type="secondary">存储：现有任务表与租户私有文件，无迁移专用表。</Text></Space> }]} />
            </Col>
          </GridRow> },
          { key: 'history', label: '历史任务与报告', children: <Card variant="borderless"><Table rowKey="id" dataSource={history} columns={[{ title: '任务', dataIndex: 'id', ellipsis: true }, { title: '发起时间', render: (_, row: Row) => text(row.data?.createdAt) }, { title: '状态', render: (_, row: Row) => STATUS[row.state] || row.state }, { title: '操作', render: (_, row: Row) => <Space><Button type="link" onClick={() => openDrawer({ title: '逐项执行结果', runId: row.id })}>结果</Button><Button type="link" onClick={() => exportReport(row.id)}>报告</Button>{['PARTIAL', 'FAILED', 'INTERRUPTED'].includes(row.state) && <Button type="link" disabled={!ready || running} onClick={() => previewRetry(row.id)}>按当前预检补迁</Button>}</Space> }]} pagination={{ pageSize: 10 }} /></Card> },
        ]} />
      </Spin>
      <div style={{ position: 'sticky', bottom: 0, marginTop: 12, padding: '10px 16px', background: 'rgba(255,255,255,.97)', border: '1px solid #e7edf5', borderRadius: 12, boxShadow: '0 -4px 20px rgba(30,60,100,.04)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <div><Text strong>{running ? '后台迁移正在执行' : ready ? '预检已完成，可以预览执行范围' : '先预检，再执行迁移'}</Text><div><Text type="secondary" style={{ fontSize: 12 }}>{running ? '关闭页面不影响任务，重新进入可继续查看。' : '按字典 → 机构 → 用户 → 角色 → 关系自动推进，异常集中汇总。'}</Text></div></div>
        <Space wrap><Button icon={<RefreshCw size={15} />} disabled={running || comparing || !!busy || overview.scriptStatus === 'UNAVAILABLE'} loading={comparing || busy === '预检'} onClick={compare}>重新预检</Button><Button type="primary" size="large" icon={<Play size={16} />} disabled={!ready || !configured || running || !!busy || !executable} onClick={() => previewSync()}>预览并按顺序迁移</Button></Space>
      </div>
    </div>
    <Modal title="迁移准备" open={setupOpen} onCancel={() => setSetupOpen(false)} onOk={saveSetup} okText="保存配置" confirmLoading={busy === '保存配置'}>
      <Paragraph type="secondary">根机构建立对应关系，其他机构沿树向下迁移。配置只作用于当前租户。</Paragraph>
      <Space orientation="vertical" style={{ width: '100%' }} size={16}>
        <div><Text>旧机构根节点</Text><Select style={{ width: '100%', marginTop: 8 }} showSearch optionFilterProp="label" value={sourceRoot} onChange={setSourceRoot} placeholder="选择旧系统根机构" options={(overview.sourceUnits?.rows || []).map((u: Row) => ({ value: u.unitcode, label: `${u.unitname}（${u.unitcode}）` }))} /></div>
        <div><Text>目标机构</Text><Select style={{ width: '100%', marginTop: 8 }} showSearch optionFilterProp="label" value={targetRoot} onChange={setTargetRoot} placeholder="选择当前租户机构" options={Object.entries(overview.targetUnits || {}).map(([key, u]: [string, any]) => ({ value: key, label: `${u.unitName}（${key}）` }))} /></div>
        {Object.entries(configuration?.data?.roots || {}).map(([old, target]) => <Tag key={old}>{old} → {String(target)}</Tag>)}
        <Checkbox checked={initialRule} onChange={event => setInitialRule(event.target.checked)}>批量确认初始关系规则：优先唯一主部门；否则使用唯一有效关系</Checkbox>
        <Text type="secondary">存在多主部门或多个候选的用户仍会被拦截，不能任意分配机构岗位。</Text>
      </Space>
    </Modal>
    <Drawer title={drawer?.title || '迁移明细'} open={!!drawer} width="min(1100px, 94vw)" onClose={() => { setDrawer(null); setSelected([]); }} extra={!drawer?.runId && <Button type="primary" disabled={!selected.length || !configured || !ready || running} onClick={() => previewSync(selected)}>试迁所选 {selected.length} 条</Button>}>
      <Space wrap style={{ marginBottom: 16 }}>{drawer && drawer.types?.length > 1 && <Select value={drawer.type} options={drawer.types.map((type: string) => ({ value: type, label: TYPES[type] }))} onChange={type => { const next = { ...drawer, type }; setDrawer(next); setSelected([]); void action('加载明细', () => loadRows(next, 1)); }} />}<Input placeholder="搜索主键或字段" prefix={<Search size={14} />} value={query} onChange={event => setQuery(event.target.value)} onPressEnter={() => drawer && action('查询', () => loadRows(drawer, 1))} /><Select allowClear style={{ width: 180 }} placeholder="全部状态" value={filter} onChange={value => { setFilter(value); if (drawer) void action('筛选', () => loadRows(drawer, 1, query, value)); }} options={Object.entries(STATUS).map(([value, label]) => ({ value, label }))} /><Button onClick={() => drawer && action('查询', () => loadRows(drawer, 1))}>查询</Button></Space>
      <Table rowKey="id" size="small" scroll={{ x: 950 }} dataSource={rows} columns={rowColumns} loading={!!busy} rowSelection={drawer?.runId ? undefined : { selectedRowKeys: selected, onChange: keys => setSelected(keys.map(String)), preserveSelectedRowKeys: true, getCheckboxProps: (row: Row) => ({ disabled: !['NEW', 'UPDATE', 'EQUAL', 'TARGET_PRESERVED'].includes(row.state) }) }} pagination={{ current: page, pageSize: 20, total, showSizeChanger: false, showTotal: n => `共 ${n} 条`, onChange: next => drawer && action('翻页', () => loadRows(drawer, next)) }} />
    </Drawer>
    <Drawer title="字段与关联详情" open={!!details} onClose={() => setDetails(null)} width="min(780px, 92vw)">
      {details && <><Alert showIcon type="info" title={REASON[details.data?.problem] || STATUS[details.state] || details.state} /><Paragraph style={{ marginTop: 16 }}><Text strong>旧主键：</Text>{details.data?.sourceKey || '—'}</Paragraph><Table size="small" rowKey="field" pagination={false} columns={[{ title: '字段', dataIndex: 'field' }, { title: '来源值', render: (_, row: Row) => text(row.source) }, { title: '目标值', render: (_, row: Row) => text(row.target) }, { title: '判断', render: (_, row: Row) => STATUS[row.status] || row.status || '—' }]} dataSource={Object.keys(details.data?.source || details.data?.after || {}).map(field => ({ field, source: (details.data?.source || details.data?.after)?.[field], target: (details.data?.target || details.data?.before)?.[field], status: details.data?.fields?.[field]?.status }))} /><Collapse style={{ marginTop: 20 }} items={[{ key: 'raw', label: '原始扩展信息及重复记录', children: <pre style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-all', fontSize: 12 }}>{JSON.stringify({ extra: details.data?.extra, duplicates: details.data?.duplicateSourceRows, dependencies: details.data?.dependencies, failure: details.data?.failureReason }, null, 2)}</pre> }]} /></>}
    </Drawer>
    <Modal title="整组处理规则" open={!!decisionGroup} onCancel={() => { setDecisionGroup(null); setDecisionPreview(null); }} width={720} footer={<Space><Button onClick={() => setDecisionGroup(null)}>取消</Button>{!decisionPreview ? <Button type="primary" onClick={previewGroup} loading={!!busy}>预览整组影响</Button> : <Button type="primary" onClick={saveGroup} loading={!!busy}>确认处理整组 {decisionPreview.count} 条</Button>}</Space>}>
      <Paragraph>{REASON[decisionGroup?.reason] || decisionGroup?.reason} · {decisionGroup?.catalog || TYPES[decisionGroup?.objectType]} · 原值：{text(decisionGroup?.rawValue)} · 共 <b>{decisionGroup?.count || 0}</b> 条</Paragraph>
      <Alert type="info" showIcon title="处理整个问题组，包括尚未翻页的记录" description="决议与本次预检版本绑定。字典状态需核实该目录在旧系统中的真实用法，不能仅因字段为空就推断停用。" />
      <Select style={{ width: '100%', margin: '18px 0' }} value={decision} onChange={value => { setDecision(value); setDecisionPreview(null); }} options={issueOptions()} />
      <Text type="secondary">样例（最多 5 条）</Text><Table size="small" pagination={false} rowKey="itemId" dataSource={decisionGroup?.samples || []} columns={[{ title: '旧主键', dataIndex: 'sourceKey' }, { title: '来源摘要', render: (_, row: Row) => <span style={{ wordBreak: 'break-all' }}>{text(row.source)}</span> }]} />
      {decisionPreview && <Alert style={{ marginTop: 16 }} type="warning" showIcon title={`将对整组 ${decisionPreview.count} 条记录保存此规则`} description="保存后重新预检，才可执行迁移；不在这里直接写入业务数据。" />}
    </Modal>
    <Modal title="确认本次迁移范围" open={!!syncPreview} onCancel={() => setSyncPreview(null)} onOk={startSync} okText="按顺序执行迁移" confirmLoading={busy === '启动迁移'} okButtonProps={{ disabled: !syncPreview?.executable }}>
      <Paragraph>目标：江苏省商务厅租户；业务角色仅属于商务厅行政审批系统。</Paragraph>
      <GridRow gutter={[16, 16]}>{[['总范围', syncPreview?.total], ['可执行', syncPreview?.executable], ['跳过', syncPreview?.skipped], ['新增', syncPreview?.counts?.NEW], ['更新', syncPreview?.counts?.UPDATE], ['冲突', syncPreview?.counts?.CONFLICT]].map(([label, value]) => <Col span={8} key={String(label)}><Statistic title={label} value={Number(value || 0)} /></Col>)}</GridRow>
      <Alert style={{ marginTop: 20 }} type="info" showIcon title={syncPreview?.request?.itemIds?.length ? '仅执行已选记录，前置依赖必须已经存在' : '按六个阶段自动推进'} description="异常及其依赖会被跳过并汇总。关闭页面不影响后台任务，既有密码和授权保持原样。" />
    </Modal>
  </main>;
}
