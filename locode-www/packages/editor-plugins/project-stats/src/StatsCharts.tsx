import { Bar, Column, Line } from '@ant-design/charts';
import type { ApiTrendPoint, IssueStats, TopApiItem } from './types';
import { formatTrendBucket } from './stats-format';
import { buildTopApiData } from './top-api-data';

/** 普通量级与状态系列的颜色。 */
const PRIMARY_COLOR = '#2f7bf6';
const DANGER_COLOR = '#ef4444';
const GREEN_COLOR = '#31b77a';
const ORANGE_COLOR = '#f59e0b';

const TREND_COLORS: Record<string, string> = {
  成功: GREEN_COLOR,
  失败: DANGER_COLOR,
  新建: GREEN_COLOR,
  关闭: ORANGE_COLOR,
};

function trendColor(datum: { type: string } | Array<{ type: string }>) {
  // 面积/折线的样式回调收到整个系列数组，点图回调收到单个数据点。
  const point = Array.isArray(datum) ? datum[0] : datum;
  return (point && TREND_COLORS[point.type]) ?? PRIMARY_COLOR;
}

const trendArea = {
  shapeField: 'smooth',
  style: {
    fill: (datum: { type: string } | Array<{ type: string }>) =>
      // AntV 以水平向右为 0°，90° 才是自上而下。
      `linear-gradient(90deg, ${trendColor(datum)}40 0%, ${trendColor(datum)}00 100%)`,
    fillOpacity: 1,
  },
};

const trendPoint = {
  size: 3,
  shapeField: 'circle',
  style: {
    fill: '#fff',
    stroke: trendColor,
    lineWidth: 1.5,
  },
};

/** 折线保留时间趋势，显式数据点兼容只有一个时间桶的情况。 */
export function ApiTrendChart({ trend }: { trend: ApiTrendPoint[] }) {
  const data = trend.flatMap((point) => [
    { time: formatTrendBucket(point.runBeginTime), type: '成功', value: point.successPieces ?? 0 },
    { time: formatTrendBucket(point.runBeginTime), type: '失败', value: point.errorPieces ?? 0 },
  ]);
  return (
    <Line
      data={data}
      xField="time"
      yField="value"
      colorField="type"
      scale={{
        color: { domain: ['成功', '失败'], range: [GREEN_COLOR, DANGER_COLOR] },
        y: { domainMin: 0 },
      }}
      shapeField="smooth"
      area={trendArea}
      point={trendPoint}
      style={{ lineWidth: 2 }}
      legend={{ color: { position: 'top' } }}
      paddingTop={30}
      autoFit
      containerStyle={{ position: 'absolute', inset: 0 }}
      axis={{ x: { labelAutoRotate: false } }}
    />
  );
}

/** 同一接口的调用与失败次数分组并排，以细圆角纵向柱对比。 */
export function TopApiBarChart({ active, failed }: { active: TopApiItem[]; failed: TopApiItem[] }) {
  const data = buildTopApiData(active, failed);
  const names = new Map(data.map((item) => [item.apiId, item.name]));
  return (
    <Column
      data={data}
      xField="apiId"
      yField="value"
      colorField="type"
      group={{ padding: 0.08 }}
      style={{ maxWidth: 22, radius: 5, fillOpacity: 0.85 }}
      scale={{
        color: { domain: ['调用次数', '失败调用次数'], range: [PRIMARY_COLOR, DANGER_COLOR] },
        x: {
          domain: [...names.keys()],
          paddingInner: names.size === 1 ? 0.75 : 0.35,
          paddingOuter: names.size === 1 ? 0.375 : 0.2,
        },
        y: { domainMin: 0, nice: true },
      }}
      legend={{ color: { position: 'top' } }}
      label={{ text: 'value', position: 'top', textAlign: 'center', dy: -20 }}
      paddingTop={30}
      tooltip={{
        title: 'name',
        items: [
          { field: 'apiId', name: '接口 ID' },
          { field: 'type', name: '统计类型' },
          { field: 'value', name: '次数' },
          { field: 'rank', name: '榜内排名' },
        ],
      }}
      axis={{
        x: {
          // 45° 倾斜作用于标签文本节点本身，走组件的方向纠错路径，不会出现文字倒置。
          labelTransform: 'rotate(45deg)',
          labelTransformOrigin: 'center',
          title: false,
          labelFormatter: (id: string) => {
            const name = names.get(id) ?? id;
            return name.length > 8 ? `${name.slice(0, 8)}…` : name;
          },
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
      shapeField="smooth"
      area={trendArea}
      point={trendPoint}
      style={{ lineWidth: 2 }}
      scale={{
        color: { domain: ['新建', '关闭'], range: [GREEN_COLOR, ORANGE_COLOR] },
        y: { domainMin: 0 },
      }}
      autoFit
      paddingTop={30}
      containerStyle={{ position: 'absolute', inset: 0 }}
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
      paddingTop={30}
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
