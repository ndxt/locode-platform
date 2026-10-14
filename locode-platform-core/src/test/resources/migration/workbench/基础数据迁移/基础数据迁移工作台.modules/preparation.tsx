import { Row, REASONS, STAGES, text } from "./shared";

export const PREPARATION_ACTIONS: Row = {
  INITIAL_RULE: "确认初始关系规则",
  INITIAL_RELATION: "选择初始关系",
  ROOT: "设置机构迁入位置",
  DETAIL: "查看并处理问题",
  RECOMPARE: "重新预检",
  VIEW_EXCLUDED: "查看排除原因",
};

export function preparationLabel(data: Row): string {
  if (data.action !== "SKIP") return "";
  const next = data.preparation?.next || {};
  const reason =
    next.reason ||
    data.preparation?.reason ||
    data.scopeBlockReason ||
    data.problem;
  if (data.problem === "DEPENDENCY" && next.objectType === "USER") {
    return `等待用户建立：${REASONS[reason] || "用户尚不可迁移"}`;
  }
  return REASONS[reason] || "前置条件未满足，请查看原因";
}

export default function PreparationCard({
  React,
  antd,
  value,
  onAction,
  disabled,
  compact = false,
}: any) {
  const {
    Card,
    Space,
    Typography,
    Button,
    Tag,
    Row: Grid,
    Col,
    Statistic,
    Collapse,
    Alert,
    Table,
  } = antd;
  if (!value) return null;
  const groups: Row[] = value.items || [];
  const renderGroup = (group: Row, index: number) => (
    <div
      key={`${group.reason}:${group.stageId}:${index}`}
      style={{
        padding: "10px 0",
        borderBottom: "1px solid #f0f0f0",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 16,
      }}
    >
      <div>
        <Space wrap>
          <Tag
            color={
              group.status === "EXCLUDED"
                ? "default"
                : group.status === "NEEDS_CONFIRMATION"
                  ? "gold"
                  : "red"
            }
          >
            {group.count} 条
          </Tag>
          <Typography.Text strong>
            {REASONS[group.reason] || group.reason}
          </Typography.Text>
        </Space>
        <div>
          <Typography.Text type="secondary">
            {STAGES[group.stageId]}
            {group.samples?.length
              ? ` · ${group.samples
                  .map((s: Row) => s.label)
                  .filter(Boolean)
                  .join("、")}`
              : ""}
          </Typography.Text>
        </div>
      </div>
      <Button
        disabled={disabled}
        onClick={() =>
          onAction({
            ...group.samples?.[0],
            action: group.action,
            reason: group.reason,
            stageId: group.stageId,
          })
        }
      >
        {PREPARATION_ACTIONS[group.action] || "查看问题"}
      </Button>
    </div>
  );
  return (
    <Card
      size="small"
      title="迁移准备"
      extra={
        <Typography.Text type="secondary">
          按当前完整范围统计，与分页无关
        </Typography.Text>
      }
    >
      <Grid gutter={[12, 12]}>
        {[
          ["已就绪", value.ready],
          ["需要确认", value.needsConfirmation],
          ["本次自动补齐", value.autoIncludeCount],
          ["异常阻塞", value.blocked],
        ].map(([title, count]) => (
          <Col xs={12} md={6} key={String(title)}>
            <Statistic
              title={title}
              value={count || 0}
              styles={{ content: { fontSize: compact ? 20 : 24 } }}
            />
          </Col>
        ))}
      </Grid>
      {value.autoIncludeCount > 0 && (
        <Alert
          style={{ marginTop: 12 }}
          type="info"
          showIcon
          title={`本次将先补齐 ${value.autoIncludeCount} 条必要前置，再迁移所选数据`}
          description="岗位、职务、字典目录及机构依赖按顺序执行；无需逐个目录手动准备。"
        />
      )}
      {groups.slice(0, 3).map(renderGroup)}
      {groups.length > 3 && (
        <Collapse
          ghost
          items={[
            {
              key: "more",
              label: `查看其余 ${groups.length - 3} 组前置问题`,
              children: groups.slice(3).map(renderGroup),
            },
          ]}
        />
      )}
      {value.excluded > 0 && (
        <Typography.Text type="secondary">
          按停用、历史或忽略规则排除 {value.excluded} 条，另行列示。
        </Typography.Text>
      )}
      {value.autoIncludeCount > 0 && (
        <Collapse
          ghost
          items={[
            {
              key: "automatic",
              label: `查看自动补齐的 ${value.autoIncludeCount} 条数据`,
              children: (
                <Table
                  size="small"
                  rowKey="itemId"
                  dataSource={value.automatic || []}
                  pagination={{ pageSize: 8 }}
                  columns={[
                    {
                      title: "阶段",
                      render: (_: any, r: Row) => STAGES[r.stageId],
                    },
                    { title: "对象", dataIndex: "label" },
                    { title: "处理方式", render: () => "本次自动补齐" },
                  ]}
                />
              ),
            },
          ]}
        />
      )}
    </Card>
  );
}

export function InitialPreparationDialog({
  React,
  antd,
  mode,
  api,
  scope,
  close,
  saved,
  running,
}: any) {
  const { Modal, Alert, Spin, Space, Typography, Table, Button, Tag } = antd;
  const [loading, setLoading] = React.useState(false),
    [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState(""),
    [value, setValue] = React.useState(null as Row | null);
  const [selected, setSelected] = React.useState(null as string | null),
    [retry, setRetry] = React.useState(0);
  const epoch = React.useRef(0);
  const rules = mode?.action === "INITIAL_RULE";
  React.useEffect(() => {
    const version = ++epoch.current;
    setValue(null);
    setSelected(null);
    setError("");
    if (!mode) return;
    setLoading(true);
    (async () => {
      try {
        const result = rules
          ? await api("rulesPreview", { ...scope, initialRelationRule: true })
          : await api("detail", { itemId: mode.itemId }, "GET");
        if (epoch.current === version) {
          setValue(result);
          if (!rules) setSelected(result.data?.initialRelationKey || null);
        }
      } catch (e: any) {
        if (epoch.current === version)
          setError(e.message || "读取准备信息失败");
      } finally {
        if (epoch.current === version) setLoading(false);
      }
    })();
    return () => {
      epoch.current++;
    };
  }, [
    mode?.action,
    mode?.itemId,
    scope.comparisonId,
    scope.comparisonVersion,
    scope.includeInactive,
    retry,
  ]);
  async function save() {
    if (!value || saving || running) return;
    setSaving(true);
    setError("");
    try {
      if (rules)
        await api("rulesSave", {
          ...scope,
          initialRelationRule: true,
          receipt: value.receipt,
        });
      else
        await api("decide", {
          decisionType: "INITIAL_RELATION",
          itemId: value.id,
          version: value.version,
          initialRelationKey: selected,
        });
      await saved();
      close();
    } catch (e: any) {
      setError(e.message || "保存失败，请重新读取并确认");
    } finally {
      setSaving(false);
    }
  }
  return (
    <Modal
      title={
        rules
          ? "确认用户初始机构关系规则"
          : `选择初始机构岗位关系：${value?.data?.label || ""}`
      }
      open={!!mode}
      onCancel={() => {
        if (!saving) close();
      }}
      onOk={save}
      okText="保存并重新预检"
      confirmLoading={saving}
      okButtonProps={{
        disabled:
          loading ||
          !!error ||
          !value ||
          running ||
          (!rules &&
            !(value?.data?.initialRelationOptions || []).some(
              (r: Row) => r.key === selected && r.available,
            )),
      }}
      width={900}
    >
      {error && (
        <Alert
          style={{ marginBottom: 12 }}
          type="error"
          showIcon
          title="准备信息尚未确认"
          description={error}
          action={
            <Button onClick={() => setRetry((v: number) => v + 1)}>
              重新读取
            </Button>
          }
        />
      )}
      {loading ? (
        <Space style={{ padding: 24 }}>
          <Spin />
          <Typography.Text>
            {rules
              ? "正在模拟规则效果，不写入正式数据…"
              : "正在读取候选关系及依赖…"}
          </Typography.Text>
        </Space>
      ) : (
        value && (
          <>
            <Alert
              type="info"
              showIcon
              title={
                rules
                  ? "优先唯一主关系；没有主关系时，使用唯一可落地关系"
                  : "用户与所选的一条关系一起建立，其余关系以后补齐"
              }
              description={
                rules
                  ? "不会因为主关系的机构或岗位有问题而改选兼职；多主部门、多主岗位和多候选仍需明确选择。保存只更新规则并重新预检。"
                  : "选择不会改变账号编码或把其他主关系改成兼职。灰色候选的前置存在异常，需先处理；可新增的前置会自动加入迁移。"
              }
            />
            {rules && (value.byStage || []).filter((r: Row) => r.stageId === 3).flatMap((r: Row) => r.preparation?.items || []).filter((g: Row) => g.status !== "EXCLUDED").map((g: Row, i: number) => <Alert key={i} style={{ marginTop: 12 }} type="warning" showIcon title={`仍需处理 ${g.count} 个用户：${REASONS[g.reason] || g.reason}`} description={(g.samples || []).map((s: Row) => s.label).join("、")} />)}
            {rules ? (
              <Table
                style={{ marginTop: 16 }}
                size="small"
                pagination={false}
                rowKey="stageId"
                dataSource={(value.byStage || []).filter((r: Row) =>
                  [3, 5, 6].includes(r.stageId),
                )}
                columns={[
                  {
                    title: "对象",
                    render: (_: any, r: Row) => STAGES[r.stageId],
                  },
                  {
                    title: "处理前待处理",
                    render: (_: any, r: Row) => r.before.issues,
                  },
                  {
                    title: "预计仍待处理",
                    render: (_: any, r: Row) => r.after.issues,
                  },
                  { title: "解除阻塞", dataIndex: "resolved" },
                  {
                    title: "预计新增",
                    render: (_: any, r: Row) => r.after.actions.CREATE,
                  },
                  { title: "新暴露问题", dataIndex: "newIssues" },
                ]}
              />
            ) : (
              <Table
                style={{ marginTop: 16 }}
                size="small"
                pagination={{ pageSize: 10 }}
                rowKey="key"
                dataSource={value.data?.initialRelationOptions || []}
                rowSelection={{
                  type: "radio",
                  selectedRowKeys: selected ? [selected] : [],
                  onChange: (keys: any[]) => setSelected(String(keys[0])),
                  getCheckboxProps: (r: Row) => ({ disabled: !r.available }),
                }}
                columns={[
                  {
                    title: "机构",
                    render: (_: any, r: Row) =>
                      text(r.source?.unitCode || r.extra?.unitcode),
                  },
                  {
                    title: "岗位 / 职务",
                    render: (_: any, r: Row) =>
                      `${text(r.source?.userStation)} / ${text(r.source?.userRank)}`,
                  },
                  {
                    title: "关系",
                    render: (_: any, r: Row) =>
                      r.extra?.isprimary === "T" ? "主关系" : "兼职",
                  },
                  {
                    title: "前置情况",
                    render: (_: any, r: Row) => (
                      <Space orientation="vertical" size={2}>
                        <Tag color={r.available ? "green" : "orange"}>
                          {r.available
                            ? r.dependencies.some(
                                (d: Row) => d.status === "AUTO_INCLUDED",
                              )
                              ? "前置可自动补齐"
                              : "可选择"
                            : "前置异常"}
                        </Tag>
                        {r.dependencies
                          .filter(
                            (d: Row) =>
                              !["READY", "AUTO_INCLUDED"].includes(d.status),
                          )
                          .map((d: Row, i: number) => (
                            <Typography.Text key={i} type="secondary">
                              {d.label || "前置对象"}：
                              {REASONS[d.reason] || d.reason}
                            </Typography.Text>
                          ))}
                      </Space>
                    ),
                  },
                ]}
              />
            )}
          </>
        )
      )}
    </Modal>
  );
}
