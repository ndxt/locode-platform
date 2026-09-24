import {
  API,
  Props,
  Row,
  STAGES,
  ACTIONS,
  COLORS,
  STATES,
  FIELDS,
  REASONS,
  CATEGORIES,
  text,
  valuesEqual,
  ValueLines,
  suggestUnitRoots,
} from "./基础数据迁移工作台.modules/shared";
import ObjectWorkspace from "./基础数据迁移工作台.modules/object-workspace";
import TaskProgress, {
  ACTIVE_RUN_STATES,
} from "./基础数据迁移工作台.modules/task-progress";
import RulesDialog from "./基础数据迁移工作台.modules/rules-dialog";
import PreparationCard, { InitialPreparationDialog, preparationLabel } from "./基础数据迁移工作台.modules/preparation";

export default function MigrationWorkbench({
  React,
  antd,
  icons,
  locode,
}: Props) {
  const { useState, useEffect, useRef } = React;
  const {
    Typography,
    Space,
    Button,
    Card,
    Row: Grid,
    Col,
    Alert,
    Tag,
    Spin,
    Segmented,
    Switch,
    Modal,
    Select,
    Checkbox,
    Steps,
    Table,
    Drawer,
    Statistic,
    Progress,
    Collapse,
    Empty,
  } = antd;
  const { Text, Title, Paragraph } = Typography;
  const {
    Database,
    Settings2,
    RefreshCw,
    ArrowRight,
    Play,
    Download,
    ChevronLeft,
  } = icons;
  const [overview, setOverview] = useState<Row>({}),
    [stage, setStage] = useState(0),
    [tab, setTab] = useState("workbench"),
    [includeInactive, setIncludeInactive] = useState(false),
    [busy, setBusy] = useState(""),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true),
    [notice, setNotice] = useState(""),
    [refreshKey, setRefreshKey] = useState(0);
  const [initialRole, setInitialRole] = useState<string>(),
    [resultFacets, setResultFacets] = useState<Row[]>([]);
  const [setup, setSetup] = useState(false),
    [setupError, setSetupError] = useState(""),
    [preserveRoot, setPreserveRoot] = useState(true),
    [sourceRoot, setSourceRoot] = useState<string>(),
    [targetRoot, setTargetRoot] = useState<string>(),
    [rootDestination, setRootDestination] = useState("ROOT"),
    [initialRule, setInitialRule] = useState(false);
  const [preview, setPreview] = useState<Row | null>(null),
    [detail, setDetail] = useState<Row | null>(null),
    [ruleGroups, setRuleGroups] = useState<Row[] | null>(null),
    [history, setHistory] = useState<Row[]>([]),
    [resultRun, setResultRun] = useState<Row | null>(null),
    [resultRows, setResultRows] = useState<Row[]>([]),
    [resultPage, setResultPage] = useState(1),
    [resultTotal, setResultTotal] = useState(0),
    [resultAction, setResultAction] = useState<string>(),
    [resultStage, setResultStage] = useState<number>(),
    [resultCatalog, setResultCatalog] = useState<string>(),
    [resultGroup, setResultGroup] = useState<string>();
  const [preparationMode, setPreparationMode] = useState<Row | null>(null);
  const [task, setTask] = useState<Row | null>(null),
    [progressOpen, setProgressOpen] = useState(false),
    [progressError, setProgressError] = useState("");
  const runPoll = useRef(false),
    terminalRefresh = useRef("");
  const alive = useRef(true),
    inFlight = useRef(false),
    current = useRef<Row>({});
  current.current = { ...overview, latestRun: task || overview.latestRun };
  const comparison = overview.latestComparison,
    run = task || overview.latestRun,
    configured =
      Object.keys(overview.configuration?.data?.roots || {}).length > 0 ||
      Object.keys(overview.configuration?.data?.rootPlacements || {}).length > 0;
  const running = ACTIVE_RUN_STATES.includes(run?.state),
    comparing = comparison?.state === "RUNNING",
    ready = comparison?.state === "READY";
  const selectedSourceRoot = (overview.sourceUnits?.rows || []).find(
    (unit: Row) => unit.unitcode === sourceRoot,
  );
  const selectedTargetRoot = targetRoot && overview.targetUnits?.[targetRoot];
  const rootChildren = (overview.sourceUnits?.rows || []).filter(
    (unit: Row) => unit.parentunit === sourceRoot && unit.unitcode !== sourceRoot,
  );
  const scopeMeta = () => ({
    comparisonId: comparison?.id,
    comparisonVersion: comparison?.version,
    includeInactive,
  });
  async function api(name: keyof typeof API, body: Row = {}, method = "POST") {
    const response = await locode.gateway(
      API[name],
      method === "GET" ? { method, query: body } : { method, body },
    );
    if (
      response &&
      typeof response.code === "number" &&
      ![0, 200].includes(response.code)
    )
      throw new Error(response.message || "请求失败");
    return response && typeof response.code === "number"
      ? response.data
      : response;
  }
  async function action(label: string, fn: () => Promise<unknown>) {
    setBusy(label);
    setError("");
    try {
      await fn();
    } catch (e: any) {
      setError(e.message || "操作失败");
    } finally {
      if (alive.current) setBusy("");
    }
  }
  async function refresh() {
    if (inFlight.current) return false;
    inFlight.current = true;
    try {
      const data = await api("overview", {}, "GET");
      if (alive.current) {
        setOverview(data);
        setInitialRule(Boolean(data.configuration?.data?.initialRelationRule));
        setTask(data.latestRun || null);
        if (
          data.latestComparison?.id !== current.current.latestComparison?.id ||
          data.latestComparison?.version !==
            current.current.latestComparison?.version
        )
          setRefreshKey((n) => n + 1);
        setError("");
      }
      return true;
    } catch (e: any) {
      if (alive.current) setError(e.message);
      return false;
    } finally {
      inFlight.current = false;
      if (alive.current) setLoading(false);
    }
  }
  useEffect(() => {
    alive.current = true;
    void refresh();
    const timer = setInterval(() => {
      const v = current.current;
      const activeRun = v.latestRun;
      if (
        activeRun &&
        (ACTIVE_RUN_STATES.includes(activeRun.state) ||
          activeRun.data?.refreshComparisonState === "RUNNING" ||
          terminalRefresh.current !==
            `${activeRun.id}:${activeRun.state}:${activeRun.data?.refreshComparisonState || ""}`)
      )
        void pollRun(activeRun.id);
      if (v.latestComparison?.state === "RUNNING") void refresh();
    }, 2500);
    return () => {
      alive.current = false;
      clearInterval(timer);
    };
  }, []);
  async function pollRun(id: string) {
    if (runPoll.current) return;
    runPoll.current = true;
    try {
      const value = await api("run", { runId: id }, "GET");
      if (!alive.current) return;
      setTask(value);
      setProgressError("");
      const key = `${id}:${value.state}:${value.data?.refreshComparisonState || ""}`;
      if (
        !ACTIVE_RUN_STATES.includes(value.state) &&
        terminalRefresh.current !== key
      ) {
        if (await refresh()) terminalRefresh.current = key;
      }
    } catch (e: any) {
      if (alive.current) setProgressError(e.message || "网络异常");
    } finally {
      runPoll.current = false;
    }
  }
  async function controlRun(command: "pause" | "resume" | "stop") {
    if (!run) return;
    await action(STATES[command] || "控制任务", async () => {
      const value = await api(command, {
        runId: run.id,
        controlVersion: run.data.controlVersion,
        commandId: crypto.randomUUID(),
      });
      setTask(value);
      setProgressError("");
    });
    await pollRun(run.id);
  }
  async function compare() {
    await action("预检", async () => {
      await api("compare");
      setNotice("已发起全局只读预检，完成后自动刷新。");
      await refresh();
    });
  }
  function openSetup(source?: string) {
    const suggested = suggestUnitRoots(overview, source);
    setSourceRoot(suggested.source);
    setTargetRoot(suggested.target);
    setRootDestination(suggested.mode);
    setPreview(null);
    setSetupError("");
    setPreserveRoot(true);
    setSetup(true);
  }
  async function saveSetup() {
    setSetupError("");
    await action("保存配置", async () => {
      try {
        if (!sourceRoot) throw new Error("请选择旧系统根机构");
        if (rootDestination !== "ROOT" && (!targetRoot || !overview.targetUnits?.[targetRoot]))
          throw new Error("请选择当前租户下的已有机构");
        if (rootDestination === "BIND" && !preserveRoot)
          throw new Error("请确认保留目标机构资料");
        const roots = { ...(overview.configuration?.data?.roots || {}) };
        const rootPlacements = { ...(overview.configuration?.data?.rootPlacements || {}) };
        delete roots[sourceRoot];
        delete rootPlacements[sourceRoot];
        if (rootDestination === "BIND") roots[sourceRoot] = targetRoot;
        else rootPlacements[sourceRoot] = rootDestination === "ROOT"
          ? { mode: "ROOT" }
          : { mode: "PARENT", parentUnit: targetRoot };
        const configuration = await api("configure", {
          roots,
          rootPlacements,
          preserveRootAttributes: rootDestination === "BIND",
          ...(overview.configuration
            ? { version: overview.configuration.version }
            : {}),
        });
        setOverview((old) => ({ ...old, configuration }));
        await api("compare");
        setSetup(false);
        setNotice(
          "机构迁入位置已保存，正在重新预检。完成后请再次预览迁移范围；尚未启动迁移。",
        );
        await refresh();
      } catch (e: any) {
        setSetupError(e.message || "保存迁入位置失败，请重试");
      }
    });
  }
  async function handlePreparation(next: Row) {
    if (running || busy) return;
    setPreview(null);
    if (next.action === "INITIAL_RULE") { setPreparationMode(next); return; }
    if (next.action === "INITIAL_RELATION" && next.itemId) { setPreparationMode(next); return; }
    if (next.action === "ROOT") { openSetup(); return; }
    if (next.action === "RECOMPARE") { await compare(); return; }
    if (next.stageId) setStage(next.stageId);
    await action("读取处理信息", async () => {
      const response = await api("groups", scopeMeta());
      const groups = (response.groups || []).filter((g: Row) => g.reason === next.reason);
      if (groups.length && next.action !== "VIEW_EXCLUDED") setRuleGroups(groups);
      else if (next.itemId) setDetail(await api("detail", { itemId: next.itemId }, "GET"));
    });
  }
  async function previewScope(scope: Row, label: string) {
    if (busy) return;
    const request = { ...scopeMeta(), scope };
    const idempotencyKey = crypto.randomUUID();
    const needsRoot =
      !configured &&
      [2, 3, 5, 6].includes(
        scope.stageId || (scope.kind === "ITEMS" ? stage : 0),
      );
    const pending = {
      request,
      label,
      idempotencyKey,
      loading: !needsRoot,
      configurationRequired: needsRoot,
    };
    setPreview(pending);
    if (needsRoot) return;
    await action("预览", async () => {
      try {
        const value = await api("previewScope", request);
        setPreview((current) =>
          current?.idempotencyKey === idempotencyKey
            ? { ...pending, ...value, loading: false }
            : current,
        );
      } catch (e: any) {
        setPreview((current) =>
          current?.idempotencyKey === idempotencyKey
            ? {
                ...pending,
                loading: false,
                error: e.message || "无法读取迁移范围，请重试",
              }
            : current,
        );
      }
    });
  }
  async function start() {
    if (!preview || preview.loading || preview.error || !preview.executable)
      return;
    await action("启动迁移", async () => {
      setPreview((value) => (value ? { ...value, startError: "" } : value));
      try {
        const started = await api(preview.retry ? "retry" : "synchronize", {
          ...preview.request,
          planDigest: preview.planDigest,
          idempotencyKey: preview.idempotencyKey,
        });
        setPreview(null);
        setTask({
          id: started.runId,
          state: "QUEUED",
          data: { total: preview.total, completed: 0 },
        });
        setProgressOpen(true);
        setNotice("");
        await pollRun(started.runId);
      } catch (e: any) {
        setPreview((value) =>
          value
            ? { ...value, startError: e.message || "启动未完成，请重试" }
            : value,
        );
      }
    });
  }
  async function retry(previousRunId: string) {
    await action("预览补迁", async () => {
      const request = { ...scopeMeta(), previousRunId, scope: { kind: "ALL" } };
      const value = await api("retry", { ...request, previewOnly: true });
      setPreview({
        ...value,
        request,
        label: "上次任务未成功的对象及必要前置",
        retry: true,
        idempotencyKey: crypto.randomUUID(),
      });
    });
  }
  async function exportReport(runId: string) {
    await action("下载报告", async () => {
      const value = await api("report", { runId });
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(value, null, 2)], {
          type: "application/json",
        }),
      );
      const a = document.createElement("a");
      a.href = url;
      a.download = `迁移报告-${runId}.json`;
      a.click();
      URL.revokeObjectURL(url);
    });
  }
  async function readResults(
    targetRun: Row,
    p = 1,
    actionFilter: string | undefined,
    stageFilter: number | undefined,
    catalogFilter: string | undefined,
    groupFilter: string | undefined,
  ) {
    await action("读取结果", async () => {
      const filter: Row = {};
      if (actionFilter === "CHANGES") filter.changesOnly = true;
      else if (actionFilter) filter.action = actionFilter;
      if (catalogFilter) filter.catalogKeys = [catalogFilter];
      if (groupFilter && stageFilter === 5) filter.userKey = groupFilter;
      if (groupFilter && stageFilter === 6) filter.roleKey = groupFilter;
      const scope = stageFilter
        ? {
            kind: Object.keys(filter).length ? "FILTER" : "STAGE",
            stageId: stageFilter,
            ...(Object.keys(filter).length ? { filter } : {}),
          }
        : { kind: "ALL", ...(Object.keys(filter).length ? { filter } : {}) };
      const value = await api("effects", {
        runId: targetRun.id,
        scope,
        pageNo: p,
        pageSize: 20,
      });
      setTab("history");
      setResultFacets(value.facets || []);
      setResultRun(targetRun);
      setResultRows(value.objList || []);
      setResultTotal(value.pageDesc?.totalRows || 0);
      setResultPage(p);
    });
  }
  const summary: Row = {};
  (
    (includeInactive
      ? overview.stages
      : overview.activeStages || overview.stages) || []
  ).forEach((s: Row) =>
    Object.entries(s.counts || {}).forEach(([k, v]) => {
      summary[k] = (summary[k] || 0) + Number(v);
    }),
  );
  const totalSource = Object.entries(summary)
    .filter(([k]) => k !== "TARGET_ONLY")
    .reduce((sum, [, v]) => sum + Number(v), 0);
  const readyCount = ["NEW", "UPDATE", "EQUAL", "TARGET_PRESERVED"].reduce(
    (sum, k) => sum + (summary[k] || 0),
    0,
  );
  if (!loading && !overview.applicationId)
    return (
      <antd.Result
        status="error"
        title="无法读取迁移工作台"
        subTitle={error}
        extra={<Button onClick={refresh}>重新加载</Button>}
      />
    );
  return (
    <main
      style={{
        padding: "16px clamp(12px,2vw,28px)",
        background: "#f4f7fb",
        minHeight: "100vh",
      }}
    >
      <Grid justify="space-between" align="middle" gutter={[12, 12]}>
        <Col>
          <Space>
            <Database size={27} color="#1677ff" />
            <div>
              <Title level={3} style={{ margin: 0 }}>
                基础数据迁移
              </Title>
              <Text type="secondary">
                旧商务审批库 <ArrowRight size={12} /> 江苏省商务厅 ·
                先实体，后关系
              </Text>
            </div>
          </Space>
        </Col>
        <Col>
          <Space wrap>
            <Button
              icon={<Settings2 size={15} />}
              disabled={running}
              onClick={() => openSetup()}
            >
              迁移配置
            </Button>
            <Button
              icon={<RefreshCw size={15} />}
              loading={busy === "刷新"}
              onClick={() => action("刷新", refresh)}
            >
              刷新
            </Button>
          </Space>
        </Col>
      </Grid>
      <Space
        orientation="vertical"
        size={12}
        style={{ width: "100%", marginTop: 14 }}
      >
        {error && (
          <Alert
            showIcon
            type="error"
            title="操作未完成"
            description={error}
            closable
            onClose={() => setError("")}
          />
        )}
        {run && (
          <TaskProgress
            React={React}
            antd={antd}
            run={run}
            open={progressOpen}
            setOpen={setProgressOpen}
            busy={busy}
            error={progressError}
            controlError={error}
            control={controlRun}
            results={() => {
              setProgressOpen(false);
              setTab("history");
              void readResults(
                run,
                1,
                undefined,
                undefined,
                undefined,
                undefined,
              );
            }}
            report={() => exportReport(run.id)}
          />
        )}
        {comparison && (
          <Text type="secondary">
            预检快照：
            {text(comparison.data?.completedAt || comparison.createdAt)} ·{" "}
            {STATES[comparison.state] || comparison.state}
            。待处理是预检问题数量，执行结果见任务卡。
          </Text>
        )}
        {notice && (
          <Alert
            showIcon
            type="info"
            title={notice}
            closable
            onClose={() => setNotice("")}
          />
        )}
        {!configured && (
          <Alert
            showIcon
            type="info"
            title="机构、用户和关系迁移需要先确认根机构；字典与独立角色可先迁移。"
            action={
              <Button size="small" onClick={() => openSetup()}>
                配置根机构
              </Button>
            }
          />
        )}
        {comparison &&
          ["STALE", "RECOMPARE_REQUIRED"].includes(comparison.state) && (
            <Alert
              showIcon
              type="warning"
              title="当前预检快照已过期，请重新预检查看剩余差异"
              action={<Button onClick={compare}>重新预检</Button>}
            />
          )}
        {overview.scriptStatus === "UNAVAILABLE" && (
          <Alert
            showIcon
            type="error"
            title="阶段 SQL 尚未就绪，当前不能迁移"
          />
        )}
        <Card variant="borderless" styles={{ body: { padding: "10px 14px" } }}>
          <Space
            wrap
            style={{ width: "100%", justifyContent: "space-between" }}
          >
            <Segmented
              value={tab}
              options={[
                { value: "workbench", label: "迁移工作台" },
                { value: "history", label: "历史任务与报告" },
              ]}
              onChange={(v) => {
                setTab(v);
                if (v === "history")
                  void action("历史记录", async () =>
                    setHistory(
                      (await api("runs", { pageNo: 1, pageSize: 100 }, "GET"))
                        .objList || [],
                    ),
                  );
              }}
            />
            <Space>
              <Switch
                size="small"
                checked={includeInactive}
                disabled={running}
                onChange={(v) => setIncludeInactive(v)}
              />
              <Text>包含停用数据</Text>
              <Button
                disabled={
                  running ||
                  comparing ||
                  !!busy ||
                  overview.scriptStatus === "UNAVAILABLE"
                }
                loading={comparing}
                onClick={compare}
              >
                重新预检
              </Button>
            </Space>
          </Space>
        </Card>
        {tab === "workbench" && (
          <>
            <Space wrap>
              {STAGES.map((name, index) => (
                <Button
                  key={name}
                  type={stage === index ? "primary" : "default"}
                  onClick={() => {
                    setInitialRole(undefined);
                    setStage(index);
                  }}
                >
                  {index > 0 ? `${index}. ` : ""}
                  {name}
                </Button>
              ))}
            </Space>
            {stage === 0 ? (
              <Spin spinning={loading}>
                <Space
                  orientation="vertical"
                  size={14}
                  style={{ width: "100%" }}
                >
                  <Card variant="borderless">
                    <Steps
                      size="small"
                      current={
                        running
                          ? 2
                          : run && ["COMPLETED", "PARTIAL"].includes(run.state)
                            ? 3
                            : ready
                              ? 1
                              : 0
                      }
                      items={[
                        { title: "确认范围" },
                        { title: "全局预检与规则" },
                        { title: "顺序迁移" },
                        { title: "结果验收" },
                      ]}
                    />
                  </Card>
                  <Grid gutter={[12, 12]}>
                    {[
                      ["来源记录", totalSource],
                      ["预计新增", summary.NEW],
                      ["预计更新", summary.UPDATE],
                      ["可处理记录", readyCount],
                    ].map(([label, value]) => (
                      <Col xs={12} md={6} key={String(label)}>
                        <Card variant="borderless">
                          <Statistic title={label} value={Number(value || 0)} />
                        </Card>
                      </Col>
                    ))}
                  </Grid>
                  <PreparationCard React={React} antd={antd} value={includeInactive ? overview.preparationIncludingInactive : overview.preparation} onAction={handlePreparation} disabled={running || !!busy || !ready} />
                  <Grid gutter={[14, 14]}>
                    {(
                      (includeInactive
                        ? overview.stages
                        : overview.activeStages || overview.stages) || []
                    ).map((s: Row) => (
                      <Col xs={24} lg={12} key={s.step}>
                        <Card
                          variant="borderless"
                          title={`${s.step}. ${s.name}`}
                          extra={
                            <Button
                              type="link"
                              onClick={() => setStage(s.step)}
                            >
                              进入工作区
                            </Button>
                          }
                        >
                          <Space wrap>
                            <Tag color="green">新增 {s.counts.NEW || 0}</Tag>
                            <Tag color="blue">更新 {s.counts.UPDATE || 0}</Tag>
                            <Tag>
                              保留 / 不变{" "}
                              {(s.counts.EQUAL || 0) +
                                (s.counts.TARGET_PRESERVED || 0)}
                            </Tag>
                            <Tag color="orange">
                              待处理{" "}
                              {[
                                "DEPENDENCY",
                                "CONFLICT",
                                "MATCH_REQUIRED",
                                "READ_FAILED",
                              ].reduce((n, k) => n + (s.counts[k] || 0), 0)}
                            </Tag>
                          </Space>
                          {s.step === 1 && overview.dictionarySummary && (
                            <Paragraph
                              style={{ marginTop: 10, marginBottom: 0 }}
                            >
                              目录待处理{" "}
                              {overview.dictionarySummary.catalogIssues} 条 ·
                              明细待处理 {overview.dictionarySummary.itemIssues}{" "}
                              条
                              <Button
                                type="link"
                                disabled={!ready || running}
                                onClick={() =>
                                  action("读取建议", async () => {
                                    const value = await api(
                                      "groups",
                                      scopeMeta(),
                                    );
                                    setRuleGroups(
                                      (value.groups || []).filter((g: Row) =>
                                        ["DICTIONARY", "POSITION"].includes(
                                          g.objectType,
                                        ),
                                      ),
                                    );
                                  })
                                }
                              >
                                批量处理建议
                              </Button>
                            </Paragraph>
                          )}
                          <div
                            style={{
                              marginTop: 16,
                              display: "flex",
                              justifyContent: "space-between",
                              alignItems: "center",
                              gap: 8,
                            }}
                          >
                            <Text type="secondary">
                              {
                                [
                                  "先目录后明细，树形父项优先",
                                  "根机构到下级，保留正确层级",
                                  "账号与一条初始机构岗位关系一起提交",
                                  "仅业务角色定义，不迁菜单授权",
                                  "补齐兼职和其他岗位关系",
                                  "用户与角色成功后再写成员",
                                ][s.step - 1]
                              }
                            </Text>
                            <Button
                              disabled={!ready || running || !!busy}
                              onClick={() =>
                                previewScope(
                                  { kind: "STAGE", stageId: s.step },
                                  s.name,
                                )
                              }
                            >
                              迁移本类全部
                            </Button>
                          </div>
                        </Card>
                      </Col>
                    ))}
                  </Grid>
                  <Button
                    size="large"
                    type="primary"
                    icon={<Play size={16} />}
                    disabled={!ready || running || !!busy}
                    onClick={() =>
                      previewScope({ kind: "ALL" }, "全部六阶段基础数据")
                    }
                  >
                    预览并按顺序迁移全部对象
                  </Button>
                  <Collapse
                    items={[
                      {
                        key: "advanced",
                        label: "高级信息：SQL 接口与数据保护",
                        children: (
                          <Space orientation="vertical">
                            <Text>
                              业务 SQL 由阶段 Gateway
                              维护；执行固定预检版本。状态复用现有任务表与私有文件，不新增表。
                            </Text>
                            <Text>
                              不读取旧密码、不复制管理员及菜单/API
                              授权、不自动删除目标数据。
                            </Text>
                            {(overview.scripts || []).map((s: Row) => (
                              <Text key={s.apiId} copyable={{ text: s.apiId }}>
                                {s.name} · {s.apiId}
                              </Text>
                            ))}
                          </Space>
                        ),
                      },
                    ]}
                  />
                </Space>
              </Spin>
            ) : (
              <ObjectWorkspace
                showProgress={() => setProgressOpen(true)}
                React={React}
                antd={antd}
                icons={icons}
                stage={stage}
                comparison={comparison}
                includeInactive={includeInactive}
                running={running}
                api={api}
                preview={previewScope}
                previewBusy={busy === "预览"}
                rootConfiguration={overview}
                configureRoot={openSetup}
                onPreparation={handlePreparation}
                showDetail={(row: Row) => void action("读取详情", async () => setDetail(await api("detail", { itemId: row.id }, "GET")))}
                showRules={(groups: Row[]) =>
                  void action("读取问题组", async () => {
                    const value = await api("groups", scopeMeta());
                    const selectedGroups = new Set(
                      groups.map((g) => g.groupId),
                    );
                    setRuleGroups(
                      (value.groups || []).filter((g: Row) =>
                        selectedGroups.has(g.groupId),
                      ),
                    );
                  })
                }
                refreshKey={refreshKey}
                initialRole={initialRole}
                jump={(value: number, key: string) => {
                  setInitialRole(key);
                  setStage(value);
                }}
              />
            )}
          </>
        )}
        {tab === "history" && (
          <Card variant="borderless">
            <Table
              rowKey="id"
              dataSource={history}
              pagination={{ pageSize: 10 }}
              columns={[
                {
                  title: "发起时间",
                  render: (_, r: Row) => text(r.data.createdAt),
                },
                {
                  title: "任务状态",
                  render: (_, r: Row) => (
                    <Tag>{STATES[r.state] || r.state}</Tag>
                  ),
                },
                {
                  title: "实际变更",
                  render: (_, r: Row) =>
                    `新增 ${r.data.actions?.CREATE || 0} / 更新 ${r.data.actions?.UPDATE || 0} / 失败 ${r.data.counts?.FAILED || 0}`,
                },
                {
                  title: "操作",
                  render: (_, r: Row) => (
                    <Space>
                      <Button
                        type="link"
                        onClick={() => {
                          setResultAction(undefined);
                          setResultStage(undefined);
                          setResultCatalog(undefined);
                          setResultGroup(undefined);
                          void readResults(
                            r,
                            1,
                            undefined,
                            undefined,
                            undefined,
                            undefined,
                          );
                        }}
                      >
                        前后效果
                      </Button>
                      <Button type="link" onClick={() => exportReport(r.id)}>
                        下载报告
                      </Button>
                      {["FAILED", "PARTIAL", "INTERRUPTED"].includes(
                        r.state,
                      ) && (
                        <Button
                          type="link"
                          disabled={!ready || running}
                          onClick={() => retry(r.id)}
                        >
                          预览补迁范围
                        </Button>
                      )}
                    </Space>
                  ),
                },
              ]}
            />
          </Card>
        )}
        {tab === "history" && resultRun && (
          <Card
            variant="borderless"
            title="迁移实际前后效果"
            extra={<Button onClick={() => setResultRun(null)}>收起结果</Button>}
          >
            <Alert
              showIcon
              type="info"
              title="这里展示任务执行时的实际提交快照"
              description="后续人工修改不会改写这些历史结果。失败或跳过没有提交后的值。"
            />
            <Space wrap style={{ margin: "16px 0" }}>
              <Select
                allowClear
                placeholder="全部阶段"
                style={{ width: 180 }}
                value={resultStage}
                options={STAGES.slice(1).map((label, i) => ({
                  value: i + 1,
                  label,
                }))}
                onChange={(v) => {
                  setResultStage(v);
                  setResultCatalog(undefined);
                  setResultGroup(undefined);
                  if (resultRun)
                    void readResults(
                      resultRun,
                      1,
                      resultAction,
                      v,
                      undefined,
                      undefined,
                    );
                }}
              />
              <Select
                allowClear
                placeholder="全部动作"
                style={{ width: 160 }}
                value={resultAction}
                options={[
                  { value: "CHANGES", label: "只看变化" },
                  ...Object.entries(ACTIONS).map(([value, label]) => ({
                    value,
                    label,
                  })),
                ]}
                onChange={(v) => {
                  setResultAction(v);
                  if (resultRun)
                    void readResults(
                      resultRun,
                      1,
                      v,
                      resultStage,
                      resultCatalog,
                      resultGroup,
                    );
                }}
              />
              {[1, 5, 6].includes(resultStage || 0) && (
                <Select
                  allowClear
                  showSearch
                  optionFilterProp="label"
                  placeholder={
                    resultStage === 1
                      ? "全部目录"
                      : resultStage === 5
                        ? "全部用户"
                        : "全部角色"
                  }
                  style={{ width: 220 }}
                  value={resultStage === 1 ? resultCatalog : resultGroup}
                  options={resultFacets
                    .filter((f) => f.stageId === resultStage)
                    .map((f) => ({ value: f.key, label: f.name || f.key }))}
                  onChange={(v) => {
                    if (resultStage === 1) setResultCatalog(v);
                    else setResultGroup(v);
                    if (resultRun)
                      void readResults(
                        resultRun,
                        1,
                        resultAction,
                        resultStage,
                        resultStage === 1 ? v : undefined,
                        resultStage === 1 ? undefined : v,
                      );
                  }}
                />
              )}
              <Button
                onClick={() => {
                  setResultAction("FAILED");
                  if (resultRun)
                    void readResults(
                      resultRun,
                      1,
                      "FAILED",
                      resultStage,
                      resultCatalog,
                      resultGroup,
                    );
                }}
              >
                只看失败
              </Button>
              <Button
                icon={<Download size={14} />}
                onClick={() => resultRun && exportReport(resultRun.id)}
              >
                报告
              </Button>
            </Space>
            <Table
              rowKey="id"
              size="small"
              scroll={{ x: 900 }}
              dataSource={resultRows}
              pagination={{
                current: resultPage,
                pageSize: 20,
                total: resultTotal,
                onChange: (p) =>
                  resultRun &&
                  readResults(
                    resultRun,
                    p,
                    resultAction,
                    resultStage,
                    resultCatalog,
                    resultGroup,
                  ),
              }}
              columns={[
                {
                  title: "对象",
                  width: 190,
                  render: (_, r: Row) => r.data.label || r.data.sourceKey,
                },
                {
                  title: "执行前",
                  render: (_, r: Row) => (
                    <ValueLines
                      React={React}
                      antd={antd}
                      value={r.data.beforeDisplay || r.data.before}
                    />
                  ),
                },
                {
                  title: "实际提交后",
                  render: (_, r: Row) =>
                    r.state === "SUCCESS" ? (
                      <ValueLines
                        React={React}
                        antd={antd}
                        value={r.data.afterDisplay || r.data.after}
                        other={r.data.beforeDisplay || r.data.before}
                      />
                    ) : (
                      <Text type="secondary">
                        未提交
                        <div>
                          {REASONS[r.data.reason] ||
                            r.data.failureReason ||
                            STATES[r.state]}
                        </div>
                      </Text>
                    ),
                },
                {
                  title: "动作",
                  width: 120,
                  render: (_, r: Row) => (
                    <Space orientation="vertical">
                      <Tag color={COLORS[r.data.action]}>
                        {ACTIONS[r.data.action]}
                      </Tag>
                      <Button
                        size="small"
                        type="link"
                        onClick={() => setDetail({ ...r, actual: true })}
                      >
                        字段详情
                      </Button>
                    </Space>
                  ),
                },
              ]}
            />
          </Card>
        )}
      </Space>
      <Modal
        title="设置机构迁入位置"
        width={680}
        styles={{ body: { maxHeight: "calc(100vh - 220px)", overflowY: "auto" } }}
        open={setup}
        onCancel={() => setSetup(false)}
        onOk={saveSetup}
        okText="保存位置并重新预检"
        okButtonProps={{
          disabled: !sourceRoot ||
            (rootDestination !== "ROOT" && !selectedTargetRoot) ||
            (rootDestination === "BIND" && !preserveRoot),
        }}
        confirmLoading={!!busy}
      >
        <Space orientation="vertical" style={{ width: "100%" }}>
          <Alert
            showIcon
            type="info"
            title="选择机构迁入位置"
            description="选择根节点时，旧根机构本身作为顶层机构迁入，父机构为空，下级层级保持。保存后只重新预检，正式迁移仍需预览确认。"
          />
          {setupError && (
            <Alert
              showIcon
              type="error"
              title="位置保存未完成"
              description={setupError}
            />
          )}
          <Text strong>旧系统根机构</Text>
          <Select
            style={{ width: "100%" }}
            showSearch
            optionFilterProp="label"
            placeholder="旧机构根节点"
            value={sourceRoot}
            onChange={(value: string) => {
              setSourceRoot(value);
              const suggested = suggestUnitRoots(overview, value);
              setTargetRoot(suggested.target);
              setRootDestination(suggested.mode);
              setSetupError("");
            }}
            options={(overview.sourceUnits?.rows || []).map((u: Row) => ({
              value: u.unitcode,
              label: `${u.unitname}（${u.unitcode}）`,
            }))}
          />
          <Text strong>迁入位置</Text>
          <Segmented
            block
            value={rootDestination}
            options={[
              { label: "根节点（无父机构）", value: "ROOT" },
              { label: "已有机构下", value: "PARENT" },
              { label: "关联已有机构", value: "BIND" },
            ]}
            onChange={(value: string) => {
              setRootDestination(value);
              setTargetRoot(undefined);
              setSetupError("");
            }}
          />
          {rootDestination === "ROOT" ? (
            <Alert showIcon type="success" title="旧根机构将迁为顶层机构"
              description="父机构为空；优先沿用旧编码。当前租户已有机构保留，不按名称自动合并。" />
          ) : (
            <Select
              showSearch
              optionFilterProp="label"
              style={{ width: "100%" }}
              placeholder="请选择当前租户下的已有机构"
              value={targetRoot}
              onChange={setTargetRoot}
              options={Object.entries(overview.targetUnits || {}).map(([key, value]: [string, any]) => ({
                value: key, label: `${value.unitName}（${key}）`,
              }))}
            />
          )}
          {selectedSourceRoot && (rootDestination === "ROOT" || selectedTargetRoot) && (
            <Card size="small" title="迁入后的层级示意">
              <Space orientation="vertical" size={4} style={{ width: "100%" }}>
                <Text type="secondary">{rootDestination === "ROOT" ? "根节点（无父机构）" : `${selectedTargetRoot.unitName}（${targetRoot}）`}</Text>
                <div style={{ marginLeft: 12, paddingLeft: 16, borderLeft: "2px solid #d9d9d9" }}>
                  <Space orientation="vertical" size={2}>
                    {rootDestination !== "BIND" && <Text strong>{selectedSourceRoot.unitname}（{sourceRoot}） · 迁入机构</Text>}
                    {rootDestination === "BIND" && <Text type="secondary">旧根机构关联已有编码，仅迁入下级</Text>}
                    <div style={{ paddingLeft: 16 }}>
                      <Space orientation="vertical" size={2}>
                        {rootChildren.slice(0, 4).map((unit: Row) => <Text key={unit.unitcode}>{unit.unitname}</Text>)}
                        {rootChildren.length > 4 && <Text type="secondary">…共 {rootChildren.length} 个直属下级机构</Text>}
                      </Space>
                    </div>
                  </Space>
                </div>
                <Text type="secondary">实际编码及可迁入数量以重新预检后的结果为准。</Text>
              </Space>
            </Card>
          )}
          {rootDestination === "BIND" && (
            <Checkbox checked={preserveRoot} onChange={(e) => setPreserveRoot(e.target.checked)}>
              保留已有机构的名称、简称、状态等资料，仅建立对应关系
            </Checkbox>
          )}
          <Button type="link" onClick={() => { setSetup(false); setStage(3); setPreparationMode({ action: "INITIAL_RULE" }); }}>用户初始关系规则请在用户工作区确认</Button>
        </Space>
      </Modal>
      <Modal
        title={`确认迁移：${preview?.label || ""}`}
        open={!!preview}
        onCancel={() => setPreview(null)}
        onOk={start}
        okText="确认并开始迁移"
        confirmLoading={!!busy}
        okButtonProps={{
          disabled:
            !!preview?.loading ||
            !!preview?.error ||
            !!preview?.configurationRequired ||
            !preview?.executable,
        }}
        width={850}
      >
        {preview?.startError && (
          <Alert
            showIcon
            type="error"
            title="迁移任务尚未启动"
            description={preview.startError}
            style={{ marginBottom: 12 }}
          />
        )}
        {preview?.configurationRequired ? (
          <Alert
            showIcon
            type="warning"
            title="请先设置机构迁入位置，当前范围尚不能迁移"
            description="请选择根节点（无父机构）或当前租户下的已有机构作为迁入位置。保存后自动重新预检，再按层级迁入。"
            action={
              <Button
                type="primary"
                onClick={() => {
                  setPreview(null);
                  openSetup();
                }}
              >
                设置迁入位置
              </Button>
            }
          />
        ) : preview?.loading ? (
          <Space style={{ padding: 24 }}>
            <Spin />
            <Text>正在计算迁移范围与前置依赖，请稍候…</Text>
          </Space>
        ) : preview?.error ? (
          <Alert
            showIcon
            type="error"
            title="迁移预览未完成"
            description={preview.error}
            action={
              <Button
                disabled={!!busy}
                onClick={() =>
                  previewScope(preview.request.scope, preview.label)
                }
              >
                重新预览
              </Button>
            }
          />
        ) : (
          <>
            <Alert
              showIcon
              type="info"
              title={`直接选择 ${preview?.directCount || 0} 条，自动加入必要前置 ${preview?.dependencyCount || 0} 条`}
              description="范围包含全部匹配记录，与当前分页无关。异常和受阻依赖将跳过，正常部分按顺序执行。"
            />
            <div style={{ marginTop: 12 }}><PreparationCard React={React} antd={antd} compact value={preview?.preparation} onAction={handlePreparation} disabled={running || !!busy} /></div>
            <Grid gutter={[12, 12]} style={{ marginTop: 16 }}>
              {Object.entries(ACTIONS)
                .filter(([k]) => k !== "FAILED")
                .map(([key, label]) => (
                  <Col span={key === "SKIP" ? 8 : 4} key={key}>
                    <Statistic
                      title={label}
                      value={preview?.actions?.[key] || 0}
                      styles={{ content: { fontSize: 24 } }}
                    />
                  </Col>
                ))}
            </Grid>
            <Table
              size="small"
              rowKey="stageId"
              pagination={false}
              dataSource={preview?.stages || []}
              columns={[
                { title: "执行阶段", render: (_, r: Row) => STAGES[r.stageId] },
                {
                  title: "新增",
                  render: (_, r: Row) => r.summary.actions.CREATE,
                },
                {
                  title: "更新",
                  render: (_, r: Row) => r.summary.actions.UPDATE,
                },
                {
                  title: "保留 / 不变",
                  render: (_, r: Row) =>
                    r.summary.actions.PRESERVE + r.summary.actions.UNCHANGED,
                },
                {
                  title: "暂不迁移",
                  render: (_, r: Row) => r.summary.actions.SKIP,
                },
              ]}
            />
            {!!preview?.catalogs?.length && (
              <Space wrap style={{ marginTop: 12 }}>
                {CATEGORIES.filter((c) => c.value !== "ALL").map((category) => {
                  const catalogs = preview.catalogs.filter(
                    (c: Row) => c.category === category.value,
                  );
                  return (
                    <Tag key={category.value}>
                      {category.label}：{catalogs.length} 个目录 /{" "}
                      {catalogs.reduce(
                        (n: number, c: Row) => n + (c.summary.sourceItems || 0),
                        0,
                      )}{" "}
                      条来源明细
                    </Tag>
                  );
                })}
              </Space>
            )}
            {!!preview?.catalogs?.length && (
              <Collapse
                style={{ marginTop: 12 }}
                items={[
                  {
                    key: "catalogs",
                    label: `涉及 ${preview.catalogs.length} 个字典目录（含原生岗位职务目录）`,
                    children: (
                      <Table
                        size="small"
                        rowKey="key"
                        dataSource={preview.catalogs}
                        pagination={{ pageSize: 8 }}
                        columns={[
                          { title: "目录", dataIndex: "name" },
                          {
                            title: "来源明细",
                            render: (_, r: Row) => r.summary.sourceItems,
                          },
                          {
                            title: "新增",
                            render: (_, r: Row) => r.summary.actions.CREATE,
                          },
                          {
                            title: "更新",
                            render: (_, r: Row) => r.summary.actions.UPDATE,
                          },
                          {
                            title: "暂不迁移",
                            render: (_, r: Row) => r.summary.actions.SKIP,
                          },
                        ]}
                      />
                    ),
                  },
                ]}
              />
            )}
            {!preview?.executable && (
              <Alert
                style={{ marginTop: 12 }}
                type="warning"
                title="当前范围暂无可执行记录，请处理问题或调整范围。"
                description={
                  !configured &&
                  preview?.stages?.some((s: Row) =>
                    [2, 3, 5, 6].includes(s.stageId),
                  )
                    ? "机构、用户和关系需要先设置迁入位置。"
                    : "请查看待处理原因，处理后重新预检。"
                }
                action={
                  !configured &&
                  preview?.stages?.some((s: Row) =>
                    [2, 3, 5, 6].includes(s.stageId),
                  ) ? (
                    <Button
                      onClick={() => {
                        setPreview(null);
                        openSetup();
                      }}
                    >
                      设置迁入位置
                    </Button>
                  ) : undefined
                }
              />
            )}
          </>
        )}
      </Modal>
      <InitialPreparationDialog React={React} antd={antd} mode={preparationMode} api={api} scope={scopeMeta()} close={() => setPreparationMode(null)} running={running} saved={async () => { setNotice("初始关系规则或选择已保存，正在重新预检；正式迁移尚未启动。"); await refresh(); }} />
      <RulesDialog
        React={React}
        antd={antd}
        groups={ruleGroups || []}
        open={!!ruleGroups}
        close={() => setRuleGroups(null)}
        scope={scopeMeta()}
        api={api}
        reload={async () => {
          setNotice("规则已保存，后台正在统一重新预检；尚未迁移正式数据。");
          await refresh();
        }}
      />
      <Drawer
        title={detail?.data?.label || "字段详情"}
        open={!!detail}
        onClose={() => setDetail(null)}
        width="min(1100px,96vw)"
      >
        {detail && (
          <>
            <Space wrap>
              <Tag color={COLORS[detail.data.action]}>
                {ACTIONS[detail.data.action] || STATES[detail.state]}
              </Tag>
              <Text type="secondary">
                {REASONS[detail.data.problem] ||
                  detail.data.failureReason ||
                  detail.data.reason ||
                  ""}
              </Text>
            </Space>
            {!detail.actual && detail.data.preparation && <Alert style={{ marginTop: 12 }} showIcon type={detail.data.action === "SKIP" ? "warning" : "info"} title={preparationLabel(detail.data) || "前置条件已就绪"} description={(detail.data.dependencyBlockers || []).map((d: Row) => `${d.label || "前置对象"}：${REASONS[d.reason] || d.reason}`).join("；")} action={detail.data.action === "SKIP" && <Button onClick={() => { const next = detail.data.preparation.next; setDetail(null); void handlePreparation(next); }}>处理此问题</Button>} />}
            <Table
              style={{ marginTop: 16 }}
              size="small"
              rowKey="field"
              pagination={false}
              dataSource={Array.from(
                new Set(
                  Object.keys(
                    detail.data.source || detail.data.before || {},
                  ).concat(
                    Object.keys(
                      detail.data.expectedAfter || detail.data.after || {},
                    ),
                  ),
                ),
              )
                .filter((k) => !k.startsWith("_"))
                .map((field) => ({ field }))}
              columns={
                detail.actual
                  ? [
                      {
                        title: "字段",
                        render: (_, r: Row) => FIELDS[r.field] || r.field,
                      },
                      {
                        title: "执行前",
                        render: (_, r: Row) =>
                          text(detail.data.before?.[r.field]),
                      },
                      {
                        title: "实际提交后",
                        render: (_, r: Row) =>
                          detail.state === "SUCCESS"
                            ? text(detail.data.after?.[r.field])
                            : "未提交；保持执行前状态",
                      },
                    ]
                  : [
                      {
                        title: "字段",
                        render: (_, r: Row) => FIELDS[r.field] || r.field,
                      },
                      {
                        title: "旧系统",
                        render: (_, r: Row) =>
                          text(detail.data.source?.[r.field]),
                      },
                      {
                        title: "目标当前",
                        render: (_, r: Row) =>
                          text(detail.data.target?.[r.field]),
                      },
                      {
                        title: "预计迁移后",
                        render: (_, r: Row) => (
                          <span
                            style={{
                              color: valuesEqual(
                                detail.data.target?.[r.field],
                                detail.data.expectedAfter?.[r.field],
                              )
                                ? undefined
                                : "#1677ff",
                            }}
                          >
                            {detail.data.action === "SKIP"
                              ? "暂不写入"
                              : text(detail.data.expectedAfter?.[r.field])}
                          </span>
                        ),
                      },
                    ]
              }
            />
            <Collapse
              style={{ marginTop: 16 }}
              items={[
                {
                  key: "keys",
                  label: "编码映射与扩展信息",
                  children: (
                    <pre
                      style={{ whiteSpace: "pre-wrap", wordBreak: "break-all" }}
                    >
                      {JSON.stringify(
                        {
                          sourceKey: detail.data.sourceKey,
                          targetKey: detail.data.targetKey,
                          extra: detail.data.extra,
                          dependencies: detail.data.dependencies,
                        },
                        null,
                        2,
                      )}
                    </pre>
                  ),
                },
              ]}
            />
          </>
        )}
      </Drawer>
    </main>
  );
}
