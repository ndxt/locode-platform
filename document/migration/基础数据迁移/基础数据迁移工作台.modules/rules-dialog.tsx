import { Row, REASONS, text } from "./shared";

export const DICTIONARY_PRESETS = [
  {
    value: "EMPTY_STATUS_T",
    title: "空标记默认可用",
    evidence: "null、空串、纯空白 → T；对同来源持续适用，目录与单条例外优先。",
  },
  {
    value: "KNOWN_TAGS_T",
    title: "保留业务标记，按可用迁入",
    evidence:
      "已核查的 7 条 F/N/1/S 使用目录规则转 T；原标记保留，D 删除标记默认排除。",
  },
  {
    value: "NATIVE_CATALOGS",
    title: "使用原生岗位、职务、机构类别",
    evidence: "确认已有原生对应目录，保留目标目录属性；明细同码异义继续检查。",
  },
  {
    value: "IDENTICAL_DUPLICATES",
    title: "折叠完全相同的来源记录",
    evidence:
      "projectname 与 iscompany 已核对；仅全部来源字段相同才去重，保留重复数量。",
  },
  {
    value: "JSDQ_ROOT",
    title: "修正扬州市根节点",
    evidence: "仅 jsdq / 321000 的父编码 321000 → 空；其下区县仍挂在扬州市。",
  },
  {
    value: "EQUIPMENT_ROOT",
    title: "还原办公资源根节点",
    evidence:
      "仅 equipment / equipment 的父编码 0 → 空；其余资源分类层级保留。",
  },
];

export default function RulesDialog({
  React,
  antd,
  groups,
  open,
  close,
  scope,
  api,
  reload,
}: any) {
  const {
    Modal,
    Table,
    Select,
    Button,
    Space,
    Alert,
    Typography,
    Checkbox,
    Tabs,
    Tag,
    Card,
    Statistic,
    Row: Grid,
    Col,
  } = antd;
  const [choices, setChoices] = React.useState({} as Record<string, string>),
    [presets, setPresets] = React.useState([] as string[]),
    [preview, setPreview] = React.useState(null as Row | null),
    [busy, setBusy] = React.useState(false),
    [error, setError] = React.useState("");
  const dictionary = groups.some((g: Row) =>
    ["DICTIONARY", "POSITION"].includes(g.objectType),
  );
  React.useEffect(() => {
    if (open) {
      setChoices({});
      setPresets([]);
      setPreview(null);
      setError("");
    }
  }, [open, scope.comparisonId]);
  const options = (g: Row) => {
    const list = [{ value: "IGNORE", label: "明确忽略本组" }];
    if (g.reason === "MATCH_REQUIRED")
      list.unshift({ value: "BIND_UNIQUE", label: "确认唯一候选绑定" });
    if (
      g.candidateDetails?.length === 1 &&
      g.candidateDetails[0].compatible &&
      g.summary?.sourceCatalogs === g.count
    )
      list.unshift({
        value: "BIND_KEEP_TARGET",
        label: "绑定候选并保留目标目录属性",
      });
    if (g.samples?.every((r: Row) => r.target))
      list.unshift(
        { value: "TARGET", label: "保留目标字段" },
        { value: "SOURCE", label: "采用源字段（保护规则仍生效）" },
      );
    if (g.reason === "DICTIONARY_STATUS_SEMANTICS")
      list.unshift(
        { value: "STATUS_T", label: "本目录此标记按可用处理" },
        { value: "STATUS_F", label: "本目录此标记按停用处理" },
      );
    if (
      [
        "PRIMARY_KEY_OCCUPIED",
        "INVALID_PRIMARY_KEY",
        "PRIMARY_KEY_EQUIVALENT",
      ].includes(g.reason) &&
      g.objectType !== "POSITION"
    )
      list.unshift({ value: "NEW_ID", label: "生成新编码并转换关系" });
    return list;
  };
  async function act(save: boolean) {
    setBusy(true);
    setError("");
    try {
      const decisions = Object.entries(choices)
        .filter(([, v]) => v)
        .map(([groupId, decision]) => ({ groupId, decision }));
      const result = await api(save ? "rulesSave" : "rulesPreview", {
        ...scope,
        decisions,
        presets,
        ...(save ? { receipt: preview?.receipt } : {}),
      });
      if (save) {
        close();
        await reload(result);
      } else setPreview(result);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  const pending = groups.filter((g: Row) => g.reason !== "DEPENDENCY");
  const dependencies = groups.filter((g: Row) => g.reason === "DEPENDENCY");
  const groupTable = (data: Row[], waiting = false) => (
    <Table
      size="small"
      rowKey="groupId"
      dataSource={data}
      scroll={{ y: 320 }}
      pagination={{ pageSize: 8, showTotal: (n: number) => `共 ${n} 组` }}
      expandable={{
        expandedRowRender: (g: Row) => (
          <Space orientation="vertical" style={{ width: "100%" }}>
            {g.candidateDetails?.length > 0 && (
              <Table
                size="small"
                pagination={false}
                rowKey="targetKey"
                dataSource={g.candidateDetails}
                columns={[
                  { title: "候选目录", dataIndex: "name" },
                  { title: "目标编码", dataIndex: "targetKey" },
                  {
                    title: "结构",
                    render: (_: any, c: Row) =>
                      `${c.catalogType === "T" ? "树形" : "列表"} · ${c.compatible ? "结构一致" : "结构不兼容"}`,
                  },
                  { title: "明细同码异义", dataIndex: "meaningConflicts" },
                ]}
              />
            )}
            {waiting && (
              <Typography.Text>
                前置对象：{(g.blockers || []).join("、") || "请查看记录依赖"}
                。处理后重新预检；本组不需要逐条选择规则。
              </Typography.Text>
            )}
            <Typography.Text type="secondary">
              样例编码：
              {(g.samples || []).map((r: Row) => text(r.sourceKey)).join("；")}
            </Typography.Text>
          </Space>
        ),
      }}
      columns={[
        {
          title: "目录 / 对象",
          render: (_: any, g: Row) => g.catalog || g.objectType,
        },
        {
          title: "问题",
          render: (_: any, g: Row) => REASONS[g.reason] || g.reason,
        },
        {
          title: "影响范围",
          render: (_: any, g: Row) =>
            g.summary
              ? `${g.summary.sourceCatalogs} 目录 / ${g.summary.sourceItems} 明细${g.summary.sourceCatalogs + g.summary.sourceItems === 0 ? ` · ${g.count} 条` : ""}`
              : `${g.count} 条`,
        },
        ...(waiting
          ? [
              {
                title: "等待前置",
                render: (_: any, g: Row) =>
                  (g.blockers || []).slice(0, 3).join("、"),
              },
            ]
          : [
              {
                title: "处理规则",
                width: 300,
                render: (_: any, g: Row) => (
                  <Select
                    disabled={busy}
                    allowClear
                    placeholder="暂不处理"
                    style={{ width: "100%" }}
                    value={choices[g.groupId]}
                    options={options(g)}
                    onChange={(v: string) => {
                      setChoices({ ...choices, [g.groupId]: v });
                      setPreview(null);
                    }}
                  />
                ),
              },
            ]),
      ]}
    />
  );
  return (
    <Modal
      title="字典与基础数据 · 批量处理建议"
      open={open}
      onCancel={close}
      width={1120}
      footer={
        <Space>
          <Button onClick={close}>关闭</Button>
          <Button
            disabled={
              busy || (!presets.length && !Object.values(choices).some(Boolean))
            }
            loading={busy && !preview}
            onClick={() => act(false)}
          >
            模拟处理效果
          </Button>
          {preview && (
            <Button type="primary" loading={busy} onClick={() => act(true)}>
              保存规则并重新预检
            </Button>
          )}
        </Space>
      }
    >
      <Alert
        showIcon
        type="info"
        title="先模拟规则效果，再统一保存；此操作不会迁移正式数据"
        description="有依据的字典规则作用于当前租户的同来源字典，覆盖当前目录筛选之外的数据；手选决议作用于整个问题组。保存后后台统一重新预检，正式迁移仍需单独启动。"
      />
      {error && <Alert style={{ marginTop: 12 }} type="error" title={error} />}
      <Tabs
        style={{ marginTop: 12 }}
        items={[
          ...(dictionary
            ? [
                {
                  key: "rules",
                  label: "① 已有依据的规则",
                  children: (
                    <Space orientation="vertical" style={{ width: "100%" }}>
                      <Button
                        disabled={busy}
                        onClick={() => {
                          setPresets(DICTIONARY_PRESETS.map((p) => p.value));
                          setPreview(null);
                        }}
                      >
                        选择全部有依据的建议
                      </Button>
                      {DICTIONARY_PRESETS.map((p) => (
                        <Card
                          key={p.value}
                          size="small"
                          style={{ width: "100%" }}
                        >
                          <Checkbox
                            disabled={busy}
                            checked={presets.includes(p.value)}
                            onChange={(e: any) => {
                              setPresets(
                                e.target.checked
                                  ? [...presets, p.value]
                                  : presets.filter(
                                      (v: string) => v !== p.value,
                                    ),
                              );
                              setPreview(null);
                            }}
                          >
                            <Typography.Text strong>{p.title}</Typography.Text>
                          </Checkbox>
                          <div style={{ paddingLeft: 24, marginTop: 6 }}>
                            <Typography.Text type="secondary">
                              {p.evidence}
                            </Typography.Text>
                          </div>
                        </Card>
                      ))}
                    </Space>
                  ),
                },
              ]
            : []),
          {
            key: "confirm",
            label: `② 确认对应与字段 (${pending.length} 组)`,
            children: groupTable(pending),
          },
          {
            key: "dependencies",
            label: `③ 等待前置 (${dependencies.length} 组)`,
            children: groupTable(dependencies, true),
          },
        ]}
      />
      {preview && (
        <Card size="small" title="只读模拟结果" style={{ marginTop: 16 }}>
          <Grid gutter={[12, 12]}>
            {[
              ["直接解除", preview.directResolved],
              ["联动解除", preview.dependencyResolved],
              ["新出现问题", preview.newIssues],
              ["仍有问题但原因改变", preview.changedReason],
            ].map(([label, value]) => (
              <Col span={6} key={String(label)}>
                <Statistic title={label} value={Number(value || 0)} />
              </Col>
            ))}
          </Grid>
          <Table
            size="small"
            pagination={false}
            rowKey="key"
            style={{ marginTop: 12 }}
            dataSource={[
              {
                key: "catalog",
                name: "目录待处理",
                before: preview.before.catalogIssues,
                after: preview.after.catalogIssues,
              },
              {
                key: "item",
                name: "明细待处理",
                before: preview.before.itemIssues,
                after: preview.after.itemIssues,
              },
              {
                key: "create",
                name: "预计新增",
                before: preview.before.actions.CREATE,
                after: preview.after.actions.CREATE,
              },
              {
                key: "update",
                name: "预计更新",
                before: preview.before.actions.UPDATE,
                after: preview.after.actions.UPDATE,
              },
              {
                key: "preserve",
                name: "保留 / 不变",
                before:
                  preview.before.actions.PRESERVE +
                  preview.before.actions.UNCHANGED,
                after:
                  preview.after.actions.PRESERVE +
                  preview.after.actions.UNCHANGED,
              },
            ]}
            columns={[
              { title: "统计", dataIndex: "name" },
              { title: "处理前", dataIndex: "before" },
              { title: "应用规则后预计", dataIndex: "after" },
            ]}
          />
          <Typography.Paragraph type="secondary" style={{ marginTop: 10 }}>
            本次直接影响 {preview.affected.sourceCatalogs} 条目录记录、
            {preview.affected.sourceItems} 条明细；仍待处理{" "}
            {preview.after.issues} 条。模拟结果不代表已写入目标库。
          </Typography.Paragraph>
          <Space wrap>
            {(preview.remainingGroups || []).slice(0, 8).map((g: Row) => (
              <Tag key={g.groupId}>
                {g.catalog || g.objectType} · {REASONS[g.reason] || g.reason}{" "}
                {g.count}
              </Tag>
            ))}
          </Space>
        </Card>
      )}
    </Modal>
  );
}
