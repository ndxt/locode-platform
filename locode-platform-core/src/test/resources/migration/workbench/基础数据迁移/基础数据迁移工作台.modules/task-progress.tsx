import { Row, STAGES, STATES, ACTIONS, COLORS } from "./shared";

export const ACTIVE_RUN_STATES = [
  "QUEUED",
  "RUNNING",
  "PAUSING",
  "PAUSED",
  "RESUMING",
  "STOPPING",
];

export default function TaskProgress({
  React,
  antd,
  run,
  open,
  setOpen,
  busy,
  error,
  controlError,
  control,
  results,
  report,
}: any) {
  const {
    Card,
    Space,
    Typography,
    Progress,
    Button,
    Tag,
    Modal,
    Alert,
    Statistic,
    Row: Grid,
    Col,
  } = antd;
  const { Text, Paragraph } = Typography;
  if (!run) return null;
  const data: Row = run.data || {};
  const active = ACTIVE_RUN_STATES.includes(run.state);
  const percent = data.total
    ? Math.min(100, Math.floor(((data.completed || 0) * 100) / data.total))
    : 0;
  const failed = data.counts?.FAILED || 0;
  const skipped =
    data.issueSkipped ??
    Math.max(
      0,
      (data.counts?.SKIPPED || 0) -
        (data.actions?.PRESERVE || 0) -
        (data.excluded || 0),
    );
  const waiting = ["PAUSING", "STOPPING", "RESUMING"].includes(run.state);
  const title = STATES[run.state] || run.state;
  const controls = (
    <Space wrap>
      {data.controlAvailable && ["QUEUED", "RUNNING"].includes(run.state) && (
        <Button disabled={!!busy} onClick={() => control("pause")}>
          暂停
        </Button>
      )}
      {data.controlAvailable && run.state === "PAUSED" && (
        <Button
          type="primary"
          disabled={!!busy}
          onClick={() => control("resume")}
        >
          继续迁移
        </Button>
      )}
      {data.controlAvailable && active && run.state !== "STOPPING" && (
        <Button
          danger
          disabled={!!busy}
          onClick={() =>
            Modal.confirm({
              title: "停止本次迁移？",
              content:
                "当前批次安全结束后停止。已提交的数据保留，未执行部分可在重新预检后补迁。",
              okText: "停止本次任务",
              cancelText: "继续等待",
              onOk: () => control("stop"),
            })
          }
        >
          停止本次任务
        </Button>
      )}
      {!active && <Button onClick={results}>查看实际前后效果</Button>}
    </Space>
  );
  const body = (compact: boolean) => (
    <Space
      orientation="vertical"
      size={compact ? 8 : 18}
      style={{ width: "100%" }}
    >
      <Space wrap size={20} align="center">
        <Progress
          type="circle"
          size={compact ? 72 : 120}
          percent={percent}
          status="normal"
          strokeColor={failed || skipped ? "#faad14" : "#1677ff"}
          format={() => `${percent}%`}
        />
        <div>
          <Text strong style={{ fontSize: compact ? 16 : 20 }}>
            {title}
          </Text>
          <Paragraph style={{ margin: "4px 0" }}>
            已提交处理 {data.completed || 0} / {data.total || 0} 条 · 未执行{" "}
            {data.remaining ??
              Math.max(0, (data.total || 0) - (data.completed || 0))}{" "}
            条
          </Paragraph>
          <Text type="secondary">
            {active
              ? `当前阶段：${STAGES[data.stage] || "准备迁移"}`
              : "本次执行结果已保存"}{" "}
            · 100% 表示范围处理完毕，不代表全部写入成功
          </Text>
        </div>
      </Space>
      {error && (
        <Alert
          type="warning"
          showIcon
          title="暂时无法获取进度"
          description={`${error}。后台任务可能仍在执行，正在重试。`}
        />
      )}
      {waiting && (
        <Alert
          type="info"
          showIcon
          title={
            run.state === "RESUMING"
              ? "正在恢复迁移"
              : "请求已收到，等待当前批次安全结束后生效"
          }
        />
      )}
      {controlError && (
        <Alert
          type="error"
          showIcon
          title="操作未完成"
          description={controlError}
        />
      )}
      {run.state === "PAUSED" && (
        <Alert
          type="info"
          showIcon
          title="已暂停，断点已保存"
          description="关闭页面或服务重启后仍保持暂停。继续前将校验脚本、配置及剩余数据。"
        />
      )}
      <Space wrap>
        {Object.entries(data.actions || {}).map(([key, value]) => (
          <Tag key={key} color={COLORS[key]}>
            {ACTIONS[key] || key} {Number(value)}
          </Tag>
        ))}
        {!!data.excluded && <Tag>按规则排除 {data.excluded}</Tag>}
        {!!skipped && <Tag color="orange">问题跳过 {skipped}</Tag>}
      </Space>
      {!compact && (
        <Grid gutter={[16, 12]}>
          {[
            ["实际新增", data.actions?.CREATE || 0],
            ["实际更新", data.actions?.UPDATE || 0],
            ["问题跳过", skipped],
            ["执行失败", failed],
          ].map(([label, value]) => (
            <Col span={6} key={String(label)}>
              <Statistic title={label} value={value as number} />
            </Col>
          ))}
        </Grid>
      )}
      {data.refreshComparisonState && (
        <Alert
          showIcon
          type={
            data.refreshComparisonState === "READY"
              ? "success"
              : data.refreshComparisonState === "RUNNING"
                ? "info"
                : "warning"
          }
          title={
            data.refreshComparisonState === "READY"
              ? "迁移后预检已完成，工作区已更新"
              : data.refreshComparisonState === "RUNNING"
                ? "本次执行已结束，正在更新迁移后对比"
                : "迁移后预检未完成，请重新预检；本次实际结果已保留"
          }
        />
      )}
      {active && !waiting && run.state !== "PAUSED" && !compact && (
        <Text type="secondary">
          当前批次提交后更新计数；关闭进度窗口不影响后台执行。
        </Text>
      )}
      <Space wrap>
        {controls}
        {!compact && <Button onClick={report}>下载本次报告</Button>}
      </Space>
    </Space>
  );
  return (
    <>
      <Card
        data-testid="migration-task-card"
        variant="borderless"
        style={{
          position: "sticky",
          top: 8,
          zIndex: 60,
          border: "1px solid #b7d5ff",
          boxShadow: "0 4px 16px rgba(22,119,255,.08)",
        }}
        title="迁移任务"
        extra={<Button onClick={() => setOpen(true)}>查看进度</Button>}
      >
        {body(true)}
      </Card>
      <Modal
        title="迁移执行进度"
        open={open}
        width={780}
        onCancel={() => setOpen(false)}
        footer={
          <Button onClick={() => setOpen(false)}>收起窗口，保留任务卡</Button>
        }
        maskClosable={false}
      >
        {body(false)}
      </Modal>
    </>
  );
}
