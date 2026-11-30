import DatePicker from 'antd/es/date-picker';
import zhCN from 'antd/es/date-picker/locale/zh_CN';
import dayjs from 'dayjs';
import 'dayjs/locale/zh-cn';
import { useId, useState } from 'react';

interface Props {
  fromName: string;
  toName: string;
  fromLabel: string;
  toLabel: string;
  initialFrom: string;
  initialTo: string;
  size?: 'small' | 'middle';
}

export function SpecialtyDateRange({
  fromName,
  toName,
  fromLabel,
  toLabel,
  initialFrom,
  initialTo,
  size,
}: Props) {
  const id = useId();
  const start = id + '-start';
  const end = id + '-end';
  const [dates, setDates] = useState<[string, string]>([initialFrom, initialTo]);
  return (
    <>
      <label className="sr-only" htmlFor={start}>
        {fromLabel}
      </label>
      <label className="sr-only" htmlFor={end}>
        {toLabel}
      </label>
      <DatePicker.RangePicker
        locale={zhCN}
        id={{ start, end }}
        size={size}
        placeholder={['开始日期', '结束日期']}
        allowEmpty={[true, true]}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.preventDefault();
        }}
        format="YYYY-MM-DD"
        defaultValue={[
          dayjs(initialFrom).isValid() ? dayjs(initialFrom) : null,
          dayjs(initialTo).isValid() ? dayjs(initialTo) : null,
        ]}
        onCalendarChange={(_, values) => setDates(values)}
        onChange={(range, values) => setDates(range ? values : ['', ''])}
        classNames={{ popup: { root: 'specialty-date-range-popup' } }}
      />
      <input type="hidden" name={fromName} value={dates[0]} />
      <input type="hidden" name={toName} value={dates[1]} />
    </>
  );
}
