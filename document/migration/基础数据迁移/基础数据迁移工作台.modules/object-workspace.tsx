import PreparationCard, { preparationLabel, PREPARATION_ACTIONS } from "./preparation";
import {
  Row,
  STAGES,
  ACTIONS,
  COLORS,
  REASONS,
  FIELDS,
  CATEGORIES,
  ValueLines,
  text,
  treeRows,
} from "./shared";
export default function ObjectWorkspace({
  React,
  antd,
  icons,
  stage,
  comparison,
  includeInactive,
  running,
  showProgress,
  api,
  preview,
  previewBusy,
  rootConfiguration,
  configureRoot,
  onPreparation,
  showDetail,
  showRules,
  refreshKey,
  jump,
  initialRole,
}: any) {
  const {
    Card,
    Row: Grid,
    Col,
    Space,
    Typography,
    Button,
    Input,
    Select,
    Segmented,
    Table,
    Tag,
    Alert,
    Empty,
    Spin,
    Statistic,
    Tree,
  } = antd;
  const { Text } = Typography;
  const { Search, Play, CheckSquare } = icons;
  const [workspace, setWorkspace] = React.useState(null as Row | null),
    [rows, setRows] = React.useState([] as Row[]),
    [total, setTotal] = React.useState(0),
    [page, setPage] = React.useState(1);
  const [filter, setFilter] = React.useState({} as Row),
    [selected, setSelected] = React.useState([] as string[]),
    [catalogSearch, setCatalogSearch] = React.useState(""),
    [loading, setLoading] = React.useState(false),
    [error, setError] = React.useState(""),
    [targetMode, setTargetMode] = React.useState("expected"),
    [treeMode, setTreeMode] = React.useState(false);
  const workspaceRef = React.useRef(null as HTMLDivElement | null);
  const [footerBounds, setFooterBounds] = React.useState({
    left: 16,
    width: 0,
  });
  React.useEffect(() => {
    const node = workspaceRef.current;
    if (!node) return;
    const update = () => {
      const rect = node.getBoundingClientRect();
      setFooterBounds({ left: rect.left, width: rect.width });
    };
    const observer = new ResizeObserver(update);
    observer.observe(node);
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    update();
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [comparison?.state, error]);
  const [reloadKey, setReloadKey] = React.useState(0);
  const epoch = React.useRef(0);
  const ready = comparison?.state === "READY";
  const rootLinks: Row = rootConfiguration?.configuration?.data?.roots || {};
  const placements: Row = rootConfiguration?.configuration?.data?.rootPlacements || {};
  const rootsConfigured = Object.keys(rootLinks).length > 0 || Object.keys(placements).length > 0;
  const rootNames = Object.entries({ ...rootLinks, ...Object.fromEntries(Object.entries(placements).map(([key, value]) => [key, value.mode === "ROOT" ? "根节点（无父机构）" : value.parentUnit])) })
    .map(
      ([old, target]) =>
        `${(rootConfiguration?.sourceUnits?.rows || []).find((u: Row) => u.unitcode === old)?.unitname || old} → ${rootConfiguration?.targetUnits?.[String(target)]?.unitName || target}`,
    )
    .join("；");
  const scope = Object.keys(filter).length
    ? { kind: "FILTER", stageId: stage, filter }
    : { kind: "STAGE", stageId: stage };
  const scopeKey = JSON.stringify(scope);
  const setRange = (value: Row) => {
    setFilter(value);
    setPage(1);
    setSelected([]);
  };
  React.useEffect(() => {
    setFilter(stage === 6 && initialRole ? { roleKey: initialRole } : {});
    setSelected([]);
    setRows([]);
    setPage(1);
    setWorkspace(null);
    setCatalogSearch("");
    setTreeMode(false);
  }, [stage, initialRole]);
  React.useEffect(() => { setSelected([]); }, [comparison?.id, comparison?.version]);
  React.useEffect(() => {
    if (!comparison || !ready) return;
    const version = ++epoch.current;
    setLoading(true);
    setError("");
    (async () => {
      try {
        const common = {
          comparisonId: comparison.id,
          comparisonVersion: comparison.version,
          includeInactive,
        };
        const [work, data] = await Promise.all([
          api("workspace", { ...common, stageId: stage, filter }),
          api("effects", {
            ...common,
            scope,
            pageNo: page,
            pageSize: treeMode ? 200 : 20,
          }),
        ]);
        let loaded = data.objList || [];
        if (treeMode) {
          for (
            let p = 2;
            p <= Math.ceil((data.pageDesc?.totalRows || 0) / 200);
            p++
          ) {
            if (version !== epoch.current) return;
            const chunk = await api("effects", {
              ...common,
              scope,
              pageNo: p,
              pageSize: 200,
            });
            loaded = loaded.concat(chunk.objList || []);
          }
        }
        if (version !== epoch.current) return;
        setWorkspace(work);
        setRows(loaded);
        setTotal(data.pageDesc?.totalRows || 0);
      } catch (e: any) {
        if (version === epoch.current) setError(e.message);
      } finally {
        if (version === epoch.current) setLoading(false);
      }
    })();
    return () => {
      epoch.current++;
    };
  }, [
    stage,
    comparison?.id,
    comparison?.version,
    includeInactive,
    scopeKey,
    page,
    treeMode,
    refreshKey,
    reloadKey,
  ]);
  const summary = workspace?.rangeSummary || {},
    actions = summary.actions || {};
  const collection = workspace?.collections?.find((c: Row) =>
    stage === 1
      ? filter.catalogKeys?.includes(c.key)
      : c.key === (stage === 5 ? filter.userKey : filter.roleKey),
  );
  const collections = (workspace?.collections || []).filter(
    (c: Row) =>
      (!filter.category || c.category === filter.category) &&
      (!catalogSearch ||
        `${c.name} ${c.code}`
          .toLowerCase()
          .includes(catalogSearch.toLowerCase())),
  );
  const rangeName =
    collection?.name ||
    (filter.unitRoot
      ? (workspace?.units || []).find(
          (r: Row) => r.data.unitKey === filter.unitRoot,
        )?.data.label || filter.unitRoot
      : filter.category
        ? CATEGORIES.find((c) => c.value === filter.category)?.label
        : Object.keys(filter).length
          ? "当前筛选结果"
          : STAGES[stage]);
  const fields: Record<number, string[]> = {
    1: ["catalogName", "catalogType", "dataValue", "dataStatus", "parentCode"],
    3: ["loginName", "userName", "userStatus", "initialRelations"],
    4: ["roleName", "roleDesc", "memberCount"],
    5: ["unitCode", "userStation", "userRank", "isPrimary"],
    6: ["userCode", "roleCode", "changeDesc"],
  };
  const columns = [
    {
      title:
        stage === 1
          ? "目录 / 字典项"
          : stage === 3
            ? "账号"
            : stage === 4
              ? "角色"
              : "关联对象",
      width: 180,
      render: (_: any, r: Row) => (
        <div>
          <Text strong>{r.data.label}</Text>
          <div>
            <Text type="secondary" style={{ fontSize: 11 }}>
              {r.data.identityLabel}
            </Text>
            {r.data.entityKind === "CATALOG" && (
              <Tag style={{ marginLeft: 4 }}>目录</Tag>
            )}
          </div>
        </div>
      ),
    },
    {
      title: "旧系统",
      width: 220,
      render: (_: any, r: Row) => (
        <ValueLines
          React={React}
          antd={antd}
          value={r.data.sourceDisplay}
          fields={fields[stage]}
        />
      ),
    },
    {
      title: "目标当前",
      width: 220,
      render: (_: any, r: Row) => (
        <ValueLines
          React={React}
          antd={antd}
          value={r.data.targetDisplay}
          other={r.data.expectedDisplay}
          fields={fields[stage]}
        />
      ),
    },
    {
      title: "预计迁移后",
      width: 220,
      render: (_: any, r: Row) =>
        r.data.action === "SKIP" ? (
          <Text type="secondary">
            {r.data.target ? "保持当前值" : "暂不创建"}
            <div style={{ fontSize: 12 }}>
              {preparationLabel(r.data)}
            </div>
          </Text>
        ) : (
          <ValueLines
            React={React}
            antd={antd}
            value={r.data.expectedDisplay}
            other={r.data.targetDisplay}
            fields={fields[stage]}
          />
        ),
    },
    {
      title: "动作",
      width: 125,
      render: (_: any, r: Row) => (
        <Space orientation="vertical" size={2}>
          <Tag color={COLORS[r.data.action]}>
            {r.data.createdWithUser && r.data.action !== "SKIP"
              ? "随用户创建，本阶段不重复写入"
              : r.data.action === "SKIP" ? preparationLabel(r.data) : ACTIONS[r.data.action]}
          </Tag>
          {r.data.action === "SKIP" && r.data.preparation?.next && <Button size="small" type="link" disabled={running} onClick={() => onPreparation(r.data.preparation.next)}>{PREPARATION_ACTIONS[r.data.preparation.next.action] || "处理前置"}</Button>}
          <Button size="small" type="link" onClick={() => showDetail(r)}>
            字段详情
          </Button>
          {stage === 4 && (
            <Button
              size="small"
              type="link"
              onClick={() => jump(6, r.data.roleKey)}
            >
              查看成员
            </Button>
          )}
        </Space>
      ),
    },
  ];
  const directoryOverview = stage === 1 && !collection;
  const directoryColumns = [
    {
      title: "字典目录",
      render: (_: any, c: Row) => (
        <div>
          <Button
            type="link"
            style={{ padding: 0 }}
            onClick={() => {
              setRange({ ...filter, catalogKeys: [c.key] });
              setTreeMode(Boolean(c.tree));
            }}
          >
            {c.name}
          </Button>
          <div>
            <Text type="secondary">{c.code}</Text>
          </div>
        </div>
      ),
    },
    { title: "来源明细", render: (_: any, c: Row) => c.summary.sourceItems },
    { title: "目标当前", render: (_: any, c: Row) => c.summary.target },
    {
      title: "预计迁移后",
      render: (_: any, c: Row) => c.summary.expectedTarget,
    },
    {
      title: "计划",
      render: (_: any, c: Row) => (
        <Space wrap>
          <Tag color="green">新增 {c.summary.actions.CREATE}</Tag>
          <Tag color="blue">更新 {c.summary.actions.UPDATE}</Tag>
          <Tag>
            保留 / 不变{" "}
            {c.summary.actions.PRESERVE + c.summary.actions.UNCHANGED}
          </Tag>
          {c.summary.issues > 0 && (
            <Tag color="orange">待处理 {c.summary.issues}</Tag>
          )}
        </Space>
      ),
    },
    {
      title: "操作",
      render: (_: any, c: Row) => (
        <Button
          disabled={running}
          onClick={() =>
            preview(
              { kind: "FILTER", stageId: 1, filter: { catalogKeys: [c.key] } },
              c.name,
            )
          }
        >
          迁移此目录
        </Button>
      ),
    },
  ];
  const selection = {
    selectedRowKeys: selected,
    preserveSelectedRowKeys: true,
    onChange: (keys: any[]) => setSelected(keys.map(String)),
    getCheckboxProps: (r: Row) => ({
      disabled:
        !["CREATE", "UPDATE", "UNCHANGED", "PRESERVE"].includes(
          r.data.action,
        ) || r.state === "TARGET_ONLY",
    }),
  };
  let shown = rows;
  if (treeMode && stage === 1) {
    const nodes = new Map<string, Row>();
    const roots: Row[] = [];
    rows.forEach((r: Row) =>
      nodes.set(
        (r.data.entityKind === "CATALOG" ? "catalog:" : "item:") +
          r.data.identityLabel,
        { ...r, children: [] },
      ),
    );
    nodes.forEach((r: Row, key: string) => {
      const p = nodes.get("item:" + r.data.sourceParentKey);
      let cursor = p;
      const visited = new Set([key]);
      let cycle = false;
      while (cursor) {
        const code =
          (cursor.data.entityKind === "CATALOG" ? "catalog:" : "item:") +
          cursor.data.identityLabel;
        if (visited.has(code)) {
          cycle = true;
          break;
        }
        visited.add(code);
        cursor = nodes.get("item:" + cursor.data.sourceParentKey);
      }
      if (p && !cycle) p.children.push(r);
      else roots.push(r);
    });
    nodes.forEach((r: Row) => {
      if (!r.children.length) delete r.children;
    });
    shown = roots;
  }
  const nodesFor = (mode: string) =>
    treeRows(
      (workspace?.units || []).filter((r: Row) =>
        mode === "source"
          ? !!r.data.source
          : mode === "current"
            ? !!r.data.target
            : !!r.data.expectedAfter,
      ),
      mode,
    ).map(function map(r: Row): Row {
      const d = r.data;
      const value =
        mode === "source"
          ? d.source
          : mode === "current"
            ? d.target
            : d.expectedAfter;
      return {
        key: r.id,
        title: (
          <Space>
            <span>{value?.unitName || d.label}</span>
            <Tag color={COLORS[d.action]}>{ACTIONS[d.action]}</Tag>
            {mode !== "source" &&
              d.source?.parentUnit !== value?.parentUnit &&
              d.action === "UPDATE" && <Text type="warning">父级变化</Text>}
            {mode === "source" &&
              !(workspace?.units || []).some(
                (u: Row) =>
                  u.data.sourceKey === d.sourceParentKey &&
                  u.data.sourceKey !== d.sourceKey,
              ) && (
                <Button
                  size="small"
                  type="link"
                  disabled={running}
                  onClick={(e: any) => {
                    e.stopPropagation();
                    configureRoot(d.sourceKey);
                  }}
                >
                  设置迁入位置
                </Button>
              )}
            <Button
              size="small"
              type="link"
              onClick={(e: any) => {
                e.stopPropagation();
                showDetail(r);
              }}
            >
              详情
            </Button>
          </Space>
        ),
        children: r.children?.map(map),
      };
    });
  if (!ready)
    return (
      <Alert
        showIcon
        type="info"
        title="请先完成全局预检"
        description="规则或来源发生变化后，需要重新预检才能浏览最新的迁移范围。"
      />
    );
  if (error)
    return (
      <Alert
        showIcon
        type="error"
        title="工作区读取失败"
        description={error}
        action={
          <Button
            onClick={() => {
              setError("");
              setReloadKey((v: number) => v + 1);
            }}
          >
            重新读取
          </Button>
        }
      />
    );
  return (
    <div ref={workspaceRef} style={{ paddingBottom: 88 }}>
      <Space orientation="vertical" size={14} style={{ width: "100%" }}>
        {error && (
          <Alert
            showIcon
            type="error"
            title="读取工作区失败"
            description={error}
          />
        )}
        <PreparationCard React={React} antd={antd} value={workspace?.preparation} onAction={onPreparation} disabled={running || loading} />
        {stage === 3 && <Alert showIcon type="info" title="用户与初始机构岗位关系一起建立" description="所需岗位、职务和机构可以随本次迁移自动补齐；业务角色不是本阶段的前置。" action={<Button disabled={running || loading} onClick={() => onPreparation({ action: "INITIAL_RULE" })}>查看与确认初始关系规则</Button>} />}
        <Spin spinning={loading}>
          {workspace && (
            <Grid gutter={[12, 12]}>
              {[
                ["来源", summary.source],
                ["目标当前", summary.target],
                ["预计新增", actions.CREATE],
                ["预计更新", actions.UPDATE],
                [
                  "保留 / 不变",
                  (actions.PRESERVE || 0) + (actions.UNCHANGED || 0),
                ],
                ["待处理", summary.issues],
              ].map(([label, value]) => (
                <Col xs={12} md={4} key={String(label)}>
                  <Card
                    variant="borderless"
                    styles={{ body: { padding: "12px 16px" } }}
                  >
                    <Statistic
                      title={label}
                      value={Number(value || 0)}
                      styles={{ content: { fontSize: 23 } }}
                    />
                    {stage === 1 && label === "待处理" && (
                      <Text type="secondary">
                        目录 {summary.catalogIssues || 0} · 明细{" "}
                        {summary.itemIssues || 0}
                      </Text>
                    )}
                  </Card>
                </Col>
              ))}
            </Grid>
          )}
          {stage === 1 && (
            <Space wrap style={{ margin: "14px 0" }}>
              <Segmented
                options={CATEGORIES}
                value={filter.category || "ALL"}
                onChange={(v: string) => {
                  setRange(v === "ALL" ? {} : { category: v });
                  setTreeMode(false);
                }}
              />
              <Text type="secondary">
                来源 {summary.sourceCatalogs || 0} 个目录 /{" "}
                {summary.sourceItems || 0} 条明细
              </Text>
            </Space>
          )}
          <Grid gutter={[14, 14]} style={{ marginTop: 14 }}>
            {[1, 5, 6].includes(stage) && (
              <Col xs={24} xl={5}>
                <Card
                  variant="borderless"
                  title={
                    stage === 1
                      ? "字典目录"
                      : stage === 5
                        ? "按用户分组"
                        : "按角色分组"
                  }
                  styles={{ body: { padding: 12 } }}
                >
                  <Input
                    allowClear
                    prefix={<Search size={14} />}
                    placeholder={
                      stage === 1 ? "搜索目录名称或编码" : "搜索分组"
                    }
                    value={catalogSearch}
                    onChange={(e: any) => setCatalogSearch(e.target.value)}
                  />
                  <div
                    style={{ maxHeight: 590, overflowY: "auto", marginTop: 10 }}
                  >
                    <Button
                      block
                      type={!collection ? "primary" : "default"}
                      onClick={() => {
                        setRange(
                          filter.category ? { category: filter.category } : {},
                        );
                        setTreeMode(false);
                      }}
                    >
                      全部{stage === 1 ? "目录" : "分组"}
                    </Button>
                    {collections.map((c: Row) => (
                      <button
                        key={c.key}
                        onClick={() => {
                          setRange({
                            ...(filter.category
                              ? { category: filter.category }
                              : {}),
                            ...(stage === 1
                              ? { catalogKeys: [c.key] }
                              : stage === 5
                                ? { userKey: c.key }
                                : { roleKey: c.key }),
                          });
                          setTreeMode(Boolean(stage === 1 && c.tree));
                        }}
                        style={{
                          width: "100%",
                          textAlign: "left",
                          border:
                            "1px solid " +
                            (collection?.key === c.key ? "#91caff" : "#edf0f5"),
                          borderRadius: 8,
                          background:
                            collection?.key === c.key ? "#e6f4ff" : "white",
                          padding: 12,
                          marginTop: 8,
                          cursor: "pointer",
                        }}
                      >
                        <div style={{ fontWeight: 600 }}>{c.name}</div>
                        <div
                          style={{
                            fontSize: 11,
                            color: "#8c8c8c",
                            margin: "3px 0",
                          }}
                        >
                          {c.code}
                        </div>
                        <Space wrap size={4}>
                          <Tag color="green">+{c.summary.actions.CREATE}</Tag>
                          {c.summary.actions.UPDATE > 0 && (
                            <Tag color="blue">
                              更新 {c.summary.actions.UPDATE}
                            </Tag>
                          )}
                          {c.summary.issues > 0 && (
                            <Tag color="orange">待处理 {c.summary.issues}</Tag>
                          )}
                          <Text type="secondary" style={{ fontSize: 11 }}>
                            {c.summary.source} 条
                          </Text>
                        </Space>
                      </button>
                    ))}
                    {!collections.length && (
                      <Empty
                        image={Empty.PRESENTED_IMAGE_SIMPLE}
                        description="没有匹配的分组"
                      />
                    )}
                  </div>
                </Card>
              </Col>
            )}
            <Col xs={24} xl={[1, 5, 6].includes(stage) ? 19 : 24}>
              <Card
                variant="borderless"
                title={
                  <Space wrap>
                    <span>{rangeName}</span>
                    {workspace && (
                      <Text type="secondary" style={{ fontSize: 12 }}>
                        目标 {summary.target || 0} → 预计{" "}
                        {summary.expectedTarget || 0}
                      </Text>
                    )}
                  </Space>
                }
                extra={
                  <Button
                    disabled={!workspace?.groups?.length || running}
                    onClick={() => showRules(workspace.groups)}
                  >
                    批量处理建议 {workspace?.groups?.length || 0} 组
                  </Button>
                }
                styles={{ body: { padding: 14 } }}
              >
                <Space wrap style={{ marginBottom: 14 }}>
                  <Input.Search
                    allowClear
                    placeholder="搜索名称、账号或编码"
                    style={{ width: 235 }}
                    onSearch={(q: string) => {
                      const next = { ...filter };
                      q ? (next.query = q) : delete next.query;
                      setRange(next);
                    }}
                  />
                  <Segmented
                    value={
                      filter.changesOnly
                        ? "changes"
                        : filter.issuesOnly
                          ? "issues"
                          : "all"
                    }
                    options={[
                      { value: "all", label: "全部" },
                      { value: "changes", label: "仅看变化" },
                      { value: "issues", label: "待处理" },
                    ]}
                    onChange={(v: string) => {
                      const next = { ...filter };
                      delete next.changesOnly;
                      delete next.issuesOnly;
                      if (v === "changes") next.changesOnly = true;
                      if (v === "issues") next.issuesOnly = true;
                      setRange(next);
                    }}
                  />
                  {stage === 3 && (
                    <Select
                      allowClear
                      showSearch
                      optionFilterProp="label"
                      placeholder="按机构及下级筛选"
                      style={{ width: 210 }}
                      value={filter.unitRoot}
                      options={(workspace?.units || [])
                        .filter((r: Row) => r.data.sourceKey)
                        .map((r: Row) => ({
                          value: r.data.sourceKey,
                          label: r.data.label,
                        }))}
                      onChange={(v: string) => {
                        const next = { ...filter };
                        v ? (next.unitRoot = v) : delete next.unitRoot;
                        setRange(next);
                      }}
                    />
                  )}
                  {stage === 1 && collection?.tree && (
                    <Segmented
                      value={treeMode ? "tree" : "list"}
                      options={[
                        { value: "tree", label: "层级视图" },
                        { value: "list", label: "分页列表" },
                      ]}
                      onChange={(v: string) => {
                        setTreeMode(v === "tree");
                        setPage(1);
                      }}
                    />
                  )}
                  {!!Object.keys(filter).length && (
                    <Button
                      type="link"
                      onClick={() => {
                        setRange({});
                        setTreeMode(false);
                      }}
                    >
                      清除范围
                    </Button>
                  )}
                </Space>
                {stage === 2 ? (
                  <>
                    <Alert
                      type={rootsConfigured ? "success" : "warning"}
                      showIcon
                      title={
                        rootsConfigured
                          ? `迁入位置：${rootNames}`
                          : "尚未设置迁入位置，机构暂不能迁移"
                      }
                      description="先设置迁入位置：可直接迁到根节点，或迁到已有机构下。旧根机构与下级按层级迁入；仅显式关联时复用已有机构。"
                      action={
                        <Button
                          disabled={running}
                          onClick={() => configureRoot()}
                        >
                          {rootsConfigured ? "查看 / 调整位置" : "设置迁入位置"}
                        </Button>
                      }
                      style={{ marginBottom: 12 }}
                    />
                    <Alert
                      type="info"
                      showIcon
                      title="勾选上级会联动全部下级，可取消部分节点；点击名称仅切换分支范围。必要前置会自动加入迁移预览。"
                    />
                    <Grid gutter={16} style={{ marginTop: 14 }}>
                      <Col span={12}>
                        <Text strong>旧系统机构树</Text>
                        <Tree
                          key={`source:${comparison.id}:${workspace?.units?.length || 0}`}
                          checkable
                          selectable
                          checkedKeys={selected}
                          onCheck={(keys: any) =>
                            setSelected(keys.checked || keys)
                          }
                          onSelect={(keys: any[]) => {
                            const row = workspace?.units.find(
                              (r: Row) => r.id === keys[0],
                            );
                            if (row) setRange({ unitRoot: row.data.unitKey });
                          }}
                          treeData={nodesFor("source")}
                          defaultExpandAll
                        />
                      </Col>
                      <Col span={12}>
                        <Segmented
                          value={targetMode}
                          options={[
                            { value: "current", label: "目标当前" },
                            { value: "expected", label: "预计迁移后" },
                          ]}
                          onChange={setTargetMode}
                        />
                        <Tree
                          key={`target:${comparison.id}:${targetMode}:${workspace?.units?.length || 0}`}
                          selectable={false}
                          treeData={nodesFor(targetMode)}
                          defaultExpandAll
                        />
                      </Col>
                    </Grid>
                  </>
                ) : directoryOverview ? (
                  <>
                    <Alert
                      showIcon
                      type="info"
                      title="先按目录查看整体效果；进入目录后可对照明细，也可以直接迁移整个目录或全部字典。"
                      style={{ marginBottom: 12 }}
                    />
                    <Table
                      rowKey="key"
                      size="small"
                      dataSource={
                        filter.query || filter.changesOnly || filter.issuesOnly
                          ? (workspace?.rangeCollections || []).filter(
                              (c: Row) =>
                                collections.some((v: Row) => v.key === c.key),
                            )
                          : collections
                      }
                      columns={directoryColumns}
                      scroll={{ x: 950 }}
                      pagination={{
                        pageSize: 15,
                        showSizeChanger: false,
                        showTotal: (n: number) => `共 ${n} 个目录`,
                      }}
                    />
                  </>
                ) : (
                  <Table
                    rowKey="id"
                    size="small"
                    dataSource={shown}
                    columns={columns}
                    rowSelection={selection}
                    scroll={{ x: 1060 }}
                    expandable={
                      treeMode ? { defaultExpandAllRows: false } : undefined
                    }
                    pagination={
                      treeMode
                        ? false
                        : {
                            current: page,
                            pageSize: 20,
                            total,
                            showSizeChanger: false,
                            showTotal: (n: number) =>
                              `共 ${n} 条；选择可跨页保留`,
                            onChange: setPage,
                          }
                    }
                  />
                )}
              </Card>
            </Col>
          </Grid>
        </Spin>
        <div
          style={{
            position: "fixed",
            bottom: 12,
            left: footerBounds.left,
            width: footerBounds.width || undefined,
            boxSizing: "border-box",
            zIndex: 50,
            padding: "12px 16px",
            border: "1px solid #dbe5ef",
            borderRadius: 10,
            background: "rgba(255,255,255,.98)",
            boxShadow: "0 -4px 18px rgba(0,0,0,.04)",
            display: "flex",
            justifyContent: "space-between",
            gap: 12,
            flexWrap: "wrap",
          }}
        >
          {running ? (
            <Space wrap>
              <Text strong>任务进行中或已暂停，进度及实际结果见任务卡</Text>
              <Button type="primary" onClick={showProgress}>
                查看进度 / 控制任务
              </Button>
            </Space>
          ) : (
            <>
              <div>
                <Text strong>当前范围：{rangeName}</Text>
                <div>
                  <Text type="secondary" style={{ fontSize: 12 }}>
                    {stage === 2 && !rootsConfigured ? "请先设置迁入位置 · " : ""}
                    已选 {selected.length} 条 · 确认页会列出自动加入的前置对象
                  </Text>
                </div>
              </div>
              <Space wrap>
                {stage === 2 && !rootsConfigured && (
                  <Button onClick={() => configureRoot()}>设置迁入位置</Button>
                )}
                <Button
                  loading={previewBusy}
                  icon={<CheckSquare size={15} />}
                  disabled={
                    !selected.length || running || loading || previewBusy
                  }
                  onClick={() =>
                    preview(
                      { kind: "ITEMS", itemIds: selected },
                      `所选 ${selected.length} 条`,
                    )
                  }
                >
                  迁移所选
                </Button>
                <Button
                  disabled={
                    !Object.keys(filter).length ||
                    running ||
                    loading ||
                    previewBusy ||
                    !rows.length
                  }
                  onClick={() => preview(scope, rangeName)}
                >
                  迁移
                  {collection
                    ? "当前" + (stage === 1 ? "目录" : "分组")
                    : stage === 2
                      ? "当前分支"
                      : "筛选结果"}
                </Button>
                <Button
                  type="primary"
                  icon={<Play size={15} />}
                  loading={previewBusy}
                  disabled={
                    running ||
                    loading ||
                    previewBusy ||
                    !workspace?.summary?.source
                  }
                  onClick={() =>
                    preview(
                      { kind: "STAGE", stageId: stage },
                      stage === 1
                        ? "全部字典（含岗位、职务、机构类别）"
                        : `全部${STAGES[stage]}`,
                    )
                  }
                >
                  {workspace?.stagePreparation?.executable === 0 && (workspace?.stagePreparation?.blocked || workspace?.stagePreparation?.needsConfirmation) ? "处理前置条件" : stage === 1 ? "一键迁移全部字典" : `预览迁移 ${workspace?.stagePreparation?.executable ?? workspace?.summary?.source ?? 0} 条` }
                </Button>
              </Space>
            </>
          )}
        </div>
      </Space>
    </div>
  );
}
