import { useTranslation } from '@shenbi/i18n';
import './i18n';
import React from 'react';
import { Column, Line } from '@ant-design/charts';
import type { IssueStats } from './types';

export function IssueTrendChart({ stats }: { stats: IssueStats }) {
  const { t } = useTranslation('pluginIssues');
  const data = stats.trend.flatMap((item) => [
    { date: item.date.slice(5), type: t('charts.created'), value: item.created },
    { date: item.date.slice(5), type: t('charts.closed'), value: item.closed },
  ]);
  return (
    <Line
      data={data}
      xField="date"
      yField="value"
      colorField="type"
      height={260}
      axis={{ x: { labelAutoRotate: false } }}
    />
  );
}

export function IssueDistributionChart({
  data,
  onSelect,
}: {
  data: Array<{ key: string; value: number; name?: string }>;
  onSelect: (key: string) => void;
}) {
  return (
    <Column
      data={data.map((item) => ({ ...item, label: item.name ?? item.key }))}
      xField="label"
      yField="value"
      height={230}
      onReady={(plot) => {
        plot.on('element:click', (event: { data?: { data?: { key?: string } } }) => {
          const key = event.data?.data?.key;
          if (key) onSelect(key);
        });
      }}
    />
  );
}
