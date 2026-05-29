import { Badge, Calendar, Descriptions, Dropdown, message } from 'antd';
import dayjs from 'dayjs';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { calendarApi } from '@/api';
import { isAdminUser, isSystemUser, resolveUserInfo, useStore } from '@/store';
import SetFlag from './operation/SetFlag';
import './style.less';
import type { CalendarFlag, CalendarOption } from './types';

type CalendarDayjs = ReturnType<typeof dayjs>;

const options: CalendarOption[] = [
  { value: 'C', label: '正常上班' },
  { value: 'D', label: '正常休息' },
  { value: 'B', label: '周末调班' },
  { value: 'A', label: '工作日放假' },
];

function normalDay(current: CalendarDayjs) {
  return [6, 0].includes(current.day())
    ? { status: 'success' as const, dayType: '休' }
    : { status: 'warning' as const, dayType: '班' };
}

function flagColor(dayType?: string): string {
  if (dayType === 'A') return '#00bc6a33';
  if (dayType === 'B') return '#ff4d4f33';
  return '#faad1433';
}

export default function CalendarPage() {
  const userInfo = useStore((state) => state.userInfo);
  const info = resolveUserInfo(userInfo);
  const topUnit = String(info.topUnit ?? '');
  const isSA = isSystemUser(info) || isAdminUser(info);
  const [value, setValue] = useState(dayjs());
  const [dateData, setDateData] = useState<CalendarFlag[]>([]);

  const valueInfo = useMemo(
    () => dateData.find((item) => item.workDay === value.format('YYYYMMDD')),
    [dateData, value],
  );

  const getData = (current: CalendarDayjs): CalendarFlag | undefined =>
    dateData.find((item) => item.workDay === current.format('YYYYMMDD'));

  const reload = async (target = value): Promise<void> => {
    if (!topUnit) return;
    setDateData([]);
    const response = await calendarApi.get({
      topUnit,
      sCurDate: target.format('YYYY-MM'),
    });
    const payload = response?.data as { code?: number; data?: CalendarFlag[] } | undefined;
    setDateData(payload?.code === 0 && Array.isArray(payload.data) ? payload.data : []);
  };

  const remove = async (current: CalendarDayjs): Promise<void> => {
    const item = getData(current);
    if (!item?.topUnit) return;
    const response = await calendarApi.remove(item.topUnit, current.format('YYYY-MM-DD'));
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) {
      message.success('删除成功');
      await reload();
    } else {
      message.error(payload?.message || '删除失败');
    }
  };

  const renderDate = (current: CalendarDayjs) => {
    const data = getData(current);
    const day = normalDay(current);
    const canRemove = data && String(data.topUnit ?? '') === topUnit;
    const menu = canRemove
      ? [{ key: 'remove', label: <span className="calendar_page__menu">删除标记</span> }]
      : [
          {
            key: 'flag',
            label: (
              <SetFlag current={current} options={options} onOk={() => void reload(current)} />
            ),
          },
        ];

    return (
      <Dropdown
        trigger={['contextMenu']}
        menu={{
          items: isSA ? menu : [],
          onClick: ({ key }) => {
            if (key === 'remove') void remove(current);
          },
        }}
      >
        <div className="item">
          <b>{current.month() + 1}</b>
          <div className="bg">
            <Badge size="small" status={day.status} text={day.dayType} />
            <span>{current.date()}</span>
          </div>
          {data ? (
            <div className="text" style={{ background: flagColor(data.dayType) }}>
              {String(data.workDayDesc ?? '')}
            </div>
          ) : null}
        </div>
      </Dropdown>
    );
  };

  useEffect(() => {
    void reload();
  }, [topUnit]);

  const wheelLock = useRef(false);
  const handleWheel = useCallback((event: React.WheelEvent): void => {
    if (wheelLock.current) return;
    wheelLock.current = true;
    const next = event.deltaY > 0 ? value.add(1, 'month') : value.subtract(1, 'month');
    setValue(next);
    void reload(next);
    setTimeout(() => { wheelLock.current = false; }, 200);
  }, [value, reload]);

  return (
    <div className="calendar_page panel_div" onWheel={handleWheel}>
      <Calendar
        value={value}
        onSelect={(nextValue) => setValue(nextValue)}
        onPanelChange={(nextValue) => {
          setValue(nextValue);
          void reload(nextValue);
        }}
        fullCellRender={(current, info) =>
          info.type === 'date' ? renderDate(current) : info.originNode
        }
      />
      <Descriptions
        bordered
        size="small"
        items={[
          { key: 'date', label: '日期', span: 3, children: value.format('YYYY-MM-DD') },
          {
            key: 'type',
            label: '类型',
            span: 3,
            children: options.find((item) => item.value === valueInfo?.dayType)?.label,
          },
          { key: 'desc', label: '描述', span: 3, children: valueInfo?.workDayDesc },
        ]}
      />
    </div>
  );
}
