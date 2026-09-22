import { Row, REASONS, text } from "./shared";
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
  const { Modal, Table, Select, Button, Space, Alert, Typography } = antd;
  const [choices, setChoices] = React.useState({} as Record<string, string>),
    [preview, setPreview] = React.useState(null as Row | null),
    [busy, setBusy] = React.useState(false),
    [error, setError] = React.useState("");
  React.useEffect(() => {
    if (open) {
      setChoices({});
      setPreview(null);
      setError("");
    }
  }, [open, scope.comparisonId]);
  const options = (g: Row) => {
    const list = [{ value: "IGNORE", label: "忽略本组" }];
    if (g.reason === "MATCH_REQUIRED")
      list.unshift({ value: "BIND_UNIQUE", label: "确认唯一候选绑定" });
    if (g.samples?.every((r: Row) => r.target))
      list.unshift(
        { value: "TARGET", label: "保留目标字段" },
        { value: "SOURCE", label: "采用源字段（保护规则仍生效）" },
      );
    if (g.reason === "DICTIONARY_STATUS_SEMANTICS")
      list.unshift(
        { value: "STATUS_T", label: "本目录此状态按有效处理" },
        { value: "STATUS_F", label: "本目录此状态按停用处理" },
      );
    if (["DICTIONARY_PARENT_MISSING", "DICTIONARY_CYCLE"].includes(g.reason))
      list.unshift({ value: "ROOT_PARENT", label: "确认此父编码为目录根占位" });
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
        ...(save ? { receipt: preview?.receipt } : {}),
      });
      if (save) {
        close();
        await reload();
      } else setPreview(result);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title="批量处理问题规则"
      open={open}
      onCancel={close}
      width={1040}
      footer={
        <Space>
          <Button onClick={close}>取消</Button>
          {preview ? (
            <Button type="primary" loading={busy} onClick={() => act(true)}>
              一次保存 {preview.count} 条规则影响
            </Button>
          ) : (
            <Button
              type="primary"
              disabled={!Object.values(choices).some(Boolean)}
              loading={busy}
              onClick={() => act(false)}
            >
              预览所选问题组
            </Button>
          )}
        </Space>
      }
    >
      <Alert
        showIcon
        type="info"
        title="规则作用于整个问题组，包含未翻页的记录"
        description="当前筛选用于定位问题组；以下数量是整个问题组的影响范围。每组可选择不同规则，一次保存后统一预检。状态与根占位值按目录及原值确认。"
      />
      {error && <Alert style={{ marginTop: 12 }} type="error" title={error} />}
      {preview && (
        <Alert
          style={{ marginTop: 12 }}
          type="warning"
          title={`共 ${preview.groups.length} 组，影响 ${preview.count} 条；确认后需重新预检。`}
        />
      )}
      <Table
        size="small"
        rowKey="groupId"
        dataSource={groups}
        scroll={{ y: 430 }}
        pagination={{ pageSize: 10, showTotal: (n: number) => `共 ${n} 组` }}
        expandable={{
          expandedRowRender: (g: Row) => (
            <div>
              <Typography.Text type="secondary">
                样例（最多5条）
              </Typography.Text>
              {(g.samples || []).map((r: Row) => (
                <div key={r.itemId} style={{ padding: 6 }}>
                  {text(r.source)}
                </div>
              ))}
            </div>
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
          { title: "原值", render: (_: any, g: Row) => text(g.rawValue) },
          { title: "影响条数", dataIndex: "count", width: 90 },
          {
            title: "处理规则",
            width: 290,
            render: (_: any, g: Row) => (
              <Select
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
        ]}
      />
    </Modal>
  );
}
