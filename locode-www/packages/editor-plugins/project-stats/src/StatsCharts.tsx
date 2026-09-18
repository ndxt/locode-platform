import { Bar, Column, Line } from '@ant-design/charts';
import type { ApiTrendPoint, IssueStats, TopApiItem } from './types';
import { formatTrendBucket } from './stats-format';

/** 主色（成功/量级）与告警色（失败）——失败是状态语义，不复用为普通系列色。 */
const PRIMARY_COLOR = '#2f7bf6';
const DANGER_COLOR = '#ef4444';

/** API 调用趋势：柱状，成功/失败两系列（口径：数据处理条数）。 */
export function ApiTrendChart({ trend }: { trend: ApiTrendPoint[] }) {
  const data = trend.flatMap((point) => [
    { time: formatTrendBucket(point.runBeginTime), type: '成功', value: point.successPieces ?? 0 },
    { time: formatTrendBucket(point.runBeginTime), type: '失败', value: point.errorPieces ?? 0 },
  ]);
  return (
    <Column
      data={data}
      xField="time"
      yField="value"
      colorField="type"
      scale={{ color: { range: [PRIMARY_COLOR, DANGER_COLOR] } }}
      height={260}
      axis={{ x: { labelAutoRotate: false } }}
    />
  );
}

/** Top 榜：水平条形，单色调按量比较；failed 时用告警色。 */
export function TopApiBarChart({ items, failed }: { items: TopApiItem[]; failed?: boolean }) {
  const data = items.map((item) => ({
    label: item.taskName?.trim() || item.optApiId || '未命名接口',
    value: item.callSum ?? 0,
  }));
  return (
    <Bar
      data={data}
      xField="label"
      yField="value"
      colorField={failed ? DANGER_COLOR : PRIMARY_COLOR}
      height={Math.max(180, data.length * 36 + 40)}
      axis={{ x: { labelAutoRotate: false } }}
    />
  );
}

/** Issues 新建/关闭趋势：双线折线。 */
export function IssueTrendChart({ stats }: { stats: IssueStats }) {
  const data = stats.trend.flatMap((item) => [
    { date: item.date.slice(5), type: '新建', value: item.created },
    { date: item.date.slice(5), type: '关闭', value: item.closed },
  ]);
  return (
    <Line
      data={data}
      xField="date"
      yField="value"
      colorField="type"
      scale={{ color: { range: [PRIMARY_COLOR, '#31b77a'] } }}
      height={240}
      axis={{ x: { labelAutoRotate: false } }}
    />
  );
}

/** Issues 类型/优先级分布：水平条形，单色调。 */
export function IssueDistributionChart({
  data,
  nameMap,
}: {
  data: Array<{ key: string; value: number }>;
  nameMap?: Record<string, string>;
}) {
  const rows = data
    .map((item) => ({ label: nameMap?.[item.key] ?? item.key, value: item.value ?? 0 }))
    .sort((a, b) => b.value - a.value);
  return (
    <Bar
      data={rows}
      xField="label"
      yField="value"
      colorField={PRIMARY_COLOR}
      height={Math.max(180, rows.length * 32 + 40)}
      axis={{ x: { labelAutoRotate: false } }}
    />
  );
}
