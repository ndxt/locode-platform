import { useLocaleFormErrors } from '@shenbi/i18n';
import { adminText, useAdminLocale } from '../i18n';
import {
  App,
  Badge,
  Calendar,
  DatePicker,
  Descriptions,
  Dropdown,
  Form,
  Input,
  Modal,
  Radio,
  Select,
  Spin,
} from 'antd';
import dayjs from 'dayjs';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { invokeAdminHostAction } from '../admin-host';
import { getAdminInputEventValue } from '../admin-utils';
import { ResizableSplitPane } from '@shenbi/editor-ui';
import type {
  AdminCalendarDayjs,
  AdminCalendarFlag,
  AdminCalendarFlagFormValues,
  AdminCalendarHeaderRenderProps,
  AdminCalendarViewProps,
  AdminHostAction,
} from '../types';
import '../styles/admin-view.css';

const DAY_TYPE_OPTIONS = [
  {
    value: 'C',
    get label() {
      return adminText('normalWorkingDay');
    },
  },
  {
    value: 'D',
    get label() {
      return adminText('normalDayOff');
    },
  },
  {
    value: 'B',
    get label() {
      return adminText('weekendWorkingDay');
    },
  },
  {
    value: 'A',
    get label() {
      return adminText('weekdayHoliday');
    },
  },
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function pickString(record: Record<string, unknown> | undefined, key: string): string {
  const value = record?.[key];
  return typeof value === 'string'
    ? value
    : value === undefined || value === null
      ? ''
      : String(value);
}

function unwrapPayload(value: unknown): unknown {
  if (isRecord(value) && Object.prototype.hasOwnProperty.call(value, 'code')) {
    return value.data;
  }
  return value;
}

function extractFlags(value: unknown): AdminCalendarFlag[] {
  const payload = unwrapPayload(value);
  if (Array.isArray(payload)) {
    return payload.filter(isRecord).map((item) => ({
      workDay: pickString(item, 'workDay'),
      dayType: pickString(item, 'dayType'),
      workDayDesc: pickString(item, 'workDayDesc'),
      topUnit: pickString(item, 'topUnit'),
      workDate: pickString(item, 'workDate') || undefined,
      raw: { ...item },
    }));
  }
  return [];
}

function normalDayType(current: AdminCalendarDayjs): {
  status: 'success' | 'warning';
  dayType: string;
} {
  return [6, 0].includes(current.day())
    ? { status: 'success', dayType: '休' }
    : { status: 'warning', dayType: '班' };
}

function flagColor(dayType?: string): string {
  if (dayType === 'A') return '#00bc6a33';
  if (dayType === 'B') return '#ff4d4f33';
  return '#faad1433';
}

function formatDayTypeLabel(value?: string): string {
  if (!value) return '-';
  return DAY_TYPE_OPTIONS.find((item) => item.value === value)?.label ?? value;
}

function SetFlagModal({
  open,
  current,
  onClose,
  onSubmit,
}: {
  open: boolean;
  current: AdminCalendarDayjs | null;
  onClose: () => void;
  onSubmit: (values: AdminCalendarFlagFormValues) => Promise<boolean>;
}) {
  const locale = useAdminLocale();
  const [form] = Form.useForm<AdminCalendarFlagFormValues>();
  useLocaleFormErrors(form);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open && current) {
      form.setFieldsValue({
        workDate: current.format('YYYY-MM-DD'),
        dayType: [6, 0].includes(current.day()) ? 'D' : 'C',
        workDayDesc: '',
      });
    }
  }, [open, current, form]);

  const handleOk = useCallback(async () => {
    if (saving) return;
    try {
      const values = await form.validateFields();
      setSaving(true);
      const success = await onSubmit(values);
      if (success) {
        form.resetFields();
        onClose();
      }
    } finally {
      setSaving(false);
    }
  }, [form, onClose, onSubmit, saving]);

  const handleCancel = useCallback(() => {
    form.resetFields();
    onClose();
  }, [form, onClose]);

  return (
    <Modal
      title={adminText('addRecord')}
      open={open}
      width={400}
      confirmLoading={saving}
      onOk={() => void handleOk()}
      onCancel={handleCancel}
      destroyOnHidden
    >
      <Form form={form} layout="vertical" className="admin-modal-form">
        <Form.Item name="workDate" label={adminText('date')}>
          <Input readOnly className="admin-form__control admin-form__control--readonly" />
        </Form.Item>
        <Form.Item
          name="dayType"
          label={adminText('type')}
          rules={[{ required: true, message: adminText('selectAType') }]}
        >
          <Select
            options={DAY_TYPE_OPTIONS.map((option) => ({ ...option }))}
            placeholder={adminText('selectAType')}
          />
        </Form.Item>
        <Form.Item
          name="workDayDesc"
          label={adminText('description')}
          rules={[{ required: true, message: adminText('enterADescription') }]}
        >
          <Input.TextArea rows={3} placeholder={adminText('enterADescription')} />
        </Form.Item>
      </Form>
    </Modal>
  );
}

export function AdminCalendarView({
  viewId: _viewId,
  pageModule,
  pluginContext,
}: AdminCalendarViewProps) {
  const locale = useAdminLocale();
  const { message } = App.useApp();
  const [currentMonth, setCurrentMonth] = useState(() => dayjs());
  const [selectedDate, setSelectedDate] = useState(() => dayjs());
  const [flags, setFlags] = useState<AdminCalendarFlag[]>([]);
  const [loading, setLoading] = useState(false);
  const [flagModalOpen, setFlagModalOpen] = useState(false);
  const [flagTarget, setFlagTarget] = useState<AdminCalendarDayjs | null>(null);
  const pageModuleRef = useRef(pageModule);
  const pluginContextRef = useRef(pluginContext);
  const calendarHeaderRef = useRef<HTMLDivElement | null>(null);
  const wheelLockRef = useRef(false);
  const loadMonthInFlightKeyRef = useRef('');
  const loadMonthLoadedKeyRef = useRef('');
  pageModuleRef.current = pageModule;
  pluginContextRef.current = pluginContext;

  const invoke = useCallback(async (action: AdminHostAction, params?: Record<string, unknown>) => {
    return await invokeAdminHostAction(
      pluginContextRef.current,
      pageModuleRef.current,
      action,
      params,
    );
  }, []);

  const notifySuccess = useCallback(
    (content: string) => {
      void message.success(content);
    },
    [message],
  );

  const notifyWarning = useCallback(
    (content: string) => {
      void message.warning(content);
    },
    [message],
  );

  const loadMonth = useCallback(
    async (target: AdminCalendarDayjs, force = false) => {
      const requestKey = target.format('YYYY-MM');
      if (
        !force &&
        (loadMonthInFlightKeyRef.current === requestKey ||
          loadMonthLoadedKeyRef.current === requestKey)
      ) {
        return;
      }
      loadMonthInFlightKeyRef.current = requestKey;
      setLoading(true);
      try {
        const result = await invoke('listCalendarMonth', {
          query: {
            sCurDate: requestKey,
            // year: String(target.year()),
            // month: String(target.month() + 1).padStart(2, '0'),
          },
        });
        if (!result.ok) {
          notifyWarning(result.reason ?? adminText('failedToLoadCalendarData'));
          setFlags([]);
          return;
        }
        setFlags(extractFlags(result.data));
        loadMonthLoadedKeyRef.current = requestKey;
      } finally {
        if (loadMonthInFlightKeyRef.current === requestKey) {
          loadMonthInFlightKeyRef.current = '';
        }
        setLoading(false);
      }
    },
    [invoke, notifyWarning],
  );

  const getFlag = useCallback(
    (current: AdminCalendarDayjs): AdminCalendarFlag | undefined =>
      flags.find((item) => item.workDay === current.format('YYYYMMDD')),
    [flags],
  );

  const handleRemoveFlag = useCallback(
    async (current: AdminCalendarDayjs) => {
      const item = getFlag(current);
      if (!item) return;
      const result = await invoke('delete', {
        topUnit: item.topUnit,
        workDay: current.format('YYYY-MM-DD'),
      });
      if (!result.ok) {
        notifyWarning(result.reason ?? adminText('failedToDeleteTheCalendarMarker'));
        return;
      }
      notifySuccess(adminText('deleted2'));
      void loadMonth(currentMonth, true);
    },
    [getFlag, invoke, notifySuccess, notifyWarning, loadMonth, currentMonth],
  );

  const handleSetFlag = useCallback(
    async (values: AdminCalendarFlagFormValues): Promise<boolean> => {
      const result = await invoke('create', {
        ...values,
        workDate: values.workDate,
      });
      if (!result.ok) {
        notifyWarning(result.reason ?? adminText('failedToSaveTheCalendarMarker'));
        return false;
      }
      notifySuccess(adminText('saved2'));
      void loadMonth(currentMonth, true);
      return true;
    },
    [invoke, notifySuccess, notifyWarning, loadMonth, currentMonth],
  );

  useEffect(() => {
    void loadMonth(currentMonth);
  }, [currentMonth, loadMonth]);

  const handleSelectDate = useCallback((value: AdminCalendarDayjs) => {
    setSelectedDate(value);
  }, []);

  const handlePanelChange = useCallback((value: AdminCalendarDayjs) => {
    setCurrentMonth(value);
    setSelectedDate(value);
  }, []);

  const selectedDateInfo = useMemo(() => {
    const flag = flags.find((item) => item.workDay === selectedDate.format('YYYYMMDD'));
    return {
      date: selectedDate.format('YYYY-MM-DD'),
      type: flag ? formatDayTypeLabel(flag.dayType) : undefined,
      desc: flag?.workDayDesc,
    };
  }, [locale, flags, selectedDate]);

  const openFlagModal = useCallback((current: AdminCalendarDayjs) => {
    setFlagTarget(current);
    setFlagModalOpen(true);
  }, []);

  const renderDateCell = useCallback(
    (current: AdminCalendarDayjs) => {
      const data = getFlag(current);
      const day = normalDayType(current);

      const menuItems = data
        ? [{ key: 'remove', label: adminText('deleteMarker') }]
        : [
            {
              key: 'flag',
              label: adminText('mark'),
            },
          ];

      return (
        <Dropdown
          trigger={['contextMenu']}
          menu={{
            items: menuItems,
            onClick: ({ key }) => {
              if (key === 'remove') void handleRemoveFlag(current);
              if (key === 'flag') openFlagModal(current);
            },
          }}
        >
          <div className="admin-calendar-view__cell">
            <b>{current.month() + 1}</b>
            <div className="admin-calendar-view__cell-header">
              <Badge
                size="small"
                status={day.status}
                text={
                  day.dayType === '休' ? adminText('normalDayOff') : adminText('normalWorkingDay')
                }
              />
              <span>{current.date()}</span>
            </div>
            {data ? (
              <div
                className="admin-calendar-view__cell-flag"
                style={{ background: flagColor(data.dayType) }}
              >
                {data.workDayDesc}
              </div>
            ) : null}
          </div>
        </Dropdown>
      );
    },
    [locale, getFlag, handleRemoveFlag, openFlagModal],
  );

  const handleWheel = useCallback(
    (event: React.WheelEvent) => {
      if (wheelLockRef.current) return;
      wheelLockRef.current = true;
      const next =
        event.deltaY > 0 ? currentMonth.add(1, 'month') : currentMonth.subtract(1, 'month');
      setCurrentMonth(next);
      setSelectedDate(next);
      setTimeout(() => {
        wheelLockRef.current = false;
      }, 200);
    },
    [currentMonth],
  );

  const renderCalendarHeader = useCallback(
    ({ value, type, onChange, onTypeChange }: AdminCalendarHeaderRenderProps) => {
      return (
        <div className="admin-calendar-page__calendar-header" ref={calendarHeaderRef}>
          <div className="admin-calendar-page__calendar-header-main">
            <DatePicker
              size="small"
              picker={type}
              value={value}
              allowClear={false}
              inputReadOnly
              format={type === 'month' ? adminText('mmmmYyyy') : adminText('yyyy')}
              onChange={(nextValue) => {
                if (!nextValue) return;
                onChange(nextValue);
              }}
            />
            <Radio.Group
              size="small"
              className="admin-calendar-page__calendar-mode-switch"
              value={type}
              onChange={(event) => {
                onTypeChange(getAdminInputEventValue(event) as 'month' | 'year');
              }}
            >
              <Radio.Button value="month">{adminText('monthLabel')}</Radio.Button>
              <Radio.Button value="year">{adminText('yearLabel')}</Radio.Button>
            </Radio.Group>
          </div>
        </div>
      );
    },
    [],
  );

  return (
    <section className="admin-page admin-management-page admin-calendar-page" onWheel={handleWheel}>
      <ResizableSplitPane defaultLeftWidth={980}>
        <div className="admin-detail-panel admin-calendar-page__calendar-panel">
          <div className="admin-section-title">
            <span>{adminText('systemCalendar')}</span>
          </div>

          <div className="admin-calendar-page__calendar">
            <Spin spinning={loading}>
              <Calendar
                value={selectedDate}
                onSelect={handleSelectDate}
                onPanelChange={handlePanelChange}
                headerRender={renderCalendarHeader}
                fullCellRender={(current, info) =>
                  info.type === 'date' ? renderDateCell(current) : info.originNode
                }
              />
            </Spin>
          </div>
        </div>

        <div className="admin-detail-panel admin-calendar-page__info-panel">
          <div className="admin-detail-summary">
            <span className="admin-detail-summary__title">{adminText('dateDetails')}</span>
          </div>

          <div className="admin-detail-content admin-calendar-page__info-content">
            <Descriptions
              bordered
              size="small"
              column={1}
              items={[
                {
                  key: 'date',
                  label: adminText('date'),
                  span: 1,
                  children: selectedDateInfo.date,
                },
                {
                  key: 'type',
                  label: adminText('type'),
                  span: 1,
                  children: selectedDateInfo.type ?? '-',
                },
                {
                  key: 'desc',
                  label: adminText('description'),
                  span: 1,
                  children: selectedDateInfo.desc ?? '-',
                },
              ]}
            />
          </div>
        </div>
      </ResizableSplitPane>

      <SetFlagModal
        open={flagModalOpen}
        current={flagTarget}
        onClose={() => {
          setFlagModalOpen(false);
          setFlagTarget(null);
        }}
        onSubmit={handleSetFlag}
      />
    </section>
  );
}
