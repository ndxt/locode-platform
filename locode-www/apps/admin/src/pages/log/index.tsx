import { Alert, Button, DatePicker, Descriptions, Dropdown, message } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { useEffect, useRef, useState } from 'react';
import { logApi } from '@/api';
import { type TableRef, Form, Table } from '@/components';
import { isAdminUser, isSystemUser, resolveUserInfo, useStore } from '@/store';
import { systemLogColumns } from './columns';
import { reloadLogItems } from './form_items';
import './style.less';
import type { LogRow, LogSearchParams } from './types';

function formatDay(value: unknown): string {
  return value ? dayjs(value as dayjs.ConfigType).format('YYYY-MM-DD') : '';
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
  const [params, setParams] = useState<LogSearchParams>({
    topUnit,
    date: [],
    logLevel: '0',
  });

  const reload = async (): Promise<void> => {
    const nextParams: LogSearchParams = { ...params, topUnit };
    const range = nextParams.date ?? [];
    if (Array.isArray(range) && range.length) {
      nextParams.optTime_ge = formatDay(range[0]);
      nextParams.optTime_lt = formatDay(range[1]);
      delete nextParams.date;
    }
    await tableRef.current?.reload(nextParams);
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
        items={reloadLogItems}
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
                message={`总共 ${sum} 条日志`}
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
        expandedRowRender={(row: LogRow) => (
          <Descriptions column={2}>
            <Descriptions.Item label="日志编号">{String(row.logId ?? '')}</Descriptions.Item>
            <Descriptions.Item label="操作时间">
              {row.optTime ? dayjs(row.optTime).format('YYYY-MM-DD HH:mm:ss') : ''}
            </Descriptions.Item>
            <Descriptions.Item label="操作用户">{String(row.userName ?? '')}</Descriptions.Item>
            <Descriptions.Item label="操作模块">{String(row.moduleId ?? '')}</Descriptions.Item>
            <Descriptions.Item label="操作信息">
              {String(row.optContent ?? '')}
              <br />
              <br />
              {String(row.newValue ?? '')}
            </Descriptions.Item>
          </Descriptions>
        )}
      >
        <LogTime key="optTime" />
        <LogLevel key="logLevel" />
      </Table>
    </div>
  );
}

function LogTime({ value }: { value?: unknown }) {
  return <>{value ? dayjs(value as dayjs.ConfigType).format('YYYY-MM-DD HH:mm:ss') : ''}</>;
}

function LogLevel({ value }: { value?: unknown }) {
  return <>{value === '0' ? '操作日志' : '错误提示'}</>;
}
