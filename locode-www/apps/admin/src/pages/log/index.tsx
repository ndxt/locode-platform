import { Alert, Button, DatePicker, Descriptions, Dropdown, Spin, message } from 'antd';
import dayjs from 'dayjs';
import type { ConfigType, Dayjs } from 'dayjs';
import { useEffect, useRef, useState } from 'react';
import { logApi } from '@/api';
import { type TableRef, Form, Table } from '@/components';
import { isAdminUser, isSystemUser, resolveUserInfo, useStore } from '@/store';
import { systemLogColumns } from './columns';
import { reloadLogItems } from './form_items';
import './style.less';
import type { LogLevelProps, LogRow, LogSearchParams, LogTimeProps } from './types';

function formatDay(value: ConfigType): string {
  return value ? dayjs(value).format('YYYY-MM-DD') : '';
}

export default function LogPage() {
  const tableRef = useRef<TableRef>(null);
  const userInfo = useStore((state) => state.userInfo);
  const info = resolveUserInfo(userInfo);
  const topUnit = String(info.topUnit ?? '');
  const isSA = isSystemUser(info) || isAdminUser(info);
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState<Dayjs | null>(null);
  const [sum, setSum] = useState(0);
  const [, forceUpdate] = useState(0);
  const [params, setParams] = useState<LogSearchParams>({
    topUnit,
    date: [],
    logLevel: '0',
  });

  const reload = async (overrideParams?: LogSearchParams): Promise<void> => {
    const currentParams = overrideParams ?? params;
    const nextParams: LogSearchParams = { ...currentParams, topUnit };
    const range = (nextParams.date ?? []) as ConfigType[];
    if (Array.isArray(range) && range.length) {
      nextParams.optTime_ge = formatDay(range[0]);
      nextParams.optTime_lt = formatDay(range[1]);
      delete nextParams.date;
    }
    await tableRef.current?.reload(nextParams);
  };

  const loadLog = async (row: LogRow): Promise<void> => {
    if (row.more || !row.logId) return;
    row.loading = true;
    forceUpdate((value) => value + 1);
    const response = await logApi.get(String(row.logId));
    const payload = response?.data as { code?: number; data?: LogRow } | undefined;
    if (payload?.code === 0 && payload.data) {
      row.more = payload.data;
    }
    row.loading = false;
    forceUpdate((value) => value + 1);
  };

  const querySum = async (nextDate = date): Promise<void> => {
    setSum(0);
    const response = await logApi.list({
      userCode: params.userCode,
      topUnit,
      logLevel: '0',
      optTimeEnd: nextDate ? formatDay(nextDate) : '',
    });
    const payload = response?.data as
      | { code?: number; data?: { pageDesc?: { totalRows?: number } } }
      | undefined;
    if (payload?.code === 0) {
      setSum(Number(payload.data?.pageDesc?.totalRows ?? 0));
    }
  };

  const removeLog = async (): Promise<void> => {
    const response = await logApi.remove(date ? formatDay(date) : '');
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) {
      message.success('删除成功');
      setOpen(false);
      await reload();
    } else {
      message.error(payload?.message || '删除失败');
    }
  };

  useEffect(() => {
    setParams((prev) => ({ ...prev, topUnit }));
    void reload();
  }, [topUnit]);

  return (
    <div className="log_page panel_div">
      <Form
        layout="inline"
        items={reloadLogItems((nextData) => void reload(nextData as LogSearchParams))}
        data={params}
        onChange={setParams}
        onFinish={() => void reload()}
      />
      <Dropdown
        trigger={['click']}
        open={open}
        onOpenChange={(nextOpen) => {
          setOpen(nextOpen);
          if (nextOpen) {
            const nextDate = dayjs().subtract(90, 'day');
            setDate(nextDate);
            void querySum(nextDate);
          } else {
            setDate(null);
            setSum(0);
          }
        }}
        popupRender={() => (
          <div className="remove_log">
            从{' '}
            <DatePicker
              value={date}
              allowClear={false}
              showToday={false}
              disabledDate={(current) => !!current && current > dayjs().subtract(90, 'day')}
              style={{ width: 120 }}
              onChange={(nextDate) => {
                setDate(nextDate);
                void querySum(nextDate);
              }}
            />{' '}
            之前
            {date ? (
              <Alert
                title={`总共 ${sum} 条日志`}
                type="info"
                description={
                  <Button danger size="small" disabled={sum === 0} onClick={() => void removeLog()}>
                    删除
                  </Button>
                }
              />
            ) : null}
          </div>
        )}
      >
        {isSA ? (
          <Button danger className="batch">
            批量删除
          </Button>
        ) : (
          <span />
        )}
      </Dropdown>
      <Table
        ref={tableRef}
        query={logApi.list}
        columns={systemLogColumns}
        expandable={{
          onExpand: (expanded, row) => {
            if (expanded) void loadLog(row as LogRow);
          },
        }}
        expandedRowRender={(row: LogRow) =>
          row.loading ? (
            <Spin className="center" />
          ) : row.more ? (
            <Descriptions
              column={2}
              items={[
                { key: 'logId', label: '日志编号', children: String(row.more.logId ?? '') },
                {
                  key: 'optTime',
                  label: '操作时间',
                  children: row.more.optTime
                    ? dayjs(row.more.optTime).format('YYYY-MM-DD HH:mm:ss')
                    : '',
                },
                { key: 'userName', label: '操作用户', children: String(row.more.userName ?? '') },
                { key: 'moduleId', label: '操作模块', children: String(row.more.moduleId ?? '') },
                {
                  key: 'optContent',
                  label: '操作信息',
                  children: (
                    <>
                      {String(row.more.optContent ?? '')}
                      <br />
                      <br />
                      {String(row.more.newValue ?? '')}
                    </>
                  ),
                },
              ]}
            />
          ) : null
        }
      >
        <LogTime key="optTime" />
        <LogLevel key="logLevel" />
      </Table>
    </div>
  );
}

function LogTime({ value }: LogTimeProps) {
  return <>{value ? dayjs(value as ConfigType).format('YYYY-MM-DD HH:mm:ss') : ''}</>;
}

function LogLevel({ value }: LogLevelProps) {
  return <>{value === '0' ? '操作日志' : '错误提示'}</>;
}
