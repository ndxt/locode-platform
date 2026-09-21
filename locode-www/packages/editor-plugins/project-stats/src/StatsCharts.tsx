import { Bar, Column, Line } from '@ant-design/charts';
import type { ApiTrendPoint, IssueStats, TopApiItem } from './types';
import { formatTrendBucket } from './stats-format';
import { buildTopApiData } from './top-api-data';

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

/** 两个独立 Top 榜合并为分组条形图，以接口 ID 对齐，以系列区分口径。 */
export function TopApiBarChart({ active, failed }: { active: TopApiItem[]; failed: TopApiItem[] }) {
  const data = buildTopApiData(active, failed);
  const names = new Map(data.map((item) => [item.apiId, item.name]));
  return (
    <Bar
      data={data}
      xField="apiId"
      yField="value"
      colorField="type"
      group
      scale={{
        color: { domain: ['调用次数', '失败调用次数'], range: [PRIMARY_COLOR, DANGER_COLOR] },
      }}
      legend={{ color: { position: 'top' } }}
      label={{ text: 'value', position: 'right' }}
      tooltip={{
        title: 'name',
        items: [
          { field: 'apiId', name: '接口 ID' },
          { field: 'type', name: '统计类型' },
          { field: 'value', name: '次数' },
          { field: 'rank', name: '榜内排名' },
        ],
      }}
      height={Math.max(240, names.size * 52 + 60)}
      axis={{
        x: {
          labelAutoRotate: false,
          title: false,
          labelFormatter: (id: string) => names.get(id) ?? id,
        },
        y: { title: '次数' },
      }}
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

/** 两个统计维度分区展示，颜色与图例区分类型和优先级，不跨维度累加。 */
export function IssueDistributionChart({
  groups,
}: {
  groups: Array<{
    type: string;
    data: Array<{ key: string; value: number }>;
    nameMap: Record<string, string>;
  }>;
}) {
  const rows = groups.flatMap(({ type, data, nameMap }) =>
    [...data]
      .sort((a, b) => b.value - a.value)
      .map((item) => ({
        id: `${type}:${item.key}`,
        label: `${type} · ${nameMap[item.key] ?? item.key}`,
        type,
        value: item.value ?? 0,
      })),
  );
  const labels = new Map(rows.map((item) => [item.id, item.label]));
  return (
    <Bar
      data={rows}
      xField="id"
      yField="value"
      colorField="type"
      scale={{ color: { domain: ['类型', '优先级'], range: [PRIMARY_COLOR, '#7c3aed'] } }}
      legend={{ color: { position: 'top' } }}
      label={{ text: 'value', position: 'right' }}
      tooltip={{ title: 'label', items: [{ field: 'value', name: '任务数' }] }}
      height={Math.max(240, rows.length * 32 + 60)}
      axis={{
        x: {
          title: false,
          labelAutoRotate: false,
          labelFormatter: (id: string) => labels.get(id) ?? id,
        },
        y: { title: '任务数（条）' },
      }}
    />
  );
}
